import {
  DEFAULT_ADVANCEMENT,
  planForEntries,
  pickCurrentCompetition,
  Role,
  RoundStatus,
  type AdjudicatorPin,
  type AdvancementRule,
  type AgeGroupDef,
  type Catalog,
  byAge,
  PaymentStatus,
  feeOf,
  hasExtraPrice,
  type FeeItem,
  type EventKindDef,
  type Team,
  type Competition,
  type Competitor,
  type CompetitorDetails,
  type Gender,
  type Entry,
  type Event,
  type Heat,
  type Mark,
  type MembershipEvent,
  type Panel,
  type Payment,
  type PaymentDetail,
  type PointsRow,
  type RankingPoint,
  type Redance,
  type Result,
  type Round,
  type StaffUser,
} from '@bis/shared'
import { crc32 } from 'node:zlib'
import { and, asc, eq, inArray, isNotNull, isNull, sql, type AnyColumn } from 'drizzle-orm'
import { fail, found, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'

// Pictures are kept as data URLs but sent as an address of their own, so a list of competitions or the home page does not
// carry every photo. The version changes with the picture, so a browser keeps it until it changes.
// A to Z, then AA: the shorter letter first
export const byLetter = (column: AnyColumn) => [sql`length(${column})`, asc(column)]

export const pictureVersion = (data: string) => `${data.length.toString(36)}${crc32(data).toString(36)}`
export const COMPETITION_IMAGE_PATH = '/api/competition-image/'
export const SITE_IMAGE_PATH = '/api/site-image/'
export const competitionImageUrl = (id: string, image: string) => `${COMPETITION_IMAGE_PATH}${id}?v=${pictureVersion(image)}`

export const toCompetition = (r: typeof t.competitions.$inferSelect): Competition => ({
  id: r.id,
  name: r.name,
  date: r.date,
  venue: r.venue,
  organizer: r.organizer,
  ...(r.executor ? { executor: r.executor } : {}),
  ...(r.scrutineer ? { scrutineer: r.scrutineer } : {}),
  ...(r.chiefOfAdjudicator ? { chiefOfAdjudicator: r.chiefOfAdjudicator } : {}),
  ...(r.compere ? { compere: r.compere } : {}),
  ...(r.discJockey ? { discJockey: r.discJockey } : {}),
  ...(r.entryDeadline ? { entryDeadline: r.entryDeadline } : {}),
  ...(r.feeDeadline ? { feeDeadline: r.feeDeadline } : {}),
  ...(r.image ? { image: competitionImageUrl(r.id, r.image) } : {}),
  paymentRequired: r.paymentRequired,
  holdResults: r.holdResults,
  resultsRevealedAt: r.resultsRevealedAt,
})

export const toEvent = (r: typeof t.events.$inferSelect): Event => ({
  id: r.id,
  competitionId: r.competitionId,
  number: r.number,
  ageGroup: r.ageGroup,
  class: r.class,
  discipline: r.discipline,
  dances: r.dances,
  isSolo: r.isSolo,
  ...(r.isDuo ? { isDuo: true } : {}),
  kind: r.kind,
  ...(r.province ? { province: r.province } : {}),
  ...(r.syllabus ? { syllabus: r.syllabus } : {}),
  usesPoints: r.usesPoints,
  feeId: r.feeId,
})

// The password hash never leaves the server
export const toTeam = (r: Omit<typeof t.teams.$inferSelect, 'retiredAt'>): Team => ({
  id: r.id,
  name: r.name,
  contactName: r.contactName,
  contactEmail: r.contactEmail,
  contactPhone: r.contactPhone,
})

export type Registration = typeof t.competitionCompetitors.$inferSelect

export const toCompetitor = (r: typeof t.competitors.$inferSelect, reg?: Registration, teamName?: string): Competitor => ({
  id: r.id,
  names: r.names,
  backNumber: reg?.backNumber ?? null,
  teamId: reg?.teamId ?? r.teamId,
  ...(reg?.teamName || teamName ? { teamName: reg?.teamName ?? teamName } : {}),
  ...(r.retiredAt ? { retired: true } : {}),
  ...(r.details ? { details: r.details } : {}),
})

export const toEntry = (r: typeof t.entries.$inferSelect): Entry => ({
  id: r.id,
  eventId: r.eventId,
  competitorId: r.competitorId,
  scratched: r.scratched,
  paymentId: r.paymentId,
  late: r.late,
})

export const toRound = (r: typeof t.rounds.$inferSelect): Round => ({
  id: r.id,
  eventId: r.eventId,
  type: r.type,
  recallNumber: r.recallNumber,
  status: r.status,
})

export const toMark = (r: typeof t.marks.$inferSelect): Mark => {
  const base = {
    id: r.id,
    roundId: r.roundId,
    adjudicatorId: r.adjudicatorId,
    competitorId: r.competitorId,
    dance: r.dance,
    submittedAt: r.submittedAt,
  }
  return r.kind === 'placing' ? { ...base, kind: 'placing', placing: r.placing ?? 0 } : { ...base, kind: 'x' }
}

export const toResult = (r: typeof t.results.$inferSelect): Result => ({
  id: r.id,
  eventId: r.eventId,
  competitorId: r.competitorId,
  place: r.place,
  placeFrom: r.placeFrom,
  placeTo: r.placeTo,
  stage: r.stage,
  approvedBy: r.approvedBy,
  approvedAt: r.approvedAt,
})

export const toRankingPoint = (r: typeof t.rankingPoints.$inferSelect): RankingPoint => ({
  id: r.id,
  competitorId: r.competitorId,
  ageGroup: r.ageGroup,
  class: r.class,
  discipline: r.discipline,
  competitionId: r.competitionId,
  points: r.points,
})

export const toStaff = (r: Pick<typeof t.staffUsers.$inferSelect, 'id' | 'name' | 'username' | 'role'> & { totpEnabled?: boolean; photo?: string | null }): StaffUser => ({
  id: r.id,
  name: r.name,
  username: r.username,
  role: r.role,
  twoStep: r.totpEnabled ?? false,
  photo: r.photo ?? null,
})

// Every account has a picture. It must be a JPEG, PNG or WebP that is small enough to keep
export function checkPhoto(photo: unknown): string {
  if (typeof photo !== 'string' || !photo) return fail('Add a photo.')
  if (!PHOTO.test(photo) || photo.length > MAX_PHOTO) return fail('Send the photo as a JPEG, PNG or WebP picture.')
  return photo
}

// A drawn signature: a small PNG
export function checkSignature(signature: unknown): string {
  if (typeof signature !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signature) || signature.length > 200_000) return fail('Draw your signature again.')
  return signature
}

