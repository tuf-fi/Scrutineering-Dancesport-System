import { PIN_LENGTH, Role, checkAgeGroup, checkClass, checkEventKind, freshId, type AccountKind, type Adjudicator, type AdjudicatorPin, type AgeGroupDef, type AgeGroupInput, type ClassDef, type ClassInput, type Competition, type CompetitionInput, type OfficialChoices, type Panel, type PanelsResult, type EventKindDef, type EventKindInput, type PointsRow, type StaffUser, isAdjudicatorLetter } from '@bis/shared'
import { and, eq, inArray, isNull, ne, notInArray } from 'drizzle-orm'
import { randomInt } from 'node:crypto'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import { keepCompetitionOfficials, keepMissingOfficials } from './officials.ts'
import { confirmCascade, impactSummary, removeCascade } from './cascade.ts'
import { record } from '../core/audit.ts'
import { hashPassword, temporaryPassword } from '../auth/password.ts'
import { bumpSessionVersion } from '../auth/signin.ts'
import * as t from '../db/schema.ts'
import { newId } from '../ids.ts'
import { recomputeAllPoints } from './ranking.ts'
import { COMPETITION_IMAGE_PATH, MAX_PHOTO, PHOTO, catalogOf, checkPhoto, clean, panelAdjudicatorIds, pointsRows, toCompetition, toPin, toStaff } from './shared.ts'

const STAFF_ROLES: Role[] = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson, Role.Compere, Role.Barker]

function staffRole(role: unknown): Role {
  return STAFF_ROLES.includes(role as Role) ? (role as Role) : fail('Choose a staff role.')
}

const adminCount = (ctx: Ctx) =>
  ctx.db.select().from(t.staffUsers).where(and(eq(t.staffUsers.role, Role.Admin), eq(t.staffUsers.disabled, false), eq(t.staffUsers.hidden, false))).all().length

// The events in an age group whose first round has started, so what the group meant is part of their record
function startedEventIds(ctx: Ctx, ageGroup: string): Set<string> {
  const ids = ctx.db.select({ id: t.events.id }).from(t.events).where(eq(t.events.ageGroup, ageGroup)).all().map((e) => e.id)
  if (ids.length === 0) return new Set()
  const rounds = ctx.db.select({ eventId: t.rounds.eventId }).from(t.rounds).where(and(inArray(t.rounds.eventId, ids), ne(t.rounds.status, 'pending'))).all()
  return new Set(rounds.map((r) => r.eventId))
}

const existingAdjudicators = (ctx: Ctx, ids: string[]): string[] =>
  Array.isArray(ids) && ids.length > 0 ? ctx.db.select({ id: t.adjudicators.id }).from(t.adjudicators).where(and(inArray(t.adjudicators.id, ids), isNull(t.adjudicators.retiredAt))).all().map((a) => a.id) : []

// A round that has started keeps the panel it started with
const panelLocked = (ctx: Ctx, eventId: string) =>
  Boolean(ctx.db.select().from(t.rounds).where(and(eq(t.rounds.eventId, eventId), inArray(t.rounds.status, ['marking', 'review', 'approved', 'published']))).get())

function writePanel(ctx: Ctx, event: typeof t.events.$inferSelect, ids: string[]): Panel {
  let panel = ctx.db.select().from(t.panels).where(eq(t.panels.eventId, event.id)).get()
  if (!panel) {
    panel = { id: newId(), eventId: event.id }
    ctx.db.insert(t.panels).values(panel).run()
  }
  ctx.db.delete(t.panelMembers).where(eq(t.panelMembers.panelId, panel.id)).run()
  // Someone taken off the panel no longer sits in any set of the event
  ctx.db.delete(t.roundSets).where(and(eq(t.roundSets.eventId, event.id), notInArray(t.roundSets.adjudicatorId, ids))).run()
  for (const adjudicatorId of ids) ctx.db.insert(t.panelMembers).values({ panelId: panel.id, adjudicatorId }).run()
  record(ctx.db, actor(ctx).id, 'Changed panel', `Event ${event.number}`, { after: { adjudicatorIds: ids } })
  return { id: panel.id, eventId: event.id, adjudicatorIds: ids }
}

