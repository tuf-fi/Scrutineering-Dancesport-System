import {
  DISCIPLINE_DANCES,
  entryBlock,
  kindOf,
  PaymentStatus,
  parseCompetitorCsv,
  type CompetitorCsvRow,
  type CompetitorDetails,
  type CompetitorRow,
  type EntryRow,
  type Event,
  type EventInput,
  feeOf,
  lateEntryFee,
  unpricedMessage,
  type ImportResult,
  type LateEntryRow,
  type PaymentDetail,
  type ScheduleItem,
} from '@bis/shared'
import { and, asc, desc, eq, inArray, sql, isNull } from 'drizzle-orm'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import { confirmCascade, impactSummary, removeCascade } from './cascade.ts'
import { record } from '../core/audit.ts'
import * as t from '../db/schema.ts'
import { newId, now } from '../ids.ts'
import { recomputeEventPoints } from './ranking.ts'
import { saveAthleteRecord } from './athleteRecords.ts'
import {
  activeEntryRows,
  catalogOf,
  clean,
  cleanDetails,
  cleanNames,
  applySettles,
  revertSettles,
  feesOf,
  priorEntries,
  getTeamRow,
  getCompetitorRow,
  competitionIdOf,
  registrationsOf,
  frozenNumbers,
  teamNamesIn,
  type Registration,
  getEventRow,
  getPaymentRow,
  paymentDetail,
  roundsOfEvent,
  syncPerson,
  toCompetitor,
  toEvent,
  planFor,
} from './shared.ts'

function entryRow(ctx: Ctx, entry: typeof t.entries.$inferSelect): EntryRow {
  const competitor = getCompetitorRow(ctx, entry.competitorId)
  const competitionId = competitionIdOf(ctx, entry.eventId)
  const registered = registrationsOf(ctx, competitionId).get(competitor.id)
  const payment = entry.paymentId ? ctx.db.select().from(t.payments).where(eq(t.payments.id, entry.paymentId)).get() : undefined
  return {
    entryId: entry.id,
    competitorId: competitor.id,
    names: competitor.names,
    backNumber: registered?.backNumber ?? null,
    teamName: teamNamesIn(ctx, competitionId)(competitor) || 'Unknown team',
    scratched: entry.scratched,
    late: entry.late,
    paymentStatus: payment?.status ?? null,
  }
}

function competitorRow(ctx: Ctx, c: typeof t.competitors.$inferSelect, registered?: Map<string, Registration>, frozen?: Set<string>): CompetitorRow {
  const entryCount = ctx.db
    .select({ n: sql<number>`count(*)` })
    .from(t.entries)
    .where(and(eq(t.entries.competitorId, c.id), eq(t.entries.scratched, false)))
    .get()?.n
  const reg = registered?.get(c.id)
  const team = ctx.db.select().from(t.teams).where(eq(t.teams.id, c.teamId)).get()
  // A dancer whose team was removed has none until moved
  const teamName = reg?.teamName ?? (team && !team.retiredAt ? team.name : 'No current team')
  return { ...toCompetitor(c, reg), teamName, entryCount: entryCount ?? 0, ...(frozen?.has(c.id) && reg?.backNumber != null && { numberFrozen: true }) }
}

function numbersByCompetitor(ctx: Ctx) {
  const held = new Map<string, number[]>()
  for (const r of ctx.db.select().from(t.competitionCompetitors).all()) {
    if (r.backNumber !== null) held.set(r.competitorId, [...(held.get(r.competitorId) ?? []), r.backNumber])
  }
  return held
}

function checkBackNumber(ctx: Ctx, competitionId: string, competitorId: string, backNumber: number | null) {
  if (backNumber === null) return
  if (!Number.isInteger(backNumber) || backNumber < 1) return fail('A back number is a whole number from 1.')
  const taken = [...registrationsOf(ctx, competitionId).values()].find((r) => r.backNumber === backNumber && r.competitorId !== competitorId)
  if (taken) return fail(`Back number ${backNumber} is already taken by ${getCompetitorRow(ctx, taken.competitorId).names.join(' & ')}.`, 409)
}

// A back number can be given before the first entry, so the row is made here when there is none
function setNumber(ctx: Ctx, competitionId: string, competitor: typeof t.competitors.$inferSelect, backNumber: number | null) {
  const team = getTeamRow(ctx, competitor.teamId)
  const coach = competitor.details?.coachId ? ctx.db.select().from(t.coaches).where(eq(t.coaches.id, competitor.details.coachId)).get() : undefined
  ctx.db
    .insert(t.competitionCompetitors)
    .values({ competitionId, competitorId: competitor.id, backNumber, teamId: team.id, teamName: team.name, coachId: coach?.id ?? null, coachName: coach?.name ?? '' })
    .onConflictDoUpdate({ target: [t.competitionCompetitors.competitionId, t.competitionCompetitors.competitorId], set: { backNumber } })
    .run()
}