export const toPin = (r: typeof t.adjudicatorPins.$inferSelect): AdjudicatorPin => ({
  competitionId: r.competitionId,
  adjudicatorId: r.adjudicatorId,
  pin: r.pin,
})

export const feesOf = (ctx: Ctx, competitionId: string): FeeItem[] =>
  ctx.db
    .select()
    .from(t.competitionFees)
    .where(eq(t.competitionFees.competitionId, competitionId))
    .orderBy(asc(t.competitionFees.sortOrder))
    .all()
    .map(({ sortOrder: _, ...fee }) => fee)

// How many of a dancer's or couple's entries in a competition were at a price that has an extra rate, so the next one
// is charged at that rate. except leaves out the entry being repriced.
export function priorEntries(ctx: Ctx, competitorId: string, competitionId: string, fees: FeeItem[], except?: string): number {
  return ctx.db
    .select({ id: t.entries.id, feeId: t.events.feeId })
    .from(t.entries)
    .innerJoin(t.events, eq(t.events.id, t.entries.eventId))
    .where(and(eq(t.entries.competitorId, competitorId), eq(t.entries.scratched, false), eq(t.events.competitionId, competitionId)))
    .all()
    .filter((e) => e.id !== except && hasExtraPrice(fees, e)).length
}

// Entries of an event whose payment is not settled; only paid entries may dance. A competition that does not ask for
// payment has none, even when it once had payments that were left unpaid.
export function unpaidEntries(ctx: Ctx, eventId: string): number {
  const row = ctx.sqlite
    .prepare(
      `SELECT count(*) AS n FROM entries e
       JOIN payments p ON p.id = e.payment_id
       JOIN events ev ON ev.id = e.event_id
       JOIN competitions c ON c.id = ev.competition_id
       WHERE e.event_id = ? AND e.scratched = 0 AND c.payment_required = 1 AND p.status IN ('unpaid', 'for_checking', 'rejected')`,
    )
    .get(eventId) as { n: number }
  return row.n
}

export const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

