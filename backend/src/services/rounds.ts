import {
  ProgramKind,
  Role,
  RoundStatus,
  SubmissionStatus,
  checkRoundPlan,
  programNumbers,
  type RoundHeats,
  type RoundPlanInput,
  type RoundType,
  type AdjudicatorState,
  type AdjudicatorSubmission,
  type HeatAssignment,
  type MarkSubmission,
  type RoundSignature,
  type MarkingTask,
  type RoundRow,
} from '@bis/shared'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import { record } from '../core/audit.ts'
import * as t from '../db/schema.ts'
import { newId, now } from '../ids.ts'
import { QUIET_MS } from '../realtime/hub.ts'
import { syncEventSlots } from './program.ts'
import {
  activeEntryRows,
  excusedFrom,
  backNumbers,
  competitionIdOf,
  fieldOf,
  getEventRow,
  getRoundRow,
  heatsOfRound,
  openRedance,
  owedRedance,
  redanceMembers,
  freezeRound,
  roundAdjudicatorIds,
  countedAdjudicatorIds,
  floorRounds,
  planFor,
  removedByEvent,
  removedFrom,
  roundAdvanced,
  roundsOfEvent,
  saveHeats,
  splitIntoHeats,
  toEvent,
  toRound,
  currentHeatGroups,
  unpaidEntries,
  MAX_SIGNATURE,
  PNG_PREFIX,
  byLetter,
} from './shared.ts'


const competitionRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, id)).get(), 'Competition')

// Nobody dances without a back number: heats and the floor are read by number
function requireBackNumbers(ctx: Ctx, competitionId: string, ids: string[]) {
  const numbers = backNumbers(ctx, competitionId, ids)
  const missing = ids.filter((id) => numbers.get(id) == null)
  if (missing.length === 0) return
  const names = ctx.db.select().from(t.competitors).where(inArray(t.competitors.id, missing)).all().map((c) => c.names.join(' & '))
  fail(`${missing.length === 1 ? 'A competitor has' : `${missing.length} competitors have`} no back number: ${names.join(', ')}. Give them one first.`, 409)
}

// The first heat a final is danced in: finals are one group
export const groupsFor = (ctx: Ctx, round: { type: string; eventId: string }, ids: string[]) =>
  round.type === 'final' ? [ids] : splitIntoHeats(ctx, competitionIdOf(ctx, round.eventId), ids)

// ---- Planning and the floor ----