export function checkEligible(ctx: Ctx, competitorId: string, event: { competitionId: string; number: number; isSolo: boolean; ageGroup: string; kind: string; province: string }) {
  const competitor = getCompetitorRow(ctx, competitorId)
  if (competitor.retiredAt) return fail('This competitor has been removed.', 409)
  if (ctx.db.select().from(t.teams).where(eq(t.teams.id, competitor.teamId)).get()?.retiredAt) {
    return fail(`${competitor.names.join(' & ')} has no current team. Move them to a team first.`, 409)
  }
  const block = entryBlock(competitor, event, catalogOf(ctx))
  // Solo or couple and the kept age group are plain refusals; a birth year or a closed province is a conflict
  if (block) return fail(block, /^This (is a|competitor)/.test(block) ? undefined : 409)
}

// Once an event's first round has started, who is entered is decided on the floor, not here
export function checkNotStarted(ctx: Ctx, eventId: string) {
  if (roundsOfEvent(ctx, eventId).some((r) => r.status !== 'pending')) {
    return fail('This event has started. Change heats on the scrutineer screens instead.', 409)
  }
}

// A free competition charges nothing, so it has no fee to set and no payment to take
const needsPayment = (ctx: Ctx, competitionId: string) => ctx.db.select({ p: t.competitions.paymentRequired }).from(t.competitions).where(eq(t.competitions.id, competitionId)).get()?.p !== false

// What a late entry of this dancer or couple in this event costs; refuses while no fee prices the event
function lateFeeFor(ctx: Ctx, competitorId: string, event: typeof t.events.$inferSelect, except?: string): number {
  const fees = feesOf(ctx, event.competitionId)
  const fee = feeOf(fees, event)
  if (!fee) return fail(unpricedMessage([event]), 409)
  return lateEntryFee(fee, priorEntries(ctx, competitorId, event.competitionId, fees, except))
}

function lateRow(ctx: Ctx, entry: typeof t.entries.$inferSelect): LateEntryRow {
  const event = getEventRow(ctx, entry.eventId)
  return {
    ...entryRow(ctx, entry),
    eventId: event.id,
    eventNumber: event.number,
    dances: event.dances,
    fee: entry.paymentId && needsPayment(ctx, event.competitionId) ? getPaymentRow(ctx, entry.paymentId).amountDue : 0,
    paymentId: entry.paymentId ?? '',
  }
}

function scheduleOf(ctx: Ctx, competitionId: string): ScheduleItem[] {
  return ctx.db
    .select()
    .from(t.events)
    .where(eq(t.events.competitionId, competitionId))
    .orderBy(asc(t.events.position))
    .all()
    .map((event, i) => ({
      eventId: event.id,
      position: i + 1,
      eventNumber: event.number,
      ageGroup: event.ageGroup,
      class: event.class,
      discipline: event.discipline,
      dances: event.dances,
      isSolo: event.isSolo,
      entryCount: activeEntryRows(ctx, event.id).length,
      rounds: roundsOfEvent(ctx, event.id).map((r) => ({ type: r.type, status: r.status, recall: r.recallNumber })),
      suggested: planFor(ctx, competitionId, activeEntryRows(ctx, event.id).length),
    }))
}

function checkEvent(ctx: Ctx, competitionId: string, input: EventInput, id?: string) {
  if (!Number.isInteger(input?.number) || input.number < 1) return fail('The event number is a whole number from 1.')
  const clash = ctx.db
    .select()
    .from(t.events)
    .where(and(eq(t.events.competitionId, competitionId), eq(t.events.number, input.number)))
    .get()
  if (clash && clash.id !== id) return fail(`Event ${input.number} already exists in this competition.`, 409)
  if (!Array.isArray(input.dances) || input.dances.length === 0) return fail('Choose at least one dance.')
  const allowed = DISCIPLINE_DANCES[input.discipline]
  if (!allowed) return fail('Choose Latin or Standard.')
  if (input.dances.some((d) => !allowed.includes(d))) return fail(`These dances do not belong to ${input.discipline}.`)
  if (input.feeId && !feesOf(ctx, competitionId).some((f) => f.id === input.feeId)) return fail('Choose a fee of this competition.')
  const catalog = catalogOf(ctx)
  const kind = kindOf(catalog.kinds, input.kind)
  // An event keeps a deleted kind, class or age group it already has; no other can choose it
  const had = id ? ctx.db.select().from(t.events).where(eq(t.events.id, id)).get() : undefined
  if (!kind || (kind.retired && had?.kind !== kind.id)) return fail('Choose a kind.')
  if (!kind.disciplines.includes(input.discipline)) return fail(`${kind.name} events are not danced in ${input.discipline}.`)
  if (!catalog.ageGroups.some((g) => g.id === input.ageGroup && (!g.retired || had?.ageGroup === g.id))) return fail('Choose an age group.')
  if (!catalog.classes.some((c) => c.name === input.class && (!c.retired || had?.class === c.name))) return fail('Choose a class.')
  if (kind.closedToProvince && !clean(input.province)) return fail('Enter the province this event is closed to.')
  if (input.usesPoints !== undefined && typeof input.usesPoints !== 'boolean') return fail('Choose whether the event is a ranking event.')
}