// The entry form's details for a competitor, with every field present; null when none were sent
export function cleanDetails(ctx: Ctx, names: string[], input: unknown): CompetitorDetails | null {
  if (input === undefined || input === null) return null
  const d = input as Partial<CompetitorDetails>
  const dancers = names.map((_, i) => {
    const x = d.dancers?.[i]
    const birthDate = clean(x?.birthDate)
    if (birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return fail('Enter each date of birth as year-month-day.')
    const gender: Gender | '' = x?.gender === 'female' || x?.gender === 'male' ? x.gender : ''
    return { birthDate, gender, address: clean(x?.address), email: clean(x?.email), phone: clean(x?.phone) }
  })
  const coachId = clean(d.coachId) || null
  if (coachId) found(ctx.db.select().from(t.coaches).where(and(eq(t.coaches.id, coachId), isNull(t.coaches.retiredAt))).get(), 'Coach')
  const memberYear = Number.isInteger(d.memberYear) && (d.memberYear as number) > 2000 ? (d.memberYear as number) : null
  const memberMonth = memberYear !== null && Number.isInteger(d.memberMonth) && (d.memberMonth as number) >= 1 && (d.memberMonth as number) <= 12 ? (d.memberMonth as number) : null
  return { province: clean(d.province), coachId, dancers, memberYear, memberMonth }
}

export function cleanNames(names: unknown, what = 'competitor'): string[] {
  const list = Array.isArray(names) ? names.map(clean).filter(Boolean) : []
  if (list.length < 1 || list.length > 2) return fail(`A ${what} is one dancer or a couple.`)
  return list
}

const sameName = (a: string, b: string) => {
  const key = (n: string) => n.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()
  return key(a) === key(b)
}

// Entries, results and the athlete's account follow a person by name, so a corrected name or birth date is copied everywhere it is kept
export function syncPerson(ctx: Ctx, from: string, to: string, birthDate?: string): void {
  const born = birthDate || undefined
  for (const c of ctx.db.select().from(t.competitors).where(isNull(t.competitors.retiredAt)).all()) {
    const i = c.names.findIndex((n) => sameName(n, from))
    if (i < 0) continue
    const names = c.names.map((n, j) => (j === i ? to : n))
    const dancer = c.details?.dancers[i]
    const details = c.details && dancer && born && dancer.birthDate !== born ? { ...c.details, dancers: c.details.dancers.map((d, j) => (j === i ? { ...d, birthDate: born } : d)) } : c.details
    if (names[i] !== c.names[i] || details !== c.details) ctx.db.update(t.competitors).set({ names, details }).where(eq(t.competitors.id, c.id)).run()
  }
  const set = { name: to, ...(born ? { birthDate: born } : {}) }
  for (const a of ctx.db.select().from(t.athletes).where(isNull(t.athletes.retiredAt)).all()) if (sameName(a.name, from)) ctx.db.update(t.athletes).set(set).where(eq(t.athletes.id, a.id)).run()
  for (const r of ctx.db.select().from(t.athleteRecords).all()) if (sameName(r.name, from)) ctx.db.update(t.athleteRecords).set(set).where(eq(t.athleteRecords.id, r.id)).run()
  for (const q of ctx.db.select().from(t.entryRequests).all()) if (sameName(q.requesterName, from)) ctx.db.update(t.entryRequests).set({ requesterName: to }).where(eq(t.entryRequests.id, q.id)).run()
}

// A person's membership year is kept on their account, their record and each entry; this sets it on all of them by name
export function syncMembership(ctx: Ctx, name: string, year: number | null): void {
  const memberMonth = year === null ? null : new Date().getMonth() + 1
  for (const c of ctx.db.select().from(t.competitors).where(isNull(t.competitors.retiredAt)).all()) {
    if (!c.names.some((n) => sameName(n, name))) continue
    const details: CompetitorDetails = c.details ?? { province: '', coachId: null, dancers: [], memberYear: null }
    ctx.db.update(t.competitors).set({ details: { ...details, memberYear: year, memberMonth } }).where(eq(t.competitors.id, c.id)).run()
  }
  for (const a of ctx.db.select().from(t.athletes).where(isNull(t.athletes.retiredAt)).all()) {
    if (!sameName(a.name, name)) continue
    ctx.db.update(t.athletes).set({ memberYear: year, memberMonth, ...(year === null ? {} : { request: null }) }).where(eq(t.athletes.id, a.id)).run()
    giveAthleteMembershipId(ctx, a.id)
  }
  for (const r of ctx.db.select().from(t.athleteRecords).all()) {
    if (!sameName(r.name, name)) continue
    ctx.db.update(t.athleteRecords).set({ memberYear: year, memberMonth, ...(year !== null && !r.membershipId ? { membershipId: nextMembershipId(ctx, 'athlete') } : {}) }).where(eq(t.athleteRecords.id, r.id)).run()
  }
}

export const getEventRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.events).where(eq(t.events.id, id)).get(), 'Event')

export const getRoundRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.rounds).where(eq(t.rounds.id, id)).get(), 'Round')

export const getCompetitorRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.competitors).where(eq(t.competitors.id, id)).get(), 'Competitor')

export const getTeamRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.teams).where(and(eq(t.teams.id, id), isNull(t.teams.retiredAt))).get(), 'Team')

export const getPaymentRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.payments).where(eq(t.payments.id, id)).get(), 'Payment')

// The competition happening now (see pickCurrentCompetition)
export function currentCompetition(ctx: Ctx) {
  return pickCurrentCompetition(ctx.db.select().from(t.competitions).all())
}

export const panelAdjudicatorIds = (ctx: Ctx, eventId: string): string[] =>
  ctx.db
    .select({ id: t.adjudicators.id })
    .from(t.panels)
    .innerJoin(t.panelMembers, eq(t.panelMembers.panelId, t.panels.id))
    .innerJoin(t.adjudicators, eq(t.adjudicators.id, t.panelMembers.adjudicatorId))
    .where(eq(t.panels.eventId, eventId))
    .orderBy(...byLetter(t.adjudicators.letter))
    .all()
    .map((r) => r.id)

// What a round recorded about who marks it: the frozen list once it has started
const frozenOf = (ctx: Ctx, roundId: string) =>
  ctx.db.select().from(t.roundAdjudicators).where(eq(t.roundAdjudicators.roundId, roundId)).orderBy(...byLetter(t.roundAdjudicators.letter)).all()

