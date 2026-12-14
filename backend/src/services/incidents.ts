import {
  INCIDENT_NOTE_MAX,
  INCIDENT_NOTE_MIN,
  Role,
  RoundStatus,
  type Incident,
  type IncidentMark,
  type IncidentReason,
  type IncidentStep,
  type PlaceChange,
  type RemovalPreview,
  compareLetters,
} from '@bis/shared'
import { and, eq, inArray } from 'drizzle-orm'
import { record } from '../core/audit.ts'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'
import { newId, now } from '../ids.ts'
import { pointsForResults, recomputeEventPoints, type PlacedResult } from './ranking.ts'
import { computePlaces } from './scrutiny.ts'
import { backNumbers, competitionIdOf, fieldOf, getEventRow, removedFrom, roundIdentities, roundsOfEvent } from './shared.ts'

type Row = typeof t.incidents.$inferSelect
type Event = typeof t.events.$inferSelect
type Places = Array<PlacedResult & { place: number }>

const FINALIST = 'A finalist cannot be removed: the final would have to be worked out again.'

const incidentRow = (ctx: Ctx, id: string) => found(ctx.db.select().from(t.incidents).where(eq(t.incidents.id, id)).get(), 'Incident')
const resultsOf = (ctx: Ctx, eventId: string) => ctx.db.select().from(t.results).where(eq(t.results.eventId, eventId)).all()

const key = (r: PlacedResult) => `${r.competitorId}|${r.placeFrom}|${r.placeTo}|${r.stage}`
const samePlaces = (a: PlacedResult[], b: PlacedResult[]) => a.length === b.length && new Set([...a, ...b].map(key)).size === a.length

function publishedFinal(ctx: Ctx, eventId: string) {
  const final = roundsOfEvent(ctx, eventId).find((r) => r.recallNumber === null)
  if (!final || final.status !== RoundStatus.Published) return fail('This works only once the final of the event is published.', 409)
  return final
}

// The places with these couples left out. Refused unless the same calculation first gives exactly the published places,
// so results that came from somewhere else are never rewritten
function placesAfter(ctx: Ctx, eventId: string, excluded: Set<string>): Places {
  const final = publishedFinal(ctx, eventId)
  let next: Places | undefined
  try {
    if (samePlaces(computePlaces(ctx, final, removedFrom(ctx, eventId)), resultsOf(ctx, eventId))) next = computePlaces(ctx, final, excluded)
  } catch {
    next = undefined
  }
  return next ?? fail('The published places of this event cannot be worked out again from its rounds, so nothing was changed.', 409)
}

function checkRemovable(ctx: Ctx, eventId: string, competitorId: string) {
  const final = publishedFinal(ctx, eventId)
  if (removedFrom(ctx, eventId).has(competitorId)) return fail('This couple is already removed from the event.', 409)
  if (fieldOf(ctx, final).includes(competitorId)) return fail(FINALIST, 409)
  const result = resultsOf(ctx, eventId).find((r) => r.competitorId === competitorId)
  if (!result) return fail('This couple has no published place in the event.', 409)
  if (result.stage === 'final') return fail(FINALIST, 409)
}

function changesBetween(ctx: Ctx, event: Event, next: Places): PlaceChange[] {
  const before = resultsOf(ctx, event.id)
  const worth = (rows: PlacedResult[]) => new Map(event.usesPoints ? pointsForResults(ctx, rows).map((p) => [p.competitorId, p.points]) : [])
  const [pointsBefore, pointsAfter] = [worth(before), worth(next)]
  const beforeOf = new Map<string, PlacedResult>(before.map((r) => [r.competitorId, r]))
  const nextOf = new Map<string, PlacedResult>(next.map((r) => [r.competitorId, r]))
  const ids = [...new Set([...beforeOf.keys(), ...nextOf.keys()])]
  const people = new Map(ids.length === 0 ? [] : ctx.db.select().from(t.competitors).where(inArray(t.competitors.id, ids)).all().map((c) => [c.id, c]))
  const numbers = backNumbers(ctx, event.competitionId, ids)
  const range = (r: PlacedResult | undefined) => (r ? { from: r.placeFrom, to: r.placeTo } : null)
  return ids
    .map((competitorId) => ({
      competitorId,
      backNumber: numbers.get(competitorId) ?? null,
      names: people.get(competitorId)?.names ?? [],
      // A couple being put back had no place before
      before: range(beforeOf.get(competitorId)),
      after: range(nextOf.get(competitorId)),
      pointsBefore: pointsBefore.get(competitorId) ?? 0,
      pointsAfter: pointsAfter.get(competitorId) ?? 0,
    }))
    .filter((c) => c.before?.from !== c.after?.from || c.before?.to !== c.after?.to || c.pointsAfter !== c.pointsBefore)
    .sort((a, b) => (a.before ?? a.after)!.from - (b.before ?? b.after)!.from || (a.backNumber ?? 0) - (b.backNumber ?? 0))
}