export const rounds = {
  // Creates the rounds each event with entries needs, for events that have none yet
  planRounds(ctx: Ctx, competitionId: string): number {
    competitionRow(ctx, competitionId)
    const events = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).all()
    let planned = 0
    for (const event of events) {
      if (roundsOfEvent(ctx, event.id).length > 0) continue
      const entered = activeEntryRows(ctx, event.id).length
      if (entered === 0) continue
      planFor(ctx, competitionId, entered).forEach((plan, i) => {
        ctx.db
          .insert(t.rounds)
          .values({ id: newId(), eventId: event.id, type: plan.type, position: i + 1, recallNumber: plan.recall, status: 'pending' })
          .run()
      })
      planned++
    }
    if (planned > 0) record(ctx.db, actor(ctx).id, 'Planned rounds', `${planned} events`)
    return planned
  },

  // The secretariat or the scrutineer chooses an event's rounds and how many each recalls, until its first round starts
  setEventRounds(ctx: Ctx, eventId: string, plan: RoundPlanInput[]): void {
    const event = getEventRow(ctx, eventId)
    const checked = checkRoundPlan(plan)
    if ('error' in checked) return fail(checked.error, checked.status)
    const existing = roundsOfEvent(ctx, eventId)
    // Rounds already started keep their place and recall; the ones after them can still change
    const done = existing.filter((r) => r.status !== RoundStatus.Pending)
    done.forEach((r, i) => {
      const p = checked.values[i]
      if (!p || p.type !== r.type || p.recall !== r.recallNumber) fail(`${r.type.replace(/_/g, ' ')} has started, so it cannot change.`, 409)
    })
    const types = checked.values.map((p) => p.type)
    // Who the last decided round sent on, so a changed next round still has its field
    const lastDone = done[done.length - 1]
    const next = lastDone ? existing.find((r) => r.position === lastDone.position + 1) : undefined
    const carried = next ? heatsOfRound(ctx, next.id).flatMap((h) => h.competitorIds) : []
    ctx.db.transaction((tx) => {
      const gone = existing.filter((r) => !types.includes(r.type)).map((r) => r.id)
      if (gone.length > 0) tx.delete(t.rounds).where(inArray(t.rounds.id, gone)).run()
      checked.values.forEach((p, i) => {
        const kept = existing.find((r) => r.type === p.type)
        if (kept) tx.update(t.rounds).set({ position: i + 1, recallNumber: p.recall }).where(eq(t.rounds.id, kept.id)).run()
        else tx.insert(t.rounds).values({ id: newId(), eventId, type: p.type, position: i + 1, recallNumber: p.recall, status: RoundStatus.Pending }).run()
      })
    })
    if (lastDone && carried.length > 0) {
      const after = roundsOfEvent(ctx, eventId).find((r) => r.position === lastDone.position + 1)
      if (after && heatsOfRound(ctx, after.id).length === 0) saveHeats(ctx, after.id, groupsFor(ctx, after, carried))
    }
    syncEventSlots(ctx, event, types)
    record(ctx.db, actor(ctx).id, 'Set rounds', `Event ${event.number}`, {
      before: existing.map((r) => ({ type: r.type, recall: r.recallNumber })),
      after: checked.values,
    })
  },

  getCompetitionRounds(ctx: Ctx, competitionId: string): RoundRow[] {
    const events = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).orderBy(asc(t.events.number)).all()
    // The sequence number the program shows: rounds danced together share one
    const slots = ctx.db.select().from(t.programSlots).where(eq(t.programSlots.competitionId, competitionId)).orderBy(asc(t.programSlots.sequence)).all()
    const numbers = programNumbers(slots.map((s, i) => s.together && s.kind === ProgramKind.Round && slots[i - 1]?.kind === ProgramKind.Round))
    const lines = new Map(
      slots.flatMap((s, i) => (s.eventId && s.roundType ? [[`${s.eventId}:${s.roundType}`, numbers[i]!] as const] : [])),
    )
    const removed = removedByEvent(ctx, events.map((e) => e.id))
    const rows = events.flatMap((event) => {
      const excused = excusedFrom(ctx, event.id)
      const entryCount = activeEntryRows(ctx, event.id).filter((e) => !removed.get(event.id)?.has(e.competitorId) && !excused.has(e.competitorId)).length
      return roundsOfEvent(ctx, event.id).map<RoundRow>((round) => ({
        roundId: round.id,
        eventId: event.id,
        eventNumber: event.number,
        dances: event.dances,
        ageGroup: event.ageGroup,
        class: event.class,
        discipline: event.discipline,
        type: round.type,
        recallNumber: round.recallNumber,
        status: round.status,
        onFloor: round.onFloorAt !== null,
        heatCount: round.type === 'final' ? 0 : heatsOfRound(ctx, round.id).length,
        entryCount,
        sequence: lines.get(`${event.id}:${round.type}`) ?? null,
        approvalRequested: round.approvalRequestedAt !== null,
      }))
    })
    // Program order, the same as the secretariat sees; rounds without a line follow by event number
    return rows.sort((a, b) => (a.sequence ?? Infinity) - (b.sequence ?? Infinity) || a.eventNumber - b.eventNumber)
  },

  // Every round's heats as back numbers, for the public live board
  getRoundHeats(ctx: Ctx, competitionId: string): RoundHeats[] {
    const events = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).all()
    const removed = removedByEvent(ctx, events.map((e) => e.id))
    return events.flatMap((event) =>
      roundsOfEvent(ctx, event.id).map((round) => {
        const kept = currentHeatGroups(ctx, round)
        const groups = kept.length > 0 ? kept : groupsFor(ctx, round, fieldOf(ctx, round))
        const numbers = backNumbers(ctx, competitionId, groups.flat())
        const heats = groups.map((ids) => ids.filter((id) => !removed.get(event.id)?.has(id)).flatMap((id) => numbers.get(id) ?? []).sort((a, b) => a - b))
        return { eventId: event.id, roundType: round.type as RoundType, heats }
      }),
    )
  },

  getHeatAssignments(ctx: Ctx, roundId: string): HeatAssignment[] {
    const round = getRoundRow(ctx, roundId)
    const kept = currentHeatGroups(ctx, round)
    const groups = kept.length > 0 ? kept : groupsFor(ctx, round, fieldOf(ctx, round))
    const removed = removedFrom(ctx, round.eventId)
    return groups.flatMap((ids, i) => ids.map((competitorId) => ({ competitorId, heat: i + 1, ...(removed.has(competitorId) ? { didNotDance: true } : {}) })))
  },

  saveHeats(ctx: Ctx, roundId: string, assignments: HeatAssignment[]): void {
    const round = getRoundRow(ctx, roundId)
    if (roundAdvanced(round.status)) return fail('Heats cannot change after the round is approved.', 409)
    if (openRedance(ctx, roundId)) return fail('A redance is waiting for its marks, so the heats cannot change.', 409)
    const field = new Set(fieldOf(ctx, round))
    if (field.size === 0) return fail('This round has no competitors yet. Approve the previous round first.', 409)
    requireBackNumbers(ctx, competitionIdOf(ctx, round.eventId), [...field])
    const list = Array.isArray(assignments) ? assignments : []
    if (list.length !== field.size || list.some((a) => !field.has(a.competitorId)) || new Set(list.map((a) => a.competitorId)).size !== field.size) {
      return fail('Every competitor in the round needs a heat.', 409)
    }
    const numbers = [...new Set(list.map((a) => a.heat))].sort((a, b) => a - b)
    if (numbers.some((n) => !Number.isInteger(n) || n < 1)) return fail('Heat numbers start at 1.')
    // Heats are renumbered from 1 so there are no gaps
    const before = currentHeatGroups(ctx, round).length
    saveHeats(ctx, roundId, numbers.map((n) => list.filter((a) => a.heat === n).map((a) => a.competitorId)))
    record(ctx.db, actor(ctx).id, 'Set heats', roundId, { before: { heats: before }, after: { heats: numbers.length } })
    // Phones and the compere read heats live, so tell them a started round changed
    if (round.status === RoundStatus.Marking || round.status === RoundStatus.Review || round.onFloorAt !== null) {
      ctx.defer(() => {
        ctx.hub.floor(roundId)
        ctx.hub.submissions(roundId, submissionSnapshot(ctx, roundId))
      })
    }
  },

  getCurrentRoundId(ctx: Ctx, competitionId?: string): string {
    actor(ctx)
    return floorRounds(ctx, competitionId)[0]?.round.id ?? ''
  },

  // Puts a round on the floor: adjudicators' phones now show it
  startRound(ctx: Ctx, roundId: string): void {
    const round = getRoundRow(ctx, roundId)
    const event = getEventRow(ctx, round.eventId)
    if (round.status !== 'pending') return fail(`This round is already ${round.status}.`, 409)
    if (roundAdjudicatorIds(ctx, round).length === 0) return fail('Choose the adjudicators for this event first.', 409)
    const previous = roundsOfEvent(ctx, event.id).find((r) => r.position === round.position - 1)
    if (previous && !roundAdvanced(previous.status)) return fail('Approve the previous round first.', 409)

    // Rounds can run side by side, but an adjudicator marks one at a time
    const panel = roundAdjudicatorIds(ctx, round)
    for (const other of floorRounds(ctx)) {
      if (other.round.id === roundId || other.round.status !== 'marking') continue
      const submitted = new Set(ctx.db.select().from(t.submissions).where(eq(t.submissions.roundId, other.round.id)).all().map((s) => s.adjudicatorId))
      const busy = roundAdjudicatorIds(ctx, other.round).filter((id) => panel.includes(id) && !submitted.has(id))
      if (busy.length === 0) continue
      const letters = ctx.db.select().from(t.adjudicators).where(inArray(t.adjudicators.id, busy)).orderBy(...byLetter(t.adjudicators.letter)).all().map((a) => a.letter)
      const where = `E${getEventRow(ctx, other.round.eventId).number} ${other.round.type.replace(/_/g, ' ')}`
      return fail(
        `${letters.length === 1 ? `Adjudicator ${letters[0]} is` : `Adjudicators ${letters.join(', ')} are`} still marking ${where}. Wait until they finish, or take that round off the floor.`,
        409,
      )
    }

    const field = fieldOf(ctx, round)
    if (field.length === 0) return fail('Nobody is entered in this round.', 409)
    requireBackNumbers(ctx, event.competitionId, field)
    const unpaid = unpaidEntries(ctx, event.id)
    if (unpaid > 0) {
      return fail(`${unpaid} ${unpaid === 1 ? 'entry in this event has' : 'entries in this event have'} not been paid. Record the payment or scratch the entry first.`, 409)
    }
    if (round.recallNumber !== null && field.length <= round.recallNumber) {
      return fail(`Only ${field.length} are in this round, so recalling ${round.recallNumber} would recall everyone.`, 409)
    }
    const kept = currentHeatGroups(ctx, round)
    saveHeats(ctx, roundId, kept.length > 0 ? kept : groupsFor(ctx, round, field))

    ctx.db.update(t.rounds).set({ status: 'marking', onFloorAt: now() }).where(eq(t.rounds.id, roundId)).run()
    freezeRound(ctx, round)
    record(ctx.db, actor(ctx).id, 'Started round', `Event ${event.number}, ${round.type}`, { before: { status: round.status }, after: { status: 'marking' } })
    ctx.defer(() => {
      ctx.hub.floor(roundId)
      ctx.hub.submissions(roundId, submissionSnapshot(ctx, roundId))
      ctx.hub.alert([Role.Compere, Role.Barker], { title: 'Round on the floor', detail: `E${event.number} · ${round.type.replace(/_/g, ' ')}`, link: '/compere' })
    })
  },

  // Takes a round off the floor without finishing it, e.g. started by mistake
  clearFloor(ctx: Ctx, roundId?: string): void {
    const onFloor = floorRounds(ctx).filter((r) => !roundId || r.round.id === roundId)
    for (const { round } of onFloor) {
      const hasMarks = ctx.db.select().from(t.submissions).where(eq(t.submissions.roundId, round.id)).get()
      if (round.status === 'marking' && hasMarks) return fail('Adjudicators have already submitted this round, so it cannot be taken off the floor.', 409)
      ctx.db.update(t.rounds).set({ onFloorAt: null, ...(round.status === 'marking' ? { status: 'pending' as const } : {}) }).where(eq(t.rounds.id, round.id)).run()
      if (round.status === 'marking') freezeRound(ctx, round, true)
      record(ctx.db, actor(ctx).id, 'Cleared the floor', `Event ${getEventRow(ctx, round.eventId).number}, ${round.type}`, { before: { onFloorAt: round.onFloorAt } })
    }
    ctx.defer(() => ctx.hub.floor(null))
  },

  // ---- Live board ----

  getSubmissions: (ctx: Ctx, roundId: string): AdjudicatorSubmission[] => submissionSnapshot(ctx, roundId),

  // What there is to mark in a round that has started: used to type in an adjudicator's paper sheet
  getMarkingTask(ctx: Ctx, roundId: string): MarkingTask {
    const round = getRoundRow(ctx, roundId)
    if (round.status === 'pending') return fail('This round has not started.', 409)
    return markingTask(ctx, round)
  },

  // ---- Adjudicator ----

  getAdjudicatorState(ctx: Ctx): AdjudicatorState {
    const user = actor(ctx)
    // Only a round that has started and is not decided counts, so a finished round or an old competition never shows
    const competitionIds = ctx.db.select().from(t.adjudicatorPins).where(eq(t.adjudicatorPins.adjudicatorId, user.id)).all().map((p) => p.competitionId)
    const open = floorRounds(ctx)
      .filter((f) => competitionIds.includes(f.competitionId))
      .flatMap((f) => {
        const round = f.round
        if (round.status !== 'marking' && round.status !== 'review') return []
        if (!roundAdjudicatorIds(ctx, round).includes(user.id)) return []
        const submitted = ctx.db
          .select()
          .from(t.submissions)
          .where(and(eq(t.submissions.roundId, round.id), eq(t.submissions.adjudicatorId, user.id)))
          .get()
        return [{ round, submitted: Boolean(submitted), owed: owedRedance(ctx, round.id, user.id), startedAt: round.onFloorAt ?? '' }]
      })
    // The most recently started round first; one still waiting for this adjudicator's marks comes before one they have sent
    open.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    const current = open.find((o) => o.round.status === 'marking' && !o.submitted) ?? open[0]
    if (!current) return { status: 'waiting' }
    ctx.hub.seen(user.id)
    const task = markingTask(ctx, current.round)
    if (current.submitted) return { status: 'submitted', task }
    const owed = current.owed
    if (!owed) return { status: 'marking', task }
    const members = redanceMembers(ctx, owed)
    return { status: 'marking', task, redance: { seq: owed.seq, heat: owed.heat, competitorIds: members, counts: owed.required[user.id] ?? {} } }
  },

  submitAdjudicatorMarks(ctx: Ctx, roundId: string, submissions: MarkSubmission[], signature?: string | null): void {
    storeMarks(ctx, actor(ctx).id, roundId, submissions, null, signature ?? null)
  },

  // The scrutineer types in an adjudicator's marks from a paper sheet
  enterAdjudicatorMarks(ctx: Ctx, adjudicatorId: string, roundId: string, submissions: MarkSubmission[]): void {
    storeMarks(ctx, adjudicatorId, roundId, submissions, actor(ctx).id, null)
  },

  // The signatures drawn on a round, for the printed scores sheet
  getSignatures(ctx: Ctx, roundId: string): RoundSignature[] {
    return ctx.db
      .select()
      .from(t.submissions)
      .where(eq(t.submissions.roundId, roundId))
      .all()
      .flatMap((s) => (s.signature ? [{ adjudicatorId: s.adjudicatorId, signature: s.signature }] : []))
  },
}