// Who marks a round: the list frozen when it started, otherwise its set, otherwise the whole panel of the event
export function roundAdjudicatorIds(ctx: Ctx, round: { id?: string; eventId: string; type: string }): string[] {
  if (round.id) {
    const frozen = frozenOf(ctx, round.id)
    if (frozen.length > 0) return frozen.map((r) => r.adjudicatorId)
  }
  const set = ctx.db
    .select({ id: t.adjudicators.id })
    .from(t.roundSets)
    .innerJoin(t.adjudicators, eq(t.adjudicators.id, t.roundSets.adjudicatorId))
    .where(and(eq(t.roundSets.eventId, round.eventId), eq(t.roundSets.roundType, round.type as never)))
    .orderBy(...byLetter(t.adjudicators.letter))
    .all()
    .map((r) => r.id)
  return set.length > 0 ? set : panelAdjudicatorIds(ctx, round.eventId)
}

// Who marks a round and whose marks count: the flag frozen when it started, otherwise the live one.
// An adjudicator who does not count still marks and submits, but never shows in a result.
export function countedAdjudicatorIds(ctx: Ctx, round: { id?: string; eventId: string; type: string }): string[] {
  const ids = roundAdjudicatorIds(ctx, round)
  const frozen = round.id ? frozenOf(ctx, round.id) : []
  const live = new Map(ctx.db.select({ id: t.adjudicators.id, counted: t.adjudicators.counted }).from(t.adjudicators).all().map((a) => [a.id, a.counted]))
  const flag = new Map(frozen.map((f) => [f.adjudicatorId, f.counted]))
  return ids.filter((id) => flag.get(id) ?? live.get(id) ?? true)
}

// The letter and name each adjudicator had in this round. A letter given to someone else since, or an adjudicator
// deleted since, does not change it.
export function roundIdentities(ctx: Ctx, round: { id: string }): Map<string, { letter: string; name: string }> {
  const live = new Map(ctx.db.select().from(t.adjudicators).all().map((a) => [a.id, { letter: a.letter, name: a.name }]))
  for (const f of frozenOf(ctx, round.id)) live.set(f.adjudicatorId, { letter: f.letter, name: f.name })
  return live
}

// Called when a round goes on the floor; clearing the floor calls it with clear
export function freezeRound(ctx: Ctx, round: { id: string; eventId: string; type: string }, clear = false) {
  ctx.db.delete(t.roundAdjudicators).where(eq(t.roundAdjudicators.roundId, round.id)).run()
  if (clear) return
  const ids = roundAdjudicatorIds(ctx, { eventId: round.eventId, type: round.type })
  if (ids.length === 0) return
  const rows = ctx.db.select().from(t.adjudicators).where(inArray(t.adjudicators.id, ids)).all()
  for (const a of rows) ctx.db.insert(t.roundAdjudicators).values({ roundId: round.id, adjudicatorId: a.id, letter: a.letter, name: a.name, counted: a.counted }).run()
}

// The rounds on the floor, newest first. A competition can have several at once, each with its own adjudicators
export function floorRounds(ctx: Ctx, competitionId?: string) {
  return ctx.db
    .select({ round: t.rounds, competitionId: t.events.competitionId })
    .from(t.rounds)
    .innerJoin(t.events, eq(t.events.id, t.rounds.eventId))
    .where(and(isNotNull(t.rounds.onFloorAt), competitionId ? eq(t.events.competitionId, competitionId) : undefined))
    .all()
    .sort((a, b) => (b.round.onFloorAt ?? '').localeCompare(a.round.onFloorAt ?? ''))
}

export const toPanel = (ctx: Ctx, row: typeof t.panels.$inferSelect): Panel => ({
  id: row.id,
  eventId: row.eventId,
  adjudicatorIds: panelAdjudicatorIds(ctx, row.eventId),
})

export const activeEntryRows = (ctx: Ctx, eventId: string) =>
  ctx.db
    .select()
    .from(t.entries)
    .where(and(eq(t.entries.eventId, eventId), eq(t.entries.scratched, false)))
    .all()

// Couples a confirmed incident has taken out of an event's public pages, by event
export function removedByEvent(ctx: Ctx, eventIds?: string[]): Map<string, Set<string>> {
  const rows = ctx.db
    .select({ eventId: t.incidents.eventId, competitorId: t.incidents.competitorId })
    .from(t.incidents)
    .where(and(inArray(t.incidents.status, ['applied', 'undo_pending']), eventIds ? inArray(t.incidents.eventId, eventIds) : undefined))
    .all()
  const map = new Map<string, Set<string>>()
  for (const r of rows) map.set(r.eventId, (map.get(r.eventId) ?? new Set<string>()).add(r.competitorId))
  return map
}

export const removedFrom = (ctx: Ctx, eventId: string): Set<string> => removedByEvent(ctx, [eventId]).get(eventId) ?? new Set<string>()

// The couples a redance covers: the ones chosen, otherwise the whole heat
export function redanceMembers(ctx: Ctx, r: typeof t.redances.$inferSelect): string[] {
  return r.competitorIds ?? heatsOfRound(ctx, r.roundId).find((h) => h.number === r.heat)?.competitorIds ?? []
}

export const toRedance = (r: typeof t.redances.$inferSelect, competitorIds: string[]): Redance => ({
  id: r.id,
  roundId: r.roundId,
  seq: r.seq,
  heat: r.heat,
  competitorIds,
  reason: r.reason,
  startedAt: r.startedAt,
  doneAt: r.doneAt,
  required: Object.keys(r.required),
  redone: r.redone,
  counts: r.required,
})