function marksGiven(ctx: Ctx, eventId: string, competitorId: string): IncidentMark[] {
  return roundsOfEvent(ctx, eventId).flatMap((round) => {
    const adjudicators = roundIdentities(ctx, round)
    return (
    ctx.db
      .select()
      .from(t.marks)
      .where(and(eq(t.marks.roundId, round.id), eq(t.marks.competitorId, competitorId)))
      .all()
      .map((m) => ({
        roundType: round.type,
        letter: adjudicators.get(m.adjudicatorId)?.letter ?? '?',
        adjudicator: adjudicators.get(m.adjudicatorId)?.name ?? '',
        dance: m.dance,
        placing: m.placing,
      }))
      .sort((a, b) => compareLetters(a.letter, b.letter))
    )
  })
}

// Who is left out once the waiting request is confirmed: one more for a removal, one fewer for an undo
function excludedAfter(ctx: Ctx, row: Row) {
  const excluded = removedFrom(ctx, row.eventId)
  if (row.status === 'pending') excluded.add(row.competitorId)
  else excluded.delete(row.competitorId)
  return excluded
}

// Writes the new places over the old, keeping who approved the results and when
function storePlaces(ctx: Ctx, eventId: string, next: Places) {
  const stored = resultsOf(ctx, eventId)
  const approval = found(stored[0], 'Results')
  const wanted = new Map(next.map((r) => [r.competitorId, r]))
  for (const r of stored) {
    const to = wanted.get(r.competitorId)
    if (!to) ctx.db.delete(t.results).where(eq(t.results.id, r.id)).run()
    else ctx.db.update(t.results).set({ place: to.place, placeFrom: to.placeFrom, placeTo: to.placeTo, stage: to.stage }).where(eq(t.results.id, r.id)).run()
  }
  for (const r of next) {
    if (stored.some((s) => s.competitorId === r.competitorId)) continue
    ctx.db.insert(t.results).values({ id: newId(), eventId, ...r, approvedBy: approval.approvedBy, approvedAt: approval.approvedAt }).run()
  }
  recomputeEventPoints(ctx, eventId)
}

const step = (ctx: Ctx, action: IncidentStep['action'], note: string | null = null): IncidentStep => ({ action, by: actor(ctx).name, at: now(), note })

const describe = (ctx: Ctx, row: Pick<Row, 'eventId' | 'backNumber' | 'names'>) =>
  `Event ${getEventRow(ctx, row.eventId).number}, No. ${row.backNumber ?? '–'} ${row.names.join(' & ')}`

function checkNote(note: unknown): string {
  const text = typeof note === 'string' ? note.trim() : ''
  if (text.length < INCIDENT_NOTE_MIN || text.length > INCIDENT_NOTE_MAX) return fail(`Write what happened, in ${INCIDENT_NOTE_MIN} to ${INCIDENT_NOTE_MAX} characters.`)
  return text
}

const alert = (ctx: Ctx, role: Role, title: string, detail: string) =>
  ctx.defer(() => ctx.hub.alert([role], { title, detail, link: '/scrutineer/incidents' }))

// The public pages, the rankings and the compere all read the new places
function announceChange(ctx: Ctx, event: Event) {
  const published = roundsOfEvent(ctx, event.id).filter((r) => r.status === RoundStatus.Published)
  ctx.defer(() => {
    for (const r of published) ctx.hub.published({ competitionId: event.competitionId, eventId: event.id, roundId: r.id })
    ctx.hub.rankings()
    ctx.hub.program()
    ctx.afterApproval?.()
  })
}

function toIncident(ctx: Ctx, row: Row, event: Event, competitionName: string): Incident {
  let { changes } = row
  let blocked: string | null = null
  if (row.status === 'pending' || row.status === 'undo_pending') {
    try {
      changes = changesBetween(ctx, event, placesAfter(ctx, row.eventId, excludedAfter(ctx, row)))
    } catch (error) {
      blocked = error instanceof Error ? error.message : 'This cannot be confirmed.'
    }
  }
  return {
    ...row,
    competitionId: event.competitionId,
    competitionName,
    eventNumber: event.number,
    dances: event.dances,
    ageGroup: event.ageGroup,
    class: event.class,
    changes,
    blocked,
  }
}

function preview(ctx: Ctx, eventId: string, competitorId: string): RemovalPreview {
  const event = getEventRow(ctx, eventId)
  checkRemovable(ctx, eventId, competitorId)
  const next = placesAfter(ctx, eventId, removedFrom(ctx, eventId).add(competitorId))
  return { marks: marksGiven(ctx, eventId, competitorId), changes: changesBetween(ctx, event, next) }
}