function addCompetitor(ctx: Ctx, names: string[], teamId: string, details: CompetitorDetails | null = null) {
  const row = { id: newId(), names, ageGroup: null, birthDate: null, retiredAt: null, teamId, details }
  ctx.db.insert(t.competitors).values(row).run()
  return row
}

const plainName = (name: string) => name.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()

// A competitor (a solo dancer or a couple) from an entry form
export function createCompetitorEntry(ctx: Ctx, input: { names: string[]; teamId: string; details?: CompetitorDetails }): CompetitorRow {
  const names = cleanNames(input?.names)
  getTeamRow(ctx, input.teamId)
  // A double tap, or the same form sent twice, must not add the same dancers twice
  const key = (list: string[]) => list.map((n) => n.toLowerCase().replace(/\s+/g, ' ').trim()).sort().join('|')
  const twin = ctx.db.select().from(t.competitors).where(and(eq(t.competitors.teamId, input.teamId), isNull(t.competitors.retiredAt))).all().find((c) => key(c.names) === key(names))
  if (twin) return fail(`${names.join(' & ')} is already on this team.`, 409)
  const row = addCompetitor(ctx, names, input.teamId, cleanDetails(ctx, names, input.details))
  record(ctx.db, actor(ctx).id, 'Added competitor', names.join(' & '))
  return competitorRow(ctx, row)
}