// The redance still waiting for marks in a round, if any
export const openRedance = (ctx: Ctx, roundId: string) =>
  ctx.db.select().from(t.redances).where(and(eq(t.redances.roundId, roundId), isNull(t.redances.doneAt))).get()

// The open redance this adjudicator still has to re-mark
export function owedRedance(ctx: Ctx, roundId: string, adjudicatorId: string) {
  const open = openRedance(ctx, roundId)
  return open && open.required[adjudicatorId] && !open.redone.includes(adjudicatorId) ? open : undefined
}

export const roundsOfEvent = (ctx: Ctx, eventId: string) =>
  ctx.db.select().from(t.rounds).where(eq(t.rounds.eventId, eventId)).orderBy(asc(t.rounds.position)).all()

export function heatsOfRound(ctx: Ctx, roundId: string): Heat[] {
  const heats = ctx.db.select().from(t.heats).where(eq(t.heats.roundId, roundId)).orderBy(asc(t.heats.number)).all()
  if (heats.length === 0) return []
  const members = ctx.db
    .select()
    .from(t.heatCompetitors)
    .where(inArray(t.heatCompetitors.heatId, heats.map((h) => h.id)))
    .all()
  return heats.map((h) => ({
    id: h.id,
    roundId: h.roundId,
    number: h.number,
    competitorIds: members.filter((m) => m.heatId === h.id).map((m) => m.competitorId),
  }))
}

// The competitors of one competition: back number, and the team and coach they dance for there
export const registrationsOf = (ctx: Ctx, competitionId: string): Map<string, Registration> =>
  new Map(ctx.db.select().from(t.competitionCompetitors).where(eq(t.competitionCompetitors.competitionId, competitionId)).all().map((r) => [r.competitorId, r]))

// The dancers of a competition whose back number is frozen: they are in an event that has started, or on a result or mark in it.
// Their number is on record there, so it is never changed or cleared.
export function frozenNumbers(ctx: Pick<Ctx, 'sqlite'>, competitionId: string): Set<string> {
  const events = "SELECT id FROM events WHERE competition_id = ?"
  const ids = ctx.sqlite
    .prepare(
      `SELECT n.competitor_id AS id FROM entries n WHERE n.event_id IN (SELECT event_id FROM rounds WHERE status <> 'pending' AND event_id IN (${events}))
       UNION SELECT competitor_id FROM results WHERE event_id IN (${events})
       UNION SELECT m.competitor_id FROM marks m JOIN rounds r ON r.id = m.round_id WHERE r.event_id IN (${events})`,
    )
    .all(competitionId, competitionId, competitionId) as { id: string }[]
  return new Set(ids.map((r) => r.id))
}

export const competitionIdOf = (ctx: Ctx, eventId: string): string => getEventRow(ctx, eventId).competitionId

export function backNumbers(ctx: Ctx, competitionId: string, ids: string[]): Map<string, number | null> {
  if (ids.length === 0) return new Map()
  const registered = registrationsOf(ctx, competitionId)
  return new Map(ids.map((id) => [id, registered.get(id)?.backNumber ?? null]))
}

// The team each competitor danced for in the competition
export function teamNamesIn(ctx: Ctx, competitionId: string): (competitor: { id: string; teamId: string }) => string {
  const registered = registrationsOf(ctx, competitionId)
  const teams = new Map(ctx.db.select().from(t.teams).all().map((c) => [c.id, c.name]))
  return (c) => registered.get(c.id)?.teamName ?? teams.get(c.teamId) ?? ''
}

// A team's logo is the picture on its team account
export function teamLogosIn(ctx: Ctx, competitionId: string): (competitor: { id: string; teamId: string }) => string | null {
  const registered = registrationsOf(ctx, competitionId)
  const logos = new Map(ctx.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.role, 'team')).all().flatMap((a) => (a.linkedId && a.photo ? [[a.linkedId, a.photo] as const] : [])))
  return (c) => logos.get(registered.get(c.id)?.teamId ?? c.teamId) ?? null
}

const MAX_HEAT = 12

// Splits a field into the fewest even heats of at most 12, lowest back numbers first
export function splitIntoHeats(ctx: Ctx, competitionId: string, ids: string[]): string[][] {
  if (ids.length === 0) return []
  const numbers = backNumbers(ctx, competitionId, ids)
  const sorted = [...ids].sort((a, b) => (numbers.get(a) ?? Infinity) - (numbers.get(b) ?? Infinity))
  const count = Math.ceil(sorted.length / MAX_HEAT)
  const size = Math.ceil(sorted.length / count)
  return Array.from({ length: count }, (_, i) => sorted.slice(i * size, (i + 1) * size))
}

export function saveHeats(ctx: Ctx, roundId: string, groups: string[][]) {
  ctx.db.delete(t.heats).where(eq(t.heats.roundId, roundId)).run()
  groups.forEach((competitorIds, i) => {
    const id = `${roundId}:h${i + 1}`
    ctx.db.insert(t.heats).values({ id, roundId, number: i + 1 }).run()
    for (const competitorId of competitorIds) ctx.db.insert(t.heatCompetitors).values({ heatId: id, competitorId }).run()
  })
}