export const admin = {
  // Names of the Scrutineer and Chairperson of Adjudicators accounts, for the competition form; the competition keeps the chosen name as text
  getOfficialChoices(ctx: Ctx): OfficialChoices {
    const names = (role: 'scrutineer' | 'chairperson' | 'compere') =>
      ctx.db.select({ name: t.staffUsers.name }).from(t.staffUsers).where(and(eq(t.staffUsers.role, role), eq(t.staffUsers.disabled, false), eq(t.staffUsers.hidden, false))).orderBy(t.staffUsers.name).all().map((r) => r.name)
    return { scrutineers: names('scrutineer'), chiefsOfAdjudicator: names('chairperson'), comperes: names('compere') }
  },

  saveCompetition(ctx: Ctx, input: CompetitionInput, id?: string): Competition {
    const values = {
      name: clean(input?.name),
      date: clean(input?.date),
      venue: clean(input?.venue),
      organizer: clean(input?.organizer),
      executor: clean(input?.executor).slice(0, 100),
      scrutineer: clean(input?.scrutineer).slice(0, 120),
      chiefOfAdjudicator: clean(input?.chiefOfAdjudicator).slice(0, 120),
      compere: clean(input?.compere).slice(0, 120),
      discJockey: clean(input?.discJockey).slice(0, 120),
      entryDeadline: clean(input?.entryDeadline) || null,
      feeDeadline: clean(input?.feeDeadline) || null,
    }
    if (!values.name || !values.date || !values.venue || !values.organizer) return fail('Fill in every field.')
    if (input?.paymentRequired !== undefined && typeof input.paymentRequired !== 'boolean') return fail('Choose whether the competition needs payment.')
    if (input?.holdResults !== undefined && typeof input.holdResults !== 'boolean') return fail('Choose whether the results are held until the awarding.')
    // A missing image keeps the one already there; a competition always has one
    // The address a read gives for the photo means "keep it", the same as sending none
    const keepsPhoto = typeof input?.image === 'string' && input.image.startsWith(COMPETITION_IMAGE_PATH)
    const image = input?.image === undefined || keepsPhoto ? undefined : typeof input.image === 'string' && input.image ? input.image : null
    if (image && (!PHOTO.test(image) || image.length > MAX_PHOTO)) return fail('Send the photo as a JPEG, PNG or WebP picture under 400 KB.')
    for (const day of [values.date, values.entryDeadline, values.feeDeadline]) {
      if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return fail('Enter dates as year-month-day.')
    }
    const user = actor(ctx)
    // A competition that is over cannot be added, or moved into the past; one already past can still have its other details corrected
    const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
    const PAST = 'A competition cannot be dated before today. A finished competition cannot be added.'
    if (id) {
      const before = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, id)).get(), 'Competition')
      if (values.date < today && values.date !== before.date) return fail(PAST)
      if (!(image === undefined ? before.image : image)) return fail('Add the photo for its card.')
      // A finished competition keeps its date, payment, results hold and deadlines; the names and the photo can still be corrected
      if (before.date < today) {
        const moved = values.date !== before.date || values.entryDeadline !== before.entryDeadline || values.feeDeadline !== before.feeDeadline
        const switched = (input.paymentRequired ?? before.paymentRequired) !== before.paymentRequired || (input.holdResults ?? before.holdResults) !== before.holdResults
        if (moved || switched) return fail('This competition is finished, so its date, payment, results hold and deadlines are kept.', 409)
      }
      const changes = {
        ...values,
        ...(input.scrutineer === undefined ? { scrutineer: before.scrutineer } : {}),
        ...(input.chiefOfAdjudicator === undefined ? { chiefOfAdjudicator: before.chiefOfAdjudicator } : {}),
        ...(input.compere === undefined ? { compere: before.compere } : {}),
        ...(input.discJockey === undefined ? { discJockey: before.discJockey } : {}),
        ...(image === undefined ? {} : { image }),
        ...(input.paymentRequired === undefined ? {} : { paymentRequired: input.paymentRequired }),
        ...(input.holdResults === undefined ? {} : { holdResults: input.holdResults }),
        ...(input.holdResults === true && !before.holdResults ? { resultsRevealedAt: null, programHidden: false } : {}),
      }
      ctx.db.update(t.competitions).set(changes).where(eq(t.competitions.id, id)).run()
      if (changes.scrutineer !== before.scrutineer || changes.chiefOfAdjudicator !== before.chiefOfAdjudicator) keepCompetitionOfficials(ctx.db, id)
      record(ctx.db, user.id, 'Edited competition', values.name, { before: toCompetition(before), after: { ...changes, ...(image ? { image: 'new photo' } : {}) } })
      return toCompetition({ ...before, ...changes })
    }
    if (values.date < today) return fail(PAST)
    if (!image) return fail('Add the photo for its card.')
    if (ctx.db.select().from(t.competitions).all().some((c) => c.name.toLowerCase() === values.name.toLowerCase() && c.date === values.date)) {
      return fail('A competition with this name and date already exists.', 409)
    }
    const created = { id: newId(), offlineHeldAt: null, ...values, image, paymentRequired: input?.paymentRequired ?? true, holdResults: input?.holdResults ?? false, resultsRevealedAt: null, programHidden: false }
    ctx.db.insert(t.competitions).values(created).run()
    record(ctx.db, user.id, 'Created competition', values.name, { after: values })
    return toCompetition(created)
  },

  saveEventKind(ctx: Ctx, input: EventKindInput, id?: string): EventKindDef {
    const kinds = catalogOf(ctx).kinds
    const checked = checkEventKind(input, kinds.filter((k) => k.id !== id && !k.retired))
    if ('error' in checked) return fail(checked.error, checked.status)
    const user = actor(ctx)
    if (id) {
      const before = found(kinds.find((k) => k.id === id), 'Kind')
      const values = checked.values
      ctx.db.update(t.eventKinds).set(values).where(eq(t.eventKinds.id, id)).run()
      record(ctx.db, user.id, 'Edited event kind', values.name, { before: { ...before, id: undefined }, after: values })
      return { id, ...values }
    }
    const values = checked.values
    const created = { id: freshId(values.name, kinds.map((k) => k.id)), ...values, sortOrder: kinds.length }
    ctx.db.insert(t.eventKinds).values(created).run()
    record(ctx.db, user.id, 'Created event kind', values.name, { after: values })
    return { id: created.id, ...values }
  },

  deleteEventKind(ctx: Ctx, id: string, cascade?: boolean): { id: string } {
    const row = found(ctx.db.select().from(t.eventKinds).where(eq(t.eventKinds.id, id)).get(), 'Kind')
    const impact = confirmCascade(ctx, 'eventKind', id, cascade)
    removeCascade(ctx, 'eventKind', id)
    record(ctx.db, actor(ctx).id, 'Deleted event kind', row.name, { before: { id, removed: impactSummary(impact) } })
    return { id }
  },

  // A class is named by its name, so renaming one updates the events and ranking points that use it
  saveClass(ctx: Ctx, input: ClassInput, id?: string): ClassDef {
    const classes = catalogOf(ctx).classes
    const checked = checkClass(input, classes.filter((c) => c.name !== id && !c.retired))
    if ('error' in checked) return fail(checked.error, checked.status)
    const { name } = checked.values
    const user = actor(ctx)
    if (id) {
      found(classes.find((c) => c.name === id), 'Class')
      if (id === name) return { name }
      if (classes.some((c) => c.name === name)) return fail('A deleted class had this name, and old events still use it. Choose another.', 409)
      ctx.db.transaction((tx) => {
        tx.update(t.eventClasses).set({ name }).where(eq(t.eventClasses.name, id)).run()
        tx.update(t.events).set({ class: name }).where(eq(t.events.class, id)).run()
        tx.update(t.rankingPoints).set({ class: name }).where(eq(t.rankingPoints.class, id)).run()
      })
      record(ctx.db, user.id, 'Renamed class', name, { before: { name: id }, after: { name } })
      return { name }
    }
    // Adding a deleted class again brings it back
    ctx.db.insert(t.eventClasses).values({ name, sortOrder: classes.length }).onConflictDoUpdate({ target: t.eventClasses.name, set: { retired: false } }).run()
    record(ctx.db, user.id, 'Created class', name, { after: { name } })
    return { name }
  },

  deleteClass(ctx: Ctx, id: string, cascade?: boolean): { id: string } {
    found(ctx.db.select().from(t.eventClasses).where(eq(t.eventClasses.name, id)).get(), 'Class')
    const impact = confirmCascade(ctx, 'class', id, cascade)
    removeCascade(ctx, 'class', id)
    record(ctx.db, actor(ctx).id, 'Deleted class', id, { before: { id, removed: impactSummary(impact) } })
    return { id }
  },

  saveAgeGroup(ctx: Ctx, input: AgeGroupInput, id?: string): AgeGroupDef {
    const groups = catalogOf(ctx).ageGroups
    const checked = checkAgeGroup(input, groups.filter((g) => g.id !== id && !g.retired))
    if ('error' in checked) return fail(checked.error, checked.status)
    const values = checked.values
    const user = actor(ctx)
    if (id) {
      const before = found(groups.find((g) => g.id === id), 'Age group')
      if (before.retired) return fail(`${before.name} was replaced by a newer version. Edit that one.`, 409)
      const unchanged = before.name === values.name && before.short === values.short && before.bornFrom === values.bornFrom && before.bornTo === values.bornTo
      if (unchanged) return { id, ...values }
      const started = startedEventIds(ctx, id)
      if (started.size === 0) {
        ctx.db.update(t.ageGroups).set(values).where(eq(t.ageGroups.id, id)).run()
        record(ctx.db, user.id, 'Edited age group', values.name, { before: { ...before, id: undefined }, after: values })
        return { id, ...values }
      }
      // Events have run in it: they keep this version, and the events still to run move to the new one
      const family = before.family ?? id
      const next = { id: freshId(values.name, groups.map((g) => g.id)), family, retired: false, ...values }
      ctx.db.transaction((tx) => {
        tx.insert(t.ageGroups).values(next).run()
        tx.update(t.ageGroups).set({ retired: true }).where(eq(t.ageGroups.id, id)).run()
        const upcoming = tx.select({ id: t.events.id }).from(t.events).where(eq(t.events.ageGroup, id)).all().filter((e) => !started.has(e.id))
        if (upcoming.length > 0) tx.update(t.events).set({ ageGroup: next.id }).where(inArray(t.events.id, upcoming.map((e) => e.id))).run()
        tx.update(t.competitors).set({ ageGroup: next.id }).where(eq(t.competitors.ageGroup, id)).run()
      })
      record(ctx.db, user.id, 'Edited age group', values.name, { before: { ...before, id: undefined }, after: { ...values, newVersion: next.id, retired: id } })
      return { id: next.id, family, ...values }
    }
    const created = { id: freshId(values.name, groups.map((g) => g.id)), ...values }
    ctx.db.insert(t.ageGroups).values(created).run()
    record(ctx.db, user.id, 'Created age group', values.name, { after: values })
    return created
  },

  deleteAgeGroup(ctx: Ctx, id: string, cascade?: boolean): { id: string } {
    const row = found(ctx.db.select().from(t.ageGroups).where(eq(t.ageGroups.id, id)).get(), 'Age group')
    const impact = confirmCascade(ctx, 'ageGroup', id, cascade)
    removeCascade(ctx, 'ageGroup', id)
    record(ctx.db, actor(ctx).id, 'Deleted age group', row.name, { before: { id, removed: impactSummary(impact) } })
    return { id }
  },

  deleteCompetition(ctx: Ctx, id: string, cascade?: boolean): { id: string } {
    const row = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, id)).get(), 'Competition')
    const impact = confirmCascade(ctx, 'competition', id, cascade)
    removeCascade(ctx, 'competition', id)
    record(ctx.db, actor(ctx).id, 'Deleted competition', row.name, { before: { id, removed: impactSummary(impact) } })
    return { id }
  },

  createStaffUser(ctx: Ctx, input: { name: string; username: string; role: Role; photo: string }): { user: StaffUser; tempPassword: string } {
    const username = clean(input?.username).toLowerCase()
    const name = clean(input?.name)
    if (!name || !username) return fail('Enter a name and an email.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) return fail('Enter a valid email address.')
    const role = staffRole(input.role)
    const photo = checkPhoto(input?.photo)
    if (ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.username, username)).get()) return fail('That email is already used by another account.', 409)
    const tempPassword = temporaryPassword()
    const row = { id: newId(), name, username, role, photo, passwordHash: hashPassword(tempPassword), disabled: false }
    ctx.db.insert(t.staffUsers).values(row).run()
    record(ctx.db, actor(ctx).id, 'Added staff account', name, { after: { username, role } })
    return { user: toStaff(row), tempPassword }
  },

  updateStaffUser(ctx: Ctx, id: string, input: { name: string; role: Role; photo?: string }): StaffUser {
    const user = found(ctx.db.select().from(t.staffUsers).where(and(eq(t.staffUsers.id, id), eq(t.staffUsers.hidden, false))).get(), 'Staff account')
    const name = clean(input?.name)
    if (!name) return fail('Enter a name.')
    const role = staffRole(input.role)
    if (user.role === Role.Admin && role !== Role.Admin && adminCount(ctx) === 1) return fail('There must be at least one admin.', 409)
    keepMissingOfficials(ctx.db)
    // A missing photo keeps the one already there; an account is never left without one
    const photo = input?.photo === undefined ? user.photo : checkPhoto(input.photo)
    if (!photo) return fail('Add a photo.')
    ctx.db.update(t.staffUsers).set({ name, role, photo }).where(eq(t.staffUsers.id, id)).run()
    record(ctx.db, actor(ctx).id, 'Edited staff account', name, { before: { name: user.name, role: user.role }, after: { name, role } })
    return toStaff({ ...user, name, role, photo })
  },

  deleteStaffUser(ctx: Ctx, id: string, cascade?: boolean): { id: string } {
    const user = found(ctx.db.select().from(t.staffUsers).where(and(eq(t.staffUsers.id, id), eq(t.staffUsers.hidden, false))).get(), 'Staff account')
    confirmCascade(ctx, 'staff', id, cascade)
    keepMissingOfficials(ctx.db)
    removeCascade(ctx, 'staff', id)
    record(ctx.db, actor(ctx).id, 'Deleted staff account', user.name, { before: { username: user.username, role: user.role } })
    return { id }
  },

  // Signs a person out of every device: their tokens stop working at once
  revokeSessions(ctx: Ctx, kind: AccountKind, id: string): void {
    if (kind !== 'staff' && kind !== 'adjudicator') return fail('Choose staff or an adjudicator.')
    const name =
      kind === 'staff'
        ? found(ctx.db.select().from(t.staffUsers).where(and(eq(t.staffUsers.id, String(id)), eq(t.staffUsers.hidden, false))).get(), 'Staff account').name
        : found(ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, String(id))).get(), 'Adjudicator').name
    bumpSessionVersion(ctx, kind, String(id))
    record(ctx.db, actor(ctx).id, 'Signed out everywhere', name)
  },

  resetStaffPassword(ctx: Ctx, id: string): { tempPassword: string } {
    const user = found(ctx.db.select().from(t.staffUsers).where(and(eq(t.staffUsers.id, id), eq(t.staffUsers.hidden, false))).get(), 'Staff account')
    const tempPassword = temporaryPassword()
    ctx.db.update(t.staffUsers).set({ passwordHash: hashPassword(tempPassword) }).where(eq(t.staffUsers.id, id)).run()
    bumpSessionVersion(ctx, 'staff', id)
    record(ctx.db, actor(ctx).id, 'Reset password', user.name)
    return { tempPassword }
  },

  createAdjudicator(ctx: Ctx, input: { name: string; letter: string; photo: string; counted?: boolean }): Adjudicator {
    const letter = clean(input?.letter).toUpperCase()
    const name = clean(input?.name)
    if (!name) return fail('Enter a name.')
    if (!isAdjudicatorLetter(letter)) return fail('Use a letter from A to Z, or two or three such as AA.')
    const photo = checkPhoto(input?.photo)
    if (ctx.db.select().from(t.adjudicators).where(and(eq(t.adjudicators.letter, letter), isNull(t.adjudicators.retiredAt))).get()) {
      return fail(`Letter ${letter} is already taken.`, 409)
    }
    const counted = input?.counted !== false
    const row = { id: newId(), name, letter, photo, counted, retired: false }
    ctx.db.insert(t.adjudicators).values({ id: row.id, name, letter, photo, counted }).run()
    record(ctx.db, actor(ctx).id, 'Added adjudicator', `${letter} ${name}${counted ? '' : ' (not counted)'}`)
    return row
  },

  updateAdjudicator(ctx: Ctx, id: string, input: { name: string; letter?: string; photo?: string; counted?: boolean }): Adjudicator {
    const adjudicator = found(ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, id)).get(), 'Adjudicator')
    const name = clean(input?.name)
    if (!name) return fail('Enter a name.')
    // A missing photo keeps the one already there; an adjudicator is never left without one
    const photo = input?.photo === undefined ? adjudicator.photo : checkPhoto(input.photo)
    if (!photo) return fail('Add a photo.')
    // Rounds already started keep the letter they recorded, so changing it here leaves their results alone
    const letter = input?.letter === undefined ? adjudicator.letter : clean(input.letter).toUpperCase()
    if (letter !== adjudicator.letter) {
      if (!isAdjudicatorLetter(letter)) return fail('Use a letter from A to Z, or two or three such as AA.')
      if (ctx.db.select().from(t.adjudicators).where(and(eq(t.adjudicators.letter, letter), isNull(t.adjudicators.retiredAt))).get()) {
        return fail(`Letter ${letter} is already taken.`, 409)
      }
    }
    // Rounds already started keep whether this adjudicator counted, as they keep the letter
    const counted = input?.counted === undefined ? adjudicator.counted : input.counted !== false
    ctx.db.update(t.adjudicators).set({ name, letter, photo, counted }).where(eq(t.adjudicators.id, id)).run()
    record(ctx.db, actor(ctx).id, 'Edited adjudicator', `${letter} ${name}`, { before: { name: adjudicator.name, letter: adjudicator.letter, counted: adjudicator.counted }, after: { name, letter, counted } })
    return { id, name, letter, photo, counted, retired: false }
  },

  deleteAdjudicator(ctx: Ctx, id: string, cascade?: boolean): { id: string } {
    const row = found(ctx.db.select().from(t.adjudicators).where(and(eq(t.adjudicators.id, id), isNull(t.adjudicators.retiredAt))).get(), 'Adjudicator')
    const impact = confirmCascade(ctx, 'adjudicator', id, cascade)
    removeCascade(ctx, 'adjudicator', id)
    record(ctx.db, actor(ctx).id, 'Deleted adjudicator', `${row.letter} ${row.name}`, { before: { id, letter: row.letter, name: row.name, removed: impactSummary(impact) } })
    return { id }
  },

  // Without an adjudicatorId, creates PINs for everyone who has none; with one, replaces that PIN
  generatePins(ctx: Ctx, competitionId: string, adjudicatorId?: string): AdjudicatorPin[] {
    const competition = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    const inCompetition = () => ctx.db.select().from(t.adjudicatorPins).where(eq(t.adjudicatorPins.competitionId, competitionId)).all()
    const taken = new Set(inCompetition().map((p) => p.pin))
    const nextPin = () => {
      for (;;) {
        const pin = String(randomInt(10 ** (PIN_LENGTH - 1), 10 ** PIN_LENGTH))
        if (!taken.has(pin)) {
          taken.add(pin)
          return pin
        }
      }
    }
    const targets = adjudicatorId
      ? [found(ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, adjudicatorId)).get(), 'Adjudicator')]
      : ctx.db.select().from(t.adjudicators).where(isNull(t.adjudicators.retiredAt)).all()
    for (const a of targets) {
      const existing = inCompetition().find((p) => p.adjudicatorId === a.id)
      if (existing && !adjudicatorId) continue
      if (existing) {
        taken.delete(existing.pin)
        ctx.db
          .update(t.adjudicatorPins)
          .set({ pin: nextPin() })
          .where(and(eq(t.adjudicatorPins.competitionId, competitionId), eq(t.adjudicatorPins.adjudicatorId, a.id)))
          .run()
        // Whoever held the old PIN is signed out
        bumpSessionVersion(ctx, 'adjudicator', a.id)
      } else {
        ctx.db.insert(t.adjudicatorPins).values({ competitionId, adjudicatorId: a.id, pin: nextPin() }).run()
      }
    }
    record(ctx.db, actor(ctx).id, adjudicatorId ? 'Changed PIN' : 'Generated PINs', competition.name)
    return inCompetition().map(toPin)
  },

  setPanel(ctx: Ctx, eventId: string, adjudicatorIds: string[]) {
    const event = found(ctx.db.select().from(t.events).where(eq(t.events.id, eventId)).get(), 'Event')
    const ids = existingAdjudicators(ctx, adjudicatorIds)
    if (ids.length === 0) return fail('Choose at least one adjudicator.')
    if (panelLocked(ctx, eventId)) return fail('This event has started, so its panel can no longer change.', 409)
    return writePanel(ctx, event, ids)
  },

  // One list for many events at once. An event that has started keeps its panel and is reported back as skipped.
  setPanels(ctx: Ctx, competitionId: string, eventIds: string[], adjudicatorIds: string[], mode: 'replace' | 'add'): PanelsResult {
    found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    const ids = existingAdjudicators(ctx, adjudicatorIds)
    if (ids.length === 0) return fail('Choose at least one adjudicator.')
    if (mode !== 'replace' && mode !== 'add') return fail('Choose whether to replace the panels or add to them.')
    const events = (Array.isArray(eventIds) ? ctx.db.select().from(t.events).where(and(eq(t.events.competitionId, competitionId), inArray(t.events.id, eventIds))).all() : [])
      .sort((a, b) => a.number - b.number)
    if (events.length === 0) return fail('Choose at least one event.')
    const changed: string[] = []
    const skipped: string[] = []
    ctx.db.transaction(() => {
      for (const event of events) {
        if (panelLocked(ctx, event.id)) {
          skipped.push(event.id)
          continue
        }
        const current = panelAdjudicatorIds(ctx, event.id)
        const next = mode === 'add' ? [...new Set([...current, ...ids])] : ids
        writePanel(ctx, event, next)
        changed.push(event.id)
      }
    })
    return { changed, skipped }
  },

  // Points already earned are worked out again from the new table
  savePointsTable(ctx: Ctx, rows: PointsRow[]): PointsRow[] {
    const current = ctx.db.select().from(t.pointsTable).orderBy(t.pointsTable.sortOrder).all()
    if (!Array.isArray(rows) || rows.length !== current.length) return fail('Send every row of the points table.')
    if (rows.some((r) => !Number.isInteger(r.points) || r.points < 0)) return fail('Points must be whole numbers, zero or more.')
    const before = pointsRows(ctx)
    rows.forEach((row, i) => {
      ctx.db.update(t.pointsTable).set({ points: row.points }).where(eq(t.pointsTable.id, current[i]!.id)).run()
    })
    recomputeAllPoints(ctx)
    record(ctx.db, actor(ctx).id, 'Edited points table', 'Points table', { before, after: pointsRows(ctx) })
    ctx.defer(() => ctx.hub.rankings())
    return pointsRows(ctx)
  },
}