function markingTask(ctx: Ctx, round: typeof t.rounds.$inferSelect): MarkingTask {
  const event = getEventRow(ctx, round.eventId)
  const heats = heatsOfRound(ctx, round.id)
  const ids = fieldOf(ctx, round)
  const numbers = backNumbers(ctx, event.competitionId, ids)
  const heatOf = new Map(heats.flatMap((h) => h.competitorIds.map((id) => [id, h.number] as const)))
  return {
    round: toRound(round),
    event: toEvent(event),
    recallNumber: round.recallNumber,
    dances: event.dances,
    competitors: ids
      .map((id) => ({ id, backNumber: numbers.get(id) ?? null, heat: round.type === 'final' ? null : (heatOf.get(id) ?? 1) }))
      .sort((a, b) => (a.backNumber ?? Infinity) - (b.backNumber ?? Infinity)),
  }
}

// Each adjudicator on the panel: submitted, marking (phone heard from recently), or waiting
export function submissionSnapshot(ctx: Ctx, roundId: string): AdjudicatorSubmission[] {
  const round = getRoundRow(ctx, roundId)
  const panel = roundAdjudicatorIds(ctx, round)
  const counted = new Set(countedAdjudicatorIds(ctx, round))
  const done = new Map(
    ctx.db.select().from(t.submissions).where(eq(t.submissions.roundId, roundId)).all().map((s) => [s.adjudicatorId, s.submittedAt]),
  )
  const live = round.status === 'marking'
  const clock = Date.now()
  return panel.map((adjudicatorId): AdjudicatorSubmission => {
    const flag = counted.has(adjudicatorId) ? {} : { counted: false as const }
    const submittedAt = done.get(adjudicatorId) ?? null
    if (submittedAt) return { roundId, adjudicatorId, status: SubmissionStatus.Submitted, submittedAt, ...flag }
    const seen = live ? ctx.hub.lastSeen(adjudicatorId) : null
    if (seen === null) return { roundId, adjudicatorId, status: SubmissionStatus.Waiting, submittedAt: null, ...flag }
    const quiet = clock - seen > QUIET_MS
    return {
      roundId,
      adjudicatorId,
      status: SubmissionStatus.Marking,
      submittedAt: null,
      quietSince: quiet ? new Date(seen).toISOString() : null,
      holdingMarks: ctx.hub.holding(adjudicatorId) === roundId,
      ...flag,
    }
  })
}