export const roundAdvanced = (status: RoundStatus) =>
  status === RoundStatus.Approved || status === RoundStatus.Published

// Numbers the chairperson has excused from an event
export const excusedFrom = (ctx: Ctx, eventId: string): Set<string> =>
  new Set(ctx.db.select({ id: t.excuses.competitorId }).from(t.excuses).where(eq(t.excuses.eventId, eventId)).all().map((r) => r.id))

// The competitors in a round: everyone entered while the first round has not started (heats saved earlier may be out
// of date); else its saved heats; else whoever the previous round recalled, once that round is decided
export function fullFieldOf(ctx: Ctx, round: typeof t.rounds.$inferSelect): string[] {
  const previous = roundsOfEvent(ctx, round.eventId).find((r) => r.position === round.position - 1)
  if (!previous && round.status === 'pending') return activeEntryRows(ctx, round.eventId).map((e) => e.competitorId)
  const saved = heatsOfRound(ctx, round.id).flatMap((h) => h.competitorIds)
  if (saved.length > 0) return saved
  if (!previous) return activeEntryRows(ctx, round.eventId).map((e) => e.competitorId)
  return []
}

// Who dances the round now: its field without the excused, until the round is decided
export function fieldOf(ctx: Ctx, round: typeof t.rounds.$inferSelect): string[] {
  const all = fullFieldOf(ctx, round)
  if (roundAdvanced(round.status)) return all
  const excused = excusedFrom(ctx, round.eventId)
  return excused.size === 0 ? all : all.filter((id) => !excused.has(id))
}

// Saved heats brought up to date with the field: anyone who left (scratched) is dropped, and anyone entered since goes
// into the smallest heat, so nobody is missing from the heats
export function reconcileHeats(saved: string[][], field: string[]): string[][] {
  const inField = new Set(field)
  const groups = saved.map((ids) => ids.filter((id) => inField.has(id)))
  const placed = new Set(groups.flat())
  for (const id of field) {
    if (placed.has(id)) continue
    let smallest = 0
    groups.forEach((g, i) => {
      if (g.length < groups[smallest]!.length) smallest = i
    })
    groups[smallest]!.push(id)
  }
  return groups.filter((g) => g.length > 0)
}

// The heats of a round as they stand now
export function currentHeatGroups(ctx: Ctx, round: typeof t.rounds.$inferSelect): string[][] {
  const saved = heatsOfRound(ctx, round.id).map((h) => h.competitorIds)
  return saved.length === 0 ? [] : reconcileHeats(saved, fieldOf(ctx, round))
}

// The scrutineer's advancement table for a competition, or the built-in default
export function advancementOf(ctx: Ctx, competitionId: string): AdvancementRule[] {
  const row = ctx.db.select().from(t.advancementRules).where(eq(t.advancementRules.competitionId, competitionId)).get()
  return row ? (JSON.parse(row.rules) as AdvancementRule[]) : DEFAULT_ADVANCEMENT
}

// Which rounds an event of this size needs, and how many each recalls
export const planFor = (ctx: Ctx, competitionId: string, entryCount: number) => planForEntries(advancementOf(ctx, competitionId), entryCount)

// What each entry of a payment was charged. Rows with no amount kept (sample data) are worked out from the fees now.
function pricedLines<L extends { eventId: string; eventNumber: number; names: string[]; charged: number | null }>(ctx: Ctx, payment: typeof t.payments.$inferSelect, lines: L[]): Array<L & { fee: number }> {
  if (payment.late) return lines.map((l) => ({ ...l, fee: payment.amountDue }))
  const fees = payment.competitionId ? feesOf(ctx, payment.competitionId) : []
  const feeIds = new Map(
    ctx.db.select({ id: t.events.id, feeId: t.events.feeId }).from(t.events).where(inArray(t.events.id, lines.map((l) => l.eventId))).all().map((e) => [e.id, e.feeId]),
  )
  const seen = new Set<string>()
  const priced = new Map<L, number>()
  for (const line of [...lines].sort((a, b) => a.eventNumber - b.eventNumber)) {
    const fee = feeOf(fees, { feeId: feeIds.get(line.eventId) })
    const who = line.names.join('|')
    const extra = fee?.extra ?? null
    priced.set(line, !fee ? 0 : extra !== null && seen.has(who) ? extra : fee.amount)
    if (extra !== null) seen.add(who)
  }
  return lines.map((l) => ({ ...l, fee: l.charged ?? priced.get(l)! }))
}

// An athlete's membership payments; the screenshot stays on the server and a list carries only the address it is shown from
// A decision shows the screenshot sent with the payment it settles, so it is kept once
export const historyOf = (r: typeof t.athletes.$inferSelect): MembershipEvent[] => {
  const all = r.membershipHistory ?? []
  return all.map(({ receipt, ...e }, i) => {
    const source = receipt ? i : e.kind === 'sent' ? -1 : all.findLastIndex((x, j) => j < i && x.kind === 'sent' && x.year === e.year && Boolean(x.receipt))
    return source >= 0 ? { ...e, receiptUrl: `/api/membership-receipt/${r.id}/${source}` } : e
  })
}