export const secretariat = {
  getCompetitionEntries: (ctx: Ctx, competitionId: string) => {
    const events = ctx.db.select({ id: t.events.id }).from(t.events).where(eq(t.events.competitionId, competitionId)).all()
    if (events.length === 0) return []
    return ctx.db
      .select()
      .from(t.entries)
      .where(inArray(t.entries.eventId, events.map((e) => e.id)))
      .all()
      .map((e) => ({ id: e.id, eventId: e.eventId, competitorId: e.competitorId, scratched: e.scratched, paymentId: e.paymentId, late: e.late }))
  },

  getEntryRows: (ctx: Ctx, eventId: string): EntryRow[] =>
    ctx.db
      .select()
      .from(t.entries)
      .where(eq(t.entries.eventId, eventId))
      .all()
      .map((e) => entryRow(ctx, e))
      .sort((a, b) => (a.backNumber ?? Infinity) - (b.backNumber ?? Infinity)),

  setEntryScratched(ctx: Ctx, entryId: string, scratched: boolean): EntryRow {
    const entry = found(ctx.db.select().from(t.entries).where(eq(t.entries.id, entryId)).get(), 'Entry')
    const event = getEventRow(ctx, entry.eventId)
    checkNotStarted(ctx, event.id)
    ctx.db.update(t.entries).set({ scratched: Boolean(scratched) }).where(eq(t.entries.id, entryId)).run()
    const row = entryRow(ctx, { ...entry, scratched: Boolean(scratched) })
    record(ctx.db, actor(ctx).id, scratched ? 'Scratched entry' : 'Restored entry', `Event ${event.number}, ${row.names.join(' & ')}`, {
      before: { scratched: entry.scratched },
      after: { scratched: Boolean(scratched) },
    })
    return row
  },

  // With a competition: its back numbers and teams, and anyone removed since who danced in it
  getCompetitorRows: (ctx: Ctx, competitionId?: string): CompetitorRow[] => {
    const registered = competitionId ? registrationsOf(ctx, competitionId) : undefined
    const held = competitionId ? undefined : numbersByCompetitor(ctx)
    const frozen = competitionId ? frozenNumbers(ctx, competitionId) : undefined
    return ctx.db
      .select()
      .from(t.competitors)
      .orderBy(desc(sql`rowid`))
      .all()
      .filter((c) => !c.retiredAt || registered?.has(c.id))
      .map((c) => ({ ...competitorRow(ctx, c, registered, frozen), ...(held && { allBackNumbers: held.get(c.id) ?? [] }) }))
  },

  // Records already on file with the same dancers (on any team), so the form can ask whether this is the same person
  findSimilarCompetitors: (ctx: Ctx, names: string[]): CompetitorRow[] => {
    const key = (list: string[]) => list.map(plainName).sort().join('|')
    const wanted = key(cleanNames(names))
    return ctx.db.select().from(t.competitors).where(isNull(t.competitors.retiredAt)).all().filter((c) => key(c.names) === wanted).map((c) => competitorRow(ctx, c))
  },

  createCompetitor: (ctx: Ctx, input: { names: string[]; teamId: string; details?: CompetitorDetails }): CompetitorRow => createCompetitorEntry(ctx, input),

  // An athlete and their entry from one form: the person for the athletes list, the competitor for the events. The person
  // is not added again when an account or record with that name is already there.
  addAthlete(ctx: Ctx, input: { names: string[]; teamId: string; details?: CompetitorDetails }): CompetitorRow {
    return ctx.db.transaction(() => {
      // Adding an athlete records no membership, so it never uses up a membership ID
      const details = input?.details && { ...input.details, memberYear: null, memberMonth: null }
      const row = createCompetitorEntry(ctx, { ...input, details })
      const name = row.names[0]!
      const taken = [...ctx.db.select({ name: t.athletes.name }).from(t.athletes).where(isNull(t.athletes.retiredAt)).all(), ...ctx.db.select({ name: t.athleteRecords.name }).from(t.athleteRecords).all()].some((x) => plainName(x.name) === plainName(name))
      if (!taken) {
        const dancer = row.details?.dancers[0]
        saveAthleteRecord(ctx, {
          name,
          birthDate: dancer?.birthDate ?? '',
          phone: dancer?.phone ?? '',
          address: dancer?.address ?? '',
          province: row.details?.province ?? '',
          teamId: input.teamId,
          coachId: row.details?.coachId ?? null,
          memberYear: null,
          memberMonth: null,
        })
      }
      return row
    })
  },

  setBackNumber(ctx: Ctx, competitionId: string, competitorId: string, backNumber: number | null): CompetitorRow {
    const competition = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    const competitor = getCompetitorRow(ctx, competitorId)
    const before = registrationsOf(ctx, competitionId).get(competitorId)?.backNumber ?? null
    // A number already on their results stays; one that is missing can still be filled in
    if (before !== null && frozenNumbers(ctx, competitionId).has(competitorId)) {
      return fail(`${competitor.names.join(' & ')} has already danced in ${competition.name}. The back number on their results stays as it is.`, 409)
    }
    checkBackNumber(ctx, competitionId, competitorId, backNumber)
    setNumber(ctx, competitionId, competitor, backNumber)
    record(ctx.db, actor(ctx).id, 'Set back number', `${competitor.names.join(' & ')}, ${competition.name}`, { before: { backNumber: before }, after: { backNumber } })
    return competitorRow(ctx, competitor, registrationsOf(ctx, competitionId), frozenNumbers(ctx, competitionId))
  },

  // Gives everyone entered in the competition without a back number the next free one, by team and name
  assignBackNumbers(ctx: Ctx, competitionId: string): number {
    const competition = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    const entered = new Set(
      ctx.db
        .select({ id: t.entries.competitorId })
        .from(t.entries)
        .innerJoin(t.events, eq(t.events.id, t.entries.eventId))
        .where(and(eq(t.events.competitionId, competitionId), eq(t.entries.scratched, false)))
        .all()
        .map((e) => e.id),
    )
    const registered = registrationsOf(ctx, competitionId)
    const frozen = frozenNumbers(ctx, competitionId)
    const taken = new Set([...registered.values()].map((r) => r.backNumber))
    const waiting = [...registered.values()]
      .filter((r) => r.backNumber === null && entered.has(r.competitorId) && !frozen.has(r.competitorId))
      .map((r) => ({ id: r.competitorId, key: `${r.teamName}\u0000${getCompetitorRow(ctx, r.competitorId).names.join(' & ')}` }))
      .sort((a, b) => a.key.localeCompare(b.key))
    let next = 1
    for (const { id } of waiting) {
      while (taken.has(next)) next++
      ctx.db.update(t.competitionCompetitors).set({ backNumber: next }).where(and(eq(t.competitionCompetitors.competitionId, competitionId), eq(t.competitionCompetitors.competitorId, id))).run()
      taken.add(next)
    }
    record(ctx.db, actor(ctx).id, 'Assigned back numbers', `${waiting.length} competitors, ${competition.name}`)
    return waiting.length
  },

  importCompetitors(ctx: Ctx, rows: CompetitorCsvRow[]): ImportResult {
    const result: ImportResult = { created: 0, skipped: [] }
    const teams = ctx.db.select().from(t.teams).where(isNull(t.teams.retiredAt)).all()
    ;(Array.isArray(rows) ? rows : []).forEach((row, i) => {
      const line = i + 2
      const team = teams.find((c) => c.name.toLowerCase() === clean(row?.teamName).toLowerCase())
      if (!team) return void result.skipped.push({ line, reason: `Unknown team "${clean(row?.teamName)}".` })
      let names: string[]
      try {
        names = cleanNames(row.names)
      } catch (error) {
        return void result.skipped.push({ line, reason: (error as Error).message })
      }
      let details: CompetitorDetails | null = null
      if (row.details) {
        const coachName = clean(row.details.coachName)
        const coach = coachName ? ctx.db.select().from(t.coaches).where(isNull(t.coaches.retiredAt)).all().find((c) => c.name.toLowerCase() === coachName.toLowerCase()) : undefined
        if (coachName && !coach) return void result.skipped.push({ line, reason: `Unknown coach "${coachName}".` })
        try {
          details = cleanDetails(ctx, names, { ...row.details, coachId: coach?.id ?? null, memberYear: null })
        } catch (error) {
          return void result.skipped.push({ line, reason: (error as Error).message })
        }
      }
      addCompetitor(ctx, names, team.id, details)
      result.created++
    })
    record(ctx.db, actor(ctx).id, 'Imported competitors', `${result.created} added, ${result.skipped.length} skipped`)
    return result
  },

  // The server reads the uploaded file itself, so quoted fields with commas come through intact
  importCompetitorsCsv(ctx: Ctx, text: string): ImportResult {
    if (typeof text !== 'string' || text.trim() === '') return fail('The file is empty.')
    return secretariat.importCompetitors(ctx, parseCompetitorCsv(text))
  },

  getLateEntries: (ctx: Ctx, competitionId: string): LateEntryRow[] => {
    const events = ctx.db.select({ id: t.events.id }).from(t.events).where(eq(t.events.competitionId, competitionId)).all()
    if (events.length === 0) return []
    return ctx.db
      .select()
      .from(t.entries)
      .where(and(eq(t.entries.late, true), inArray(t.entries.eventId, events.map((e) => e.id))))
      .orderBy(desc(sql`rowid`))
      .all()
      .map((e) => lateRow(ctx, e))
  },

  // A late entry gets its own payment, either paid in cash now or left unpaid
  createLateEntry(ctx: Ctx, input: { competitorId: string; eventId: string; paidInCash: boolean }): LateEntryRow {
    const event = getEventRow(ctx, input?.eventId)
    const pays = needsPayment(ctx, event.competitionId)
    const competitor = getCompetitorRow(ctx, input.competitorId)
    checkEligible(ctx, competitor.id, event)
    if (ctx.db.select().from(t.entries).where(and(eq(t.entries.eventId, event.id), eq(t.entries.competitorId, competitor.id))).get()) {
      return fail('This competitor is already entered in the event.', 409)
    }
    checkNotStarted(ctx, event.id)
    const user = actor(ctx)
    if (!pays) {
      const free = { id: newId(), eventId: event.id, competitorId: competitor.id, scratched: false, paymentId: null, late: true, fee: null }
      ctx.db.insert(t.entries).values(free).run()
      record(ctx.db, user.id, 'Added late entry', `Event ${event.number}, ${competitor.names.join(' & ')}`, { after: { payment: 'not required' } })
      return lateRow(ctx, free)
    }
    const fee = lateFeeFor(ctx, competitor.id, event)
    const paid = Boolean(input.paidInCash)
    const paymentId = newId()
    ctx.db
      .insert(t.payments)
      .values({
        id: paymentId,
        teamId: competitor.teamId,
        competitionId: event.competitionId,
        late: true,
        amountDue: fee,
        amountPaid: paid ? fee : null,
        status: paid ? PaymentStatus.PaidAtVenue : PaymentStatus.Unpaid,
        checkedBy: paid ? user.id : null,
        checkedAt: paid ? now() : null,
      })
      .run()
    const entry = { id: newId(), eventId: event.id, competitorId: competitor.id, scratched: false, paymentId, late: true, fee }
    ctx.db.insert(t.entries).values(entry).run()
    record(ctx.db, user.id, 'Added late entry', `Event ${event.number}, ${competitor.names.join(' & ')}`, { after: { paidInCash: paid } })
    return lateRow(ctx, entry)
  },

  markPaidAtVenue(ctx: Ctx, paymentId: string): PaymentDetail {
    const payment = getPaymentRow(ctx, paymentId)
    if (payment.status !== PaymentStatus.Unpaid && payment.status !== PaymentStatus.Rejected) {
      return fail('Only unpaid or rejected payments can be paid at the venue.', 409)
    }
    ctx.db
      .update(t.payments)
      .set({ status: PaymentStatus.PaidAtVenue, amountPaid: payment.amountDue, rejectionReason: null, checkedBy: actor(ctx).id, checkedAt: now() })
      .where(eq(t.payments.id, paymentId))
      .run()
    applySettles(ctx, paymentId)
    const detail = paymentDetail(ctx, getPaymentRow(ctx, paymentId))
    record(ctx.db, actor(ctx).id, 'Recorded cash payment', detail.teamName, { before: { status: payment.status }, after: { status: PaymentStatus.PaidAtVenue } })
    return detail
  },

  // Takes back a payment recorded by mistake; the team's other entries on the same payment go back to unpaid too
  markUnpaid(ctx: Ctx, paymentId: string): PaymentDetail {
    const payment = getPaymentRow(ctx, paymentId)
    if (payment.status !== PaymentStatus.PaidAtVenue && payment.status !== PaymentStatus.Approved) return fail('Only a paid payment can be marked unpaid.', 409)
    ctx.db.update(t.payments).set({ status: PaymentStatus.Unpaid, amountPaid: 0, checkedBy: actor(ctx).id, checkedAt: now() }).where(eq(t.payments.id, paymentId)).run()
    revertSettles(ctx, paymentId)
    const detail = paymentDetail(ctx, getPaymentRow(ctx, paymentId))
    record(ctx.db, actor(ctx).id, 'Marked payment unpaid', detail.teamName, { before: { status: payment.status }, after: { status: PaymentStatus.Unpaid } })
    return detail
  },

  getSchedule: (ctx: Ctx, competitionId: string) => scheduleOf(ctx, competitionId),

  moveScheduledEvent(ctx: Ctx, competitionId: string, eventId: string, direction: 'up' | 'down'): ScheduleItem[] {
    const order = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).orderBy(asc(t.events.position)).all()
    const from = order.findIndex((e) => e.id === eventId)
    const to = direction === 'up' ? from - 1 : from + 1
    if (from < 0 || to < 0 || to >= order.length) return fail('That event cannot move further.')
    const a = order[from]!
    const b = order[to]!
    ctx.db.update(t.events).set({ position: b.position }).where(eq(t.events.id, a.id)).run()
    ctx.db.update(t.events).set({ position: a.position }).where(eq(t.events.id, b.id)).run()
    record(ctx.db, actor(ctx).id, 'Moved event in schedule', `Event ${a.number}`, { before: { position: a.position }, after: { position: b.position } })
    return scheduleOf(ctx, competitionId)
  },

  // Drops an event at a place in the order (1 is first), as dragging does
  moveScheduledEventTo(ctx: Ctx, competitionId: string, eventId: string, to: number): ScheduleItem[] {
    const order = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).orderBy(asc(t.events.position)).all()
    const from = order.findIndex((e) => e.id === eventId)
    if (from < 0) return fail('Event not found.', 404)
    if (!Number.isInteger(to) || to < 1 || to > order.length) return fail('That place is not in the schedule.')
    if (to - 1 !== from) {
      const [moved] = order.splice(from, 1)
      order.splice(to - 1, 0, moved!)
      order.forEach((e, i) => {
        if (e.position !== i + 1) ctx.db.update(t.events).set({ position: i + 1 }).where(eq(t.events.id, e.id)).run()
      })
      record(ctx.db, actor(ctx).id, 'Moved event in schedule', `Event ${moved!.number}`, { before: { position: from + 1 }, after: { position: to } })
    }
    return scheduleOf(ctx, competitionId)
  },

  updateCompetitor(ctx: Ctx, id: string, input: { names: string[]; teamId: string; details?: CompetitorDetails }): CompetitorRow {
    const competitor = getCompetitorRow(ctx, id)
    if (competitor.retiredAt) return fail('This competitor has been removed.', 409)
    const names = cleanNames(input?.names)
    getTeamRow(ctx, input.teamId)
    const hasEntries = ctx.db.select().from(t.entries).where(eq(t.entries.competitorId, id)).get()
    if ((names.length === 1) !== (competitor.names.length === 1) && hasEntries) {
      return fail('Remove their entries before changing between a solo dancer and a couple.', 409)
    }
    const details = input.details === undefined ? (competitor.details ?? null) : cleanDetails(ctx, names, input.details)
    ctx.db.update(t.competitors).set({ names, teamId: input.teamId, details }).where(eq(t.competitors.id, id)).run()
    // A solo dancer or a couple keeps the same entries and results; the account and other entries follow the new name
    if (names.length === competitor.names.length) {
      competitor.names.forEach((old, i) => {
        const born = details?.dancers[i]?.birthDate
        if (names[i] !== old || (born && born !== competitor.details?.dancers[i]?.birthDate)) syncPerson(ctx, old, names[i]!, born)
      })
    }
    record(ctx.db, actor(ctx).id, 'Edited competitor', names.join(' & '), { before: { names: competitor.names, teamId: competitor.teamId }, after: { names, teamId: input.teamId } })
    return competitorRow(ctx, { ...competitor, names, teamId: input.teamId, details })
  },

  deleteCompetitor(ctx: Ctx, id: string, cascade?: boolean): void {
    const competitor = getCompetitorRow(ctx, id)
    const impact = confirmCascade(ctx, 'competitor', id, cascade)
    removeCascade(ctx, 'competitor', id)
    record(ctx.db, actor(ctx).id, 'Deleted competitor', competitor.names.join(' & '), { before: { removed: impactSummary(impact) } })
  },

  // Takes an athlete out of one event, whoever entered them; the athlete and their other entries stay
  deleteEntry(ctx: Ctx, entryId: string): void {
    const entry = found(ctx.db.select().from(t.entries).where(eq(t.entries.id, entryId)).get(), 'Entry')
    const event = getEventRow(ctx, entry.eventId)
    checkNotStarted(ctx, event.id)
    checkNotFinished(ctx, event.competitionId)
    const names = entryRow(ctx, entry).names.join(' & ')
    ctx.db.delete(t.entries).where(eq(t.entries.id, entryId)).run()
    // A payment nobody has paid and no entry uses any more goes with it; a paid one stays for the secretariat to settle
    if (entry.paymentId && !ctx.db.select().from(t.entries).where(eq(t.entries.paymentId, entry.paymentId)).get()) {
      const payment = getPaymentRow(ctx, entry.paymentId)
      if (payment.status === PaymentStatus.Unpaid || payment.status === PaymentStatus.Rejected) ctx.db.delete(t.payments).where(eq(t.payments.id, payment.id)).run()
    }
    record(ctx.db, actor(ctx).id, 'Removed entry', `Event ${event.number}, ${names}`, { before: { scratched: entry.scratched, paymentId: entry.paymentId } })
  },

  deleteLateEntry(ctx: Ctx, entryId: string): void {
    const entry = lateEntry(ctx, entryId)
    const event = getEventRow(ctx, entry.eventId)
    checkNotStarted(ctx, event.id)
    checkNotFinished(ctx, event.competitionId)
    const names = entryRow(ctx, entry).names.join(' & ')
    ctx.db.delete(t.entries).where(eq(t.entries.id, entryId)).run()
    if (entry.paymentId) ctx.db.delete(t.payments).where(eq(t.payments.id, entry.paymentId)).run()
    record(ctx.db, actor(ctx).id, 'Removed late entry', `Event ${event.number}, ${names}`)
  },

  // Fixes a wrong event or payment on a late entry; the competitor stays the same
  updateLateEntry(ctx: Ctx, entryId: string, input: { eventId: string; paidInCash: boolean }): LateEntryRow {
    const entry = lateEntry(ctx, entryId)
    const event = getEventRow(ctx, input?.eventId)
    checkNotStarted(ctx, entry.eventId)
    if (event.id !== entry.eventId) {
      checkEligible(ctx, entry.competitorId, event)
      checkNotStarted(ctx, event.id)
      if (ctx.db.select().from(t.entries).where(and(eq(t.entries.eventId, event.id), eq(t.entries.competitorId, entry.competitorId))).get()) {
        return fail('This competitor is already entered in the event.', 409)
      }
    }
    const payment = getPaymentRow(ctx, entry.paymentId ?? '')
    // An edit that keeps the event keeps its price; moving it to another event prices it again
    const fee = event.id === entry.eventId ? payment.amountDue : lateFeeFor(ctx, entry.competitorId, event, entry.id)
    const paid = Boolean(input.paidInCash)
    ctx.db.update(t.entries).set({ eventId: event.id, fee }).where(eq(t.entries.id, entryId)).run()
    ctx.db
      .update(t.payments)
      .set({
        amountDue: fee,
        amountPaid: paid ? fee : null,
        status: paid ? PaymentStatus.PaidAtVenue : PaymentStatus.Unpaid,
        checkedBy: paid ? actor(ctx).id : null,
        checkedAt: paid ? now() : null,
      })
      .where(eq(t.payments.id, payment.id))
      .run()
    const updated = { ...entry, eventId: event.id, fee }
    record(ctx.db, actor(ctx).id, 'Edited late entry', `Event ${event.number}, ${entryRow(ctx, updated).names.join(' & ')}`, {
      before: { eventId: entry.eventId, status: payment.status },
      after: { eventId: event.id, paidInCash: paid },
    })
    return lateRow(ctx, updated)
  },

  // Names of the Chairperson of Adjudicators accounts, for the event form; the event keeps the chosen name as text
  getChiefOfAdjudicatorChoices(ctx: Ctx): string[] {
    return ctx.db.select({ name: t.staffUsers.name }).from(t.staffUsers).where(and(eq(t.staffUsers.role, 'chairperson'), eq(t.staffUsers.disabled, false))).orderBy(t.staffUsers.name).all().map((r) => r.name)
  },

  saveEvent(ctx: Ctx, competitionId: string, input: EventInput, id?: string): Event {
    found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    checkEvent(ctx, competitionId, input, id)
    const values = {
      number: input.number,
      ageGroup: input.ageGroup,
      class: input.class,
      discipline: input.discipline,
      dances: input.dances,
      isSolo: Boolean(input.isSolo),
      kind: input.kind ?? 'standard',
      province: kindOf(catalogOf(ctx).kinds, input.kind)?.closedToProvince ? clean(input.province) : '',
      syllabus: clean(input.syllabus).slice(0, 2000),
    }
    if (id) {
      const event = getEventRow(ctx, id)
      if (event.isSolo !== values.isSolo && ctx.db.select().from(t.entries).where(eq(t.entries.eventId, id)).get()) {
        return fail('Remove the entries before changing between solo and couple.', 409)
      }
      const usesPoints = input.usesPoints ?? event.usesPoints
      const feeId = input.feeId === undefined ? event.feeId : input.feeId || null
      // The Chief of Adjudicator can be filled in or fixed at any time
      const chiefOfAdjudicator = input.chiefOfAdjudicator === undefined ? event.chiefOfAdjudicator : clean(input.chiefOfAdjudicator).slice(0, 120)
      const unchanged = Object.entries(values).every(([key, value]) => JSON.stringify(value) === JSON.stringify(event[key as keyof typeof event]))
      // Its fee, whether it counts towards the rankings, and its Chief of Adjudicator can still change once it has started; the rest cannot
      const looseChanged = usesPoints !== event.usesPoints || feeId !== event.feeId || chiefOfAdjudicator !== event.chiefOfAdjudicator
      if (!(unchanged && looseChanged)) checkNotStarted(ctx, id)
      ctx.db.update(t.events).set({ ...values, usesPoints, feeId, chiefOfAdjudicator }).where(eq(t.events.id, id)).run()
      // Off removes what the event awarded; on awards it from the results already approved
      if (usesPoints !== event.usesPoints) {
        recomputeEventPoints(ctx, id)
        ctx.defer(() => ctx.hub.rankings())
      }
      record(ctx.db, actor(ctx).id, 'Edited event', `Event ${event.number}`, { before: toEvent(event), after: { ...values, usesPoints, feeId, chiefOfAdjudicator } })
      return toEvent({ ...event, ...values, usesPoints, feeId, chiefOfAdjudicator })
    }
    const last = ctx.db.select({ p: sql<number>`coalesce(max(${t.events.position}), 0)` }).from(t.events).where(eq(t.events.competitionId, competitionId)).get()
    const row = { id: newId(), competitionId, position: (last?.p ?? 0) + 1, ...values, usesPoints: input.usesPoints ?? true, feeId: input.feeId || null, chiefOfAdjudicator: clean(input.chiefOfAdjudicator).slice(0, 120) }
    ctx.db.insert(t.events).values(row).run()
    record(ctx.db, actor(ctx).id, 'Created event', `Event ${row.number}`, { after: values })
    return toEvent(row)
  },

  deleteEvent(ctx: Ctx, id: string, cascade?: boolean): void {
    const event = getEventRow(ctx, id)
    const impact = confirmCascade(ctx, 'event', id, cascade)
    removeCascade(ctx, 'event', id)
    record(ctx.db, actor(ctx).id, 'Deleted event', `Event ${event.number}`, { before: { removed: impactSummary(impact) } })
  },
}

// A finished competition's entries are a record
function checkNotFinished(ctx: Ctx, competitionId: string) {
  const date = ctx.db.select({ date: t.competitions.date }).from(t.competitions).where(eq(t.competitions.id, competitionId)).get()?.date
  if (date && date < new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)) fail('This competition is finished, so its entries are kept.', 409)
}

function lateEntry(ctx: Ctx, entryId: string) {
  const entry = found(ctx.db.select().from(t.entries).where(eq(t.entries.id, entryId)).get(), 'Entry')
  if (!entry.late) return fail('Only late entries can be changed here.', 409)
  return entry
}