function sameMarks(a: Array<[string, string, number]>, b: Array<[string, string, number]>) {
  const key = (m: [string, string, number]) => m.join('|')
  return a.length === b.length && new Set(a.map(key)).size === a.length && b.every((m) => a.some((x) => key(x) === key(m)))
}

// Validates and stores one adjudicator's marks for a round, all together. Sending the same marks again
// (after a dropped connection) is accepted and changes nothing; different marks are refused.
function storeMarks(
  ctx: Ctx,
  adjudicatorId: string,
  roundId: string,
  submissions: MarkSubmission[],
  enteredBy: string | null,
  signature: string | null,
) {
  if (signature !== null && (typeof signature !== 'string' || !signature.startsWith(PNG_PREFIX) || signature.length > MAX_SIGNATURE)) {
    return fail('The signature could not be read. Sign again.')
  }
  const round = getRoundRow(ctx, roundId)
  const event = getEventRow(ctx, round.eventId)
  if (!roundAdjudicatorIds(ctx, round).includes(adjudicatorId)) return fail('This adjudicator is not marking this round.', 403)
  if (round.status !== 'marking' && round.status !== 'review') return fail('This round is not open for marking.', 409)
  // A phone's old copy of the whole sheet must not undo a redance: that heat is marked first
  if (owedRedance(ctx, roundId, adjudicatorId)) return fail('A redance is waiting. Mark that heat first.', 409)

  const list = Array.isArray(submissions) ? submissions : []
  const field = new Set(fieldOf(ctx, round))
  const dances = new Set(list.map((s) => s.dance))
  if (list.length !== event.dances.length || dances.size !== list.length || event.dances.some((d) => !dances.has(d))) {
    return fail('Mark every dance before submitting.')
  }
  for (const s of list) {
    const ids = Array.isArray(s.competitorIds) ? s.competitorIds : []
    if (new Set(ids).size !== ids.length || ids.some((id) => !field.has(id))) {
      return fail('Each competitor can be marked once, and only those in this round.')
    }
    if (round.recallNumber === null && ids.length !== field.size) return fail('Place every finalist.')
    if (round.recallNumber !== null && ids.length !== round.recallNumber) {
      return fail(`Mark exactly ${round.recallNumber} competitors in each dance.`)
    }
  }

  const incoming = list.flatMap((s) => s.competitorIds.map((id, i): [string, string, number] => [s.dance, id, round.recallNumber === null ? i + 1 : 0]))
  const existing = ctx.db
    .select()
    .from(t.submissions)
    .where(and(eq(t.submissions.roundId, roundId), eq(t.submissions.adjudicatorId, adjudicatorId)))
    .get()
  if (existing) {
    const stored = ctx.db
      .select()
      .from(t.marks)
      .where(and(eq(t.marks.roundId, roundId), eq(t.marks.adjudicatorId, adjudicatorId)))
      .all()
      .map((m): [string, string, number] => [m.dance, m.competitorId, m.placing ?? 0])
    if (sameMarks(stored, incoming)) return
    return fail('You have already submitted this round.', 409)
  }

  const at = now()
  for (const [dance, competitorId, placing] of incoming) {
    ctx.db
      .insert(t.marks)
      .values({
        id: newId(),
        roundId,
        adjudicatorId,
        competitorId,
        dance: dance as (typeof event.dances)[number],
        kind: round.recallNumber === null ? 'placing' : 'x',
        placing: round.recallNumber === null ? placing : null,
        submittedAt: at,
      })
      .run()
  }
  ctx.db.insert(t.submissions).values({ roundId, adjudicatorId, submittedAt: at, enteredBy, signature }).run()
  // Any tie decision was made on fewer marks
  ctx.db.delete(t.tieDecisions).where(eq(t.tieDecisions.roundId, roundId)).run()
  // So were any recall changes and the request to the chairperson
  ctx.db.delete(t.recallOverrides).where(eq(t.recallOverrides.roundId, roundId)).run()
  ctx.db.update(t.rounds).set({ approvalRequestedAt: null, approvalRequestedBy: null }).where(eq(t.rounds.id, roundId)).run()

  const panel = roundAdjudicatorIds(ctx, round)
  const submitted = ctx.db.select().from(t.submissions).where(eq(t.submissions.roundId, roundId)).all().length
  if (submitted >= panel.length && round.status === 'marking') {
    ctx.db.update(t.rounds).set({ status: 'review' }).where(and(eq(t.rounds.id, roundId), inArray(t.rounds.status, ['marking']))).run()
  }
  record(ctx.db, enteredBy ?? adjudicatorId, enteredBy ? 'Entered marks from paper' : 'Submitted marks', roundId, {
    after: { adjudicatorId, marks: incoming.length },
  })
  // The scrutineer's and the chairperson's screens: who just submitted, and when the whole panel has
  const who = ctx.db.select({ letter: t.adjudicators.letter }).from(t.adjudicators).where(eq(t.adjudicators.id, adjudicatorId)).get()
  const done = submitted >= panel.length
  ctx.defer(() => {
    ctx.hub.submissions(roundId, submissionSnapshot(ctx, roundId))
    ctx.hub.floor(roundId)
    ctx.hub.alert([Role.Scrutineer, Role.Chairperson], {
      title: done ? 'Round ready to review' : `Adjudicator ${who?.letter ?? ''} submitted`.replace('  ', ' '),
      detail: done ? `E${event.number} · every adjudicator has submitted` : `E${event.number} · ${submitted} of ${panel.length} adjudicators`,
      link: '/scrutineer/live',
    })
  })
}