export function paymentDetail(ctx: Ctx, row: typeof t.payments.$inferSelect): PaymentDetail {
  const lines = ctx.db
    .select({
      entryId: t.entries.id,
      charged: t.entries.fee,
      eventId: t.events.id,
      eventNumber: t.events.number,
      dances: t.events.dances,
      isSolo: t.events.isSolo,
      names: t.competitors.names,
    })
    .from(t.entries)
    .innerJoin(t.events, eq(t.events.id, t.entries.eventId))
    .innerJoin(t.competitors, eq(t.competitors.id, t.entries.competitorId))
    .where(eq(t.entries.paymentId, row.id))
    .all()
  const team = ctx.db.select().from(t.teams).where(eq(t.teams.id, row.teamId)).get()
  const payment: Payment = {
    id: row.id,
    teamId: row.teamId,
    entryIds: lines.map((l) => l.entryId),
    amountDue: row.amountDue,
    amountPaid: row.amountPaid,
    referenceNumber: row.referenceNumber,
    receiptUrl: row.receipt ? `/api/payment-receipt/${row.id}` : null,
    status: row.status,
    rejectionReason: row.rejectionReason,
    checkedBy: row.checkedBy,
    checkedAt: row.checkedAt,
  }
  return {
    ...payment,
    teamName: team?.name ?? 'Unknown team',
    lines: pricedLines(ctx, row, lines).map((l) => ({
      entryId: l.entryId,
      eventId: l.eventId,
      eventNumber: l.eventNumber,
      dances: l.dances,
      competitorNames: l.names,
      fee: l.fee,
    })),
  }
}

const toKind = (r: typeof t.eventKinds.$inferSelect): EventKindDef => ({
  id: r.id,
  name: r.name,
  closedToProvince: r.closedToProvince,
  disciplines: r.disciplines,
  requires: r.requires,
  ...(r.retired ? { retired: true } : {}),
})

const toAgeGroup = (r: typeof t.ageGroups.$inferSelect): AgeGroupDef => ({
  id: r.id,
  name: r.name,
  short: r.short,
  bornFrom: r.bornFrom,
  bornTo: r.bornTo,
  ...(r.retired ? { retired: true } : {}),
  family: r.family ?? r.id,
})

// The kinds in the order the admin keeps them, and the age groups from the youngest to the oldest
export const catalogOf = (ctx: Ctx): Catalog => ({
  kinds: ctx.db.select().from(t.eventKinds).orderBy(asc(t.eventKinds.sortOrder)).all().map(toKind),
  classes: ctx.db.select().from(t.eventClasses).orderBy(asc(t.eventClasses.sortOrder)).all().map((c) => ({ name: c.name, ...(c.retired ? { retired: true } : {}) })),
  ageGroups: ctx.db
    .select()
    .from(t.ageGroups)
    .all()
    .map(toAgeGroup)
    .sort(byAge),
})

export const pointsRows = (ctx: Pick<Ctx, 'db'>): PointsRow[] =>
  ctx.db
    .select()
    .from(t.pointsTable)
    .orderBy(asc(t.pointsTable.sortOrder))
    .all()
    .map((r) => ({ place: r.place, ...(r.round ? { round: r.round } : {}), label: r.label, points: r.points }))

// Once a payment is paid, the memberships it covered count for the year
// A membership ID is given once, the first time the membership fee is paid: A-00001 for an athlete, C-00001 for a coach.
// The number runs on from the highest one given.
export function nextMembershipId(ctx: Ctx, kind: 'athlete' | 'coach'): string {
  // An athlete number also counts the records added before an account exists
  const [table, prefix] = kind === 'athlete' ? ['(SELECT membership_id FROM athletes UNION ALL SELECT membership_id FROM athlete_records)', 'A'] : ['coaches', 'C']
  const row = ctx.sqlite.prepare(`SELECT max(CAST(substr(membership_id, 3) AS INTEGER)) AS n FROM ${table} WHERE membership_id LIKE ?`).get(`${prefix}-%`) as { n: number | null }
  return `${prefix}-${String((row.n ?? 0) + 1).padStart(5, '0')}`
}

export function giveAthleteMembershipId(ctx: Ctx, athleteId: string): string | null {
  const row = ctx.db.select().from(t.athletes).where(eq(t.athletes.id, athleteId)).get()
  if (!row || row.memberYear === null) return row?.membershipId ?? null
  if (row.membershipId) return row.membershipId
  const membershipId = nextMembershipId(ctx, 'athlete')
  ctx.db.update(t.athletes).set({ membershipId }).where(eq(t.athletes.id, athleteId)).run()
  return membershipId
}

export function giveCoachMembershipId(ctx: Ctx, coachId: string): string | null {
  const row = ctx.db.select().from(t.coaches).where(eq(t.coaches.id, coachId)).get()
  if (!row || row.memberYear === null) return row?.membershipId ?? null
  if (row.membershipId) return row.membershipId
  const membershipId = nextMembershipId(ctx, 'coach')
  ctx.db.update(t.coaches).set({ membershipId }).where(eq(t.coaches.id, coachId)).run()
  return membershipId
}