export const incidents = {
  // Newest first
  getIncidents(ctx: Ctx): Incident[] {
    return ctx.db
      .select({ row: t.incidents, event: t.events, competition: t.competitions.name })
      .from(t.incidents)
      .innerJoin(t.events, eq(t.events.id, t.incidents.eventId))
      .innerJoin(t.competitions, eq(t.competitions.id, t.events.competitionId))
      .all()
      .sort((a, b) => b.row.requestedAt.localeCompare(a.row.requestedAt))
      .map((r) => toIncident(ctx, r.row, r.event, r.competition))
  },

  getRemovalPreview: preview,

  requestRemoval(ctx: Ctx, eventId: string, competitorId: string, reason: IncidentReason, note: string): void {
    if (reason !== 'absent' && reason !== 'withdrew') return fail('Choose absent or withdrew.')
    const text = checkNote(note)
    const planned = preview(ctx, eventId, competitorId)
    const waiting = ctx.db
      .select()
      .from(t.incidents)
      .where(and(eq(t.incidents.eventId, eventId), eq(t.incidents.competitorId, competitorId), eq(t.incidents.status, 'pending')))
      .get()
    if (waiting) return fail('There is already a request for this couple.', 409)
    const competitor = found(ctx.db.select().from(t.competitors).where(eq(t.competitors.id, competitorId)).get(), 'Competitor')
    const row: Row = {
      id: newId(),
      eventId,
      competitorId,
      backNumber: backNumbers(ctx, competitionIdOf(ctx, eventId), [competitorId]).get(competitorId) ?? null,
      names: competitor.names,
      reason,
      note: text,
      status: 'pending',
      requestedAt: now(),
      marks: planned.marks,
      changes: planned.changes,
      history: [step(ctx, 'requested', text)],
    }
    ctx.db.insert(t.incidents).values(row).run()
    const what = describe(ctx, row)
    record(ctx.db, actor(ctx).id, 'Requested did-not-dance removal', what, { after: { incidentId: row.id, reason, note: text } })
    alert(ctx, Role.Chairperson, 'Removal waiting for you', what)
  },

  // Confirms whatever is waiting: the removal, or its undo
  confirmIncident(ctx: Ctx, id: string): void {
    const row = incidentRow(ctx, id)
    if (row.status !== 'pending' && row.status !== 'undo_pending') return fail('There is nothing waiting to be confirmed.', 409)
    const undo = row.status === 'undo_pending'
    const event = getEventRow(ctx, row.eventId)
    if (!undo) checkRemovable(ctx, row.eventId, row.competitorId)
    const next = placesAfter(ctx, row.eventId, excludedAfter(ctx, row))
    const changes = changesBetween(ctx, event, next)
    // An undone record keeps what the removal had changed
    const applied = undo ? {} : { changes, marks: marksGiven(ctx, row.eventId, row.competitorId) }
    storePlaces(ctx, row.eventId, next)
    ctx.db
      .update(t.incidents)
      .set({ status: undo ? 'undone' : 'applied', ...applied, history: [...row.history, step(ctx, undo ? 'undo_confirmed' : 'confirmed')] })
      .where(eq(t.incidents.id, id))
      .run()
    const what = describe(ctx, row)
    record(ctx.db, actor(ctx).id, undo ? 'Confirmed removal undo' : 'Confirmed did-not-dance removal', what, { before: { status: row.status }, after: { incidentId: id, changes } })
    alert(ctx, Role.Scrutineer, undo ? 'Removal undone' : 'Removal confirmed', what)
    announceChange(ctx, event)
  },

  cancelIncident(ctx: Ctx, id: string): void {
    const row = incidentRow(ctx, id)
    if (row.status !== 'pending' && row.status !== 'undo_pending') return fail('There is no request to cancel.', 409)
    const undo = row.status === 'undo_pending'
    ctx.db
      .update(t.incidents)
      .set({ status: undo ? 'applied' : 'cancelled', history: [...row.history, step(ctx, undo ? 'undo_cancelled' : 'cancelled')] })
      .where(eq(t.incidents.id, id))
      .run()
    record(ctx.db, actor(ctx).id, undo ? 'Cancelled removal undo request' : 'Cancelled removal request', describe(ctx, row), { before: { status: row.status }, after: { incidentId: id } })
  },

  requestRemovalUndo(ctx: Ctx, id: string, note: string): void {
    const row = incidentRow(ctx, id)
    if (row.status !== 'applied') return fail('Only a confirmed removal can be undone.', 409)
    const text = checkNote(note)
    ctx.db.update(t.incidents).set({ status: 'undo_pending', history: [...row.history, step(ctx, 'undo_requested', text)] }).where(eq(t.incidents.id, id)).run()
    const what = describe(ctx, row)
    record(ctx.db, actor(ctx).id, 'Requested removal undo', what, { before: { status: row.status }, after: { incidentId: id, note: text } })
    alert(ctx, Role.Chairperson, 'Undo waiting for you', what)
  },
}