export function applySettles(ctx: Ctx, paymentId: string) {
  const settles = getPaymentRow(ctx, paymentId).settles
  if (!settles) return
  const was: NonNullable<t.PaymentSettles['was']> = {}
  if (settles.competitorId) {
    const competitor = ctx.db.select().from(t.competitors).where(eq(t.competitors.id, settles.competitorId)).get()
    if (competitor) {
      const details: CompetitorDetails = competitor.details ?? { province: '', coachId: null, dancers: [], memberYear: null }
      was.competitor = details.memberYear
      ctx.db.update(t.competitors).set({ details: { ...details, memberYear: settles.year } }).where(eq(t.competitors.id, competitor.id)).run()
    }
  }
  if (settles.coachId) {
    const coach = ctx.db.select().from(t.coaches).where(eq(t.coaches.id, settles.coachId)).get()
    const set: { memberYear?: number; summitYear?: number } = {}
    if (settles.coachMembership) {
      was.coachMember = coach?.memberYear ?? null
      set.memberYear = settles.year
    }
    if (settles.coachSummit) {
      was.coachSummit = coach?.summitYear ?? null
      set.summitYear = settles.year
    }
    if (Object.keys(set).length > 0) ctx.db.update(t.coaches).set(set).where(eq(t.coaches.id, settles.coachId)).run()
    if (set.memberYear !== undefined) giveCoachMembershipId(ctx, settles.coachId)
  }
  ctx.db.update(t.payments).set({ settles: { ...settles, was } }).where(eq(t.payments.id, paymentId)).run()
}

// Takes back what paying this payment recorded. A year another paid payment also settles stays, and so does one that
// has been changed since. A membership ID, once given, is kept.
export function revertSettles(ctx: Ctx, paymentId: string) {
  const settles = getPaymentRow(ctx, paymentId).settles
  if (!settles) return
  const others = ctx.db
    .select()
    .from(t.payments)
    .where(inArray(t.payments.status, [PaymentStatus.Approved, PaymentStatus.PaidAtVenue]))
    .all()
    .flatMap((p) => (p.id !== paymentId && p.settles?.year === settles.year ? [p.settles] : []))
  if (settles.competitorId && !others.some((o) => o.competitorId === settles.competitorId)) {
    const competitor = ctx.db.select().from(t.competitors).where(eq(t.competitors.id, settles.competitorId)).get()
    if (competitor?.details?.memberYear === settles.year) {
      ctx.db.update(t.competitors).set({ details: { ...competitor.details, memberYear: settles.was?.competitor ?? null } }).where(eq(t.competitors.id, competitor.id)).run()
    }
  }
  const coach = settles.coachId ? ctx.db.select().from(t.coaches).where(eq(t.coaches.id, settles.coachId)).get() : undefined
  if (!coach) return
  const paidElsewhere = (key: 'coachMembership' | 'coachSummit') => others.some((o) => o.coachId === coach.id && o[key])
  const set: { memberYear?: number | null; summitYear?: number | null } = {}
  if (settles.coachMembership && !paidElsewhere('coachMembership') && coach.memberYear === settles.year) set.memberYear = settles.was?.coachMember ?? null
  if (settles.coachSummit && !paidElsewhere('coachSummit') && coach.summitYear === settles.year) set.summitYear = settles.was?.coachSummit ?? null
  if (Object.keys(set).length > 0) ctx.db.update(t.coaches).set(set).where(eq(t.coaches.id, coach.id)).run()
}

const STAFF_ROLES: Role[] = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson, Role.Compere, Role.Barker]
export const isStaff = (ctx: Ctx) => ctx.user !== null && STAFF_ROLES.includes(ctx.user.role)

// Events of competitions that hold their results until the awarding and have not revealed them yet
export function heldEventIds(ctx: Ctx): Set<string> {
  return new Set(
    ctx.db
      .select({ id: t.events.id })
      .from(t.events)
      .innerJoin(t.competitions, eq(t.competitions.id, t.events.competitionId))
      .where(and(eq(t.competitions.holdResults, true), isNull(t.competitions.resultsRevealedAt)))
      .all()
      .map((r) => r.id),
  )
}

// Events whose final has not been published yet, or whose results are held for the awarding: only staff may see their results
export function hiddenEventIds(ctx: Ctx): Set<string> {
  if (isStaff(ctx)) return new Set()
  const unpublished = ctx.db
    .select({ eventId: t.rounds.eventId })
    .from(t.rounds)
    .where(and(eq(t.rounds.type, 'final'), inArray(t.rounds.status, ['pending', 'marking', 'review', 'approved'])))
    .all()
    .map((r) => r.eventId)
  return new Set([...unpublished, ...heldEventIds(ctx)])
}

// The shortest password an athlete, coach or team can choose
export const MIN_PASSWORD = 8

// A profile picture: a small JPEG, PNG or WebP as a data URL
export const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/
export const MAX_PHOTO = 400_000
// A drawn or uploaded signature is a small PNG sent as a data URL
export const PNG_PREFIX = 'data:image/png;base64,'
export const MAX_SIGNATURE = 150_000

// A payment screenshot, as a data URL
export const MAX_RECEIPT = 1_500_000
