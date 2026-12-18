import {
  buildEventReport,
  explainDance,
  xCheck,
  placeEliminated,
  placeFinal,
  recalledIds,
  tallyCallback,
  type RoundOutcome,
} from '@bis/scoring'
import {
  RoundStatus,
  RoundType,
  type Announcement,
  type Event,
  type EventReport,
  type FinalTie,
  type Mark,
  type RecallRow,
  type RecallTable,
  type ResultsRelease,
  type Round,
  type SkatingRow,
  type SkatingTable,
  type TieDecision,
  compareLetters,
  Role,
} from '@bis/shared'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import { record } from '../core/audit.ts'
import * as t from '../db/schema.ts'
import { newId, now } from '../ids.ts'
import { keepOfficials, scrutineerOf } from './officials.ts'
import { recomputeEventPoints } from './ranking.ts'
import { groupsFor, submissionSnapshot } from './rounds.ts'
import {
  backNumbers,
  currentCompetition,
  currentHeatGroups,
  fieldOf,
  getEventRow,
  getRoundRow,
  heldEventIds,
  isStaff,
  heatsOfRound,
  panelAdjudicatorIds,
  roundIdentities,
  competitionIdOf,
  registrationsOf,
  teamLogosIn,
  teamNamesIn,
  removedByEvent,
  excusedFrom,
  fullFieldOf,
  removedFrom,
  roundAdjudicatorIds,
  countedAdjudicatorIds,
  roundAdvanced,
  roundsOfEvent,
  saveHeats,
  toEvent,
  toMark,
  toRound,
} from './shared.ts'

const marksOf = (ctx: Ctx, roundId: string): Mark[] =>
  ctx.db.select().from(t.marks).where(eq(t.marks.roundId, roundId)).all().map(toMark)

// The marks that count: those of adjudicators who count in this round, which is all but the ones marking for experience
const countedMarksOf = (ctx: Ctx, round: { id: string; eventId: string; type: string }): Mark[] => {
  const counted = new Set(countedAdjudicatorIds(ctx, round))
  return marksOf(ctx, round.id).filter((m) => counted.has(m.adjudicatorId))
}

const peopleOf = (ctx: Ctx, ids: string[]) =>
  new Map(
    (ids.length === 0 ? [] : ctx.db.select().from(t.competitors).where(inArray(t.competitors.id, ids)).all())
      .map((c) => [c.id, c]),
  )

const dancesIn = (list: Mark[]) => [...new Set(list.map((m) => m.dance))]

// The confirmer's name travels with the decision: only admins can read the staff list
function staffName(ctx: Ctx, id: string | null): string | null {
  if (!id) return null
  return ctx.db.select({ name: t.staffUsers.name }).from(t.staffUsers).where(eq(t.staffUsers.id, id)).get()?.name ?? null
}

// Marks an approved round published, records it and tells the screens
// Tells the roles whose turn it is next, so the next step does not wait for someone to look
function tell(ctx: Ctx, roundRow: { eventId: string; type: string }, roles: Role[], title: string, detail: string, link: string) {
  const event = getEventRow(ctx, roundRow.eventId)
  ctx.defer(() => ctx.hub.alert(roles, { title, detail: `E${event.number} · ${roundRow.type.replace(/_/g, ' ')}${detail ? ` · ${detail}` : ''}`, link }))
}

function publishApproved(ctx: Ctx, round: typeof t.rounds.$inferSelect) {
  const event = getEventRow(ctx, round.eventId)
  ctx.db.update(t.rounds).set({ status: 'published', publishedAt: now() }).where(eq(t.rounds.id, round.id)).run()
  record(ctx.db, actor(ctx).id, 'Published round', `Event ${event.number}, ${round.type}`, { before: { status: 'approved' }, after: { status: 'published' } })
  tell(ctx, round, [Role.Secretariat, Role.Compere, Role.Scrutineer], 'Results published', 'now public on the website', '/scrutineer/results')
  // A published final counts towards the standings, whatever was stored when it was approved
  if (round.recallNumber === null) recomputeEventPoints(ctx, event.id)
  ctx.defer(() => {
    ctx.hub.published({ competitionId: event.competitionId, eventId: event.id, roundId: round.id })
    if (round.recallNumber === null) ctx.hub.rankings()
  })
}

// Couples the chairperson took out of a recall or put into it
function overridesOf(ctx: Ctx, roundId: string) {
  return new Map(ctx.db.select().from(t.recallOverrides).where(eq(t.recallOverrides.roundId, roundId)).all().map((o) => [o.competitorId, o]))
}

// Who goes through: what the marks and the tie decision say, then the chairperson's changes
function recalledWithOverrides(ctx: Ctx, round: typeof t.rounds.$inferSelect, result: ReturnType<typeof callbackFor>['result'], choice: TieDecision['choice'] | undefined): string[] {
  const base = recalledIds(result, result.tie ? choice : undefined)
  const changes = overridesOf(ctx, round.id)
  const added = [...changes.values()].filter((o) => o.action === 'add' && !base.includes(o.competitorId)).map((o) => o.competitorId)
  return [...base.filter((id) => changes.get(id)?.action !== 'remove'), ...added]
}

function tieDecisionOf(ctx: Ctx, roundId: string): TieDecision | null {
  const row = ctx.db.select().from(t.tieDecisions).where(eq(t.tieDecisions.roundId, roundId)).get()
  return row ? { choice: row.choice, proposedBy: row.proposedBy, confirmedBy: row.confirmedBy } : null
}

// The engine only needs the adjudicators who have submitted, so a round in progress gives a provisional tally
// An adjudicator whose sheet is only part there (a heat is being danced again and they have not marked it yet) is left out
// until it is whole, so the table stays provisional instead of failing
export function callbackFor(ctx: Ctx, round: typeof t.rounds.$inferSelect, recall: number) {
  const roundMarks = marksOf(ctx, round.id).filter((m) => m.kind === 'x')
  const field = fieldOf(ctx, round)
  // Marks are counted against the whole field, so a sheet marked before a number was excused stays whole; the excused are dropped from the result
  const full = fullFieldOf(ctx, round)
  const dances = dancesIn(roundMarks)
  const whole = (id: string) => dances.every((dance) => roundMarks.filter((m) => m.adjudicatorId === id && m.dance === dance).length === recall)
  const counted = countedAdjudicatorIds(ctx, round).filter((id) => roundMarks.some((m) => m.adjudicatorId === id) && whole(id))
  const tallied = tallyCallback({
    competitorIds: full,
    adjudicatorIds: counted,
    dances,
    recallNumber: recall,
    marks: roundMarks.filter((m) => counted.includes(m.adjudicatorId)).map((m) => ({ adjudicatorId: m.adjudicatorId, competitorId: m.competitorId, dance: m.dance })),
  })
  return { result: withoutExcused(tallied, new Set(full.filter((id) => !field.includes(id))), recall), field, counted }
}

// The recall worked out again over the couples still dancing: everyone level with the last recalled couple goes through
function withoutExcused(result: ReturnType<typeof tallyCallback>, excused: Set<string>, recall: number): ReturnType<typeof tallyCallback> {
  if (excused.size === 0) return result
  const kept = result.rows.filter((r) => !excused.has(r.competitorId))
  const cutoff = kept[Math.min(recall, kept.length) - 1]?.xCount ?? 0
  return { ...result, rows: kept.map((r) => ({ ...r, outcome: r.xCount >= cutoff ? 'recalled' : 'out', rank: 1 + kept.filter((k) => k.xCount > r.xCount).length })) }
}

function recallTable(ctx: Ctx, roundId: string): RecallTable {
  const round = getRoundRow(ctx, roundId)
  if (round.recallNumber === null) return fail('A final is placed, not recalled.', 409)
  const recall = round.recallNumber
  const { result, field, counted } = callbackFor(ctx, round, recall)
  const panel = countedAdjudicatorIds(ctx, round)
  const submitted = new Set(counted)
  const numbers = backNumbers(ctx, competitionIdOf(ctx, round.eventId), field)
  const people = peopleOf(ctx, field)
  const stored = result.tie ? tieDecisionOf(ctx, roundId) : null
  const decision = stored && { ...stored, confirmedByName: staffName(ctx, stored.confirmedBy) }

  // A round that is already decided has its recall in the next round's heats, whatever the counts say
  const next = roundsOfEvent(ctx, round.eventId).find((r) => r.position === round.position + 1)
  const through = roundAdvanced(round.status) && next ? new Set(heatsOfRound(ctx, next.id).flatMap((h) => h.competitorIds)) : null
  const settled = through !== null && through.size > 0

  const changes = overridesOf(ctx, roundId)
  let delta = 0
  const rows: RecallRow[] = [...result.rows]
    .sort((a, b) => b.xCount - a.xCount || (numbers.get(a.competitorId) ?? 0) - (numbers.get(b.competitorId) ?? 0))
    .map((r, i) => {
      let outcome = r.outcome
      if (settled) outcome = through.has(r.competitorId) ? 'recalled' : 'out'
      else if (r.outcome === 'tied' && decision) outcome = decision.choice === 'more' ? 'recalled' : 'out'
      const change = changes.get(r.competitorId)
      if (change && !settled) {
        if (change.action === 'add' && outcome !== 'recalled') delta++
        if (change.action === 'remove' && outcome === 'recalled') delta--
        outcome = change.action === 'add' ? 'recalled' : 'out'
      }
      return {
        ...(change && { override: { action: change.action, reason: change.reason, byName: staffName(ctx, change.decidedBy) } }),
        competitorId: r.competitorId,
        backNumber: numbers.get(r.competitorId) ?? null,
        names: people.get(r.competitorId)?.names ?? [],
        xCount: r.xCount,
        // Position in the list, so the cutoff line sits under the last recalled row
        rank: i + 1,
        outcome,
      }
    })

  // Staff keep the whole table, with the couple labelled; everyone else gets it without them
  const removed = removedFrom(ctx, round.eventId)
  const staff = isStaff(ctx)
  const shown = staff
    ? rows.map((r) => (removed.has(r.competitorId) ? { ...r, didNotDance: true } : r))
    : rows.filter((r) => !removed.has(r.competitorId)).map((r, i) => ({ ...r, rank: i + 1 }))
  const hiddenRecalled = staff ? 0 : rows.filter((r) => removed.has(r.competitorId) && r.outcome === 'recalled').length

  const tie = result.tie
  return {
    roundId,
    recallNumber: recall,
    adjudicatorCount: panel.length,
    submittedCount: panel.filter((id) => submitted.has(id)).length,
    rows: shown,
    recalled: settled
      ? through.size - hiddenRecalled
      : !tie
        ? rows.filter((r) => r.outcome === 'recalled').length
        : (decision ? (decision.choice === 'more' ? tie.moreCount : tie.fewerCount) : recall) + delta,
    tie: tie && !settled ? { xCount: tie.xCount, count: tie.competitorIds.length, decision } : null,
  }
}

// Only couples cut before the final can be removed, so a final's table is never affected
function withoutRemoved(ctx: Ctx, eventId: string, rows: SkatingRow[]): SkatingRow[] {
  const removed = removedFrom(ctx, eventId)
  if (removed.size === 0) return rows
  if (isStaff(ctx)) return rows.map((r) => (removed.has(r.competitorId) ? { ...r, didNotDance: true } : r))
  const gone = rows.filter((r) => removed.has(r.competitorId))
  return rows.filter((r) => !removed.has(r.competitorId)).map((r) => ({ ...r, place: r.place - gone.filter((g) => g.place < r.place).length }))
}

function skatingTable(ctx: Ctx, roundId: string): SkatingTable {
  const round = getRoundRow(ctx, roundId)
  const fullPanel = roundAdjudicatorIds(ctx, round)
  const panel = countedAdjudicatorIds(ctx, round)
  const everyMark = marksOf(ctx, roundId)
  const roundMarks = countedMarksOf(ctx, round)
  const isPlacing = roundMarks.some((m) => m.kind === 'placing') || round.recallNumber === null
  const who = roundIdentities(ctx, round)
  const adjudicatorList = panel.map((id) => ({ id, letter: who.get(id)?.letter ?? '?' }))
  const markedBy = new Set(roundMarks.map((m) => m.adjudicatorId))
  const submittedBy = new Set(everyMark.map((m) => m.adjudicatorId))
  const complete = fullPanel.length > 0 && fullPanel.every((id) => submittedBy.has(id))
  const ids = [...new Set(roundMarks.map((m) => m.competitorId)), ...fieldOf(ctx, round)]
  const numbers = backNumbers(ctx, competitionIdOf(ctx, round.eventId), ids)
  const people = peopleOf(ctx, ids)

  const cellsOf = (competitorId: string, list: Mark[]) => {
    const marks: Record<string, number | null> = {}
    for (const { id } of adjudicatorList) {
      const own = list.filter((m) => m.adjudicatorId === id && m.competitorId === competitorId)
      marks[id] = markedBy.has(id) ? own.reduce((sum, m) => sum + (m.kind === 'placing' ? m.placing : 1), 0) : null
    }
    return marks
  }
  const roundDances = dancesIn(roundMarks)
  const base = (competitorId: string) => {
    const marks = cellsOf(competitorId, roundMarks)
    return {
      competitorId,
      backNumber: numbers.get(competitorId) ?? null,
      names: people.get(competitorId)?.names ?? [],
      marks,
      total: Object.values(marks).reduce<number>((sum, v) => sum + (v ?? 0), 0),
      // With several dances, each dance gets its own table of marks
      byDance:
        roundDances.length > 1
          ? roundDances.map((dance) => ({ dance, place: null as number | null, majority: [] as number[], placedColumn: null as number | null, marks: cellsOf(competitorId, roundMarks.filter((m) => m.dance === dance)) }))
          : [],
    }
  }
  const byBackNumber = (a: SkatingRow, b: SkatingRow) => (a.backNumber ?? 0) - (b.backNumber ?? 0)

  if (!isPlacing) {
    const { result } = callbackFor(ctx, round, round.recallNumber ?? 0)
    const rows = result.rows.map<SkatingRow>((r) => ({
      ...base(r.competitorId),
      majority: [],
      placedColumn: null,
      check: xCheck(r.outcome),
      place: r.rank,
      shared: false,
      dancePlaces: [],
      decidedBy: null,
    }))
    rows.sort((a, b) => b.total - a.total || byBackNumber(a, b))
    return { roundId, kind: 'x', complete, adjudicators: adjudicatorList, places: 0, rows: withoutRemoved(ctx, round.eventId, rows) }
  }

  const placings = roundMarks.filter((m) => m.kind === 'placing')
  const finalists = [...new Set(placings.map((m) => m.competitorId))]
  // Before any marks, still show the 1, 1-2 ... columns for the field
  if (finalists.length === 0) return { roundId, kind: 'placing', complete, adjudicators: adjudicatorList, places: fieldOf(ctx, round).length, rows: [] }

  const dances = dancesIn(placings)
  const final = placeFinal({
    competitorIds: finalists,
    adjudicatorIds: panel.filter((id) => markedBy.has(id)),
    dances: dances.map((dance) => ({
      dance,
      marks: placings
        .filter((m) => m.dance === dance)
        .map((m) => ({ adjudicatorId: m.adjudicatorId, competitorId: m.competitorId, placing: m.kind === 'placing' ? m.placing : 0 })),
    })),
  })
  const single = dances.length === 1
  const checks = single && final.dances[0] ? explainDance(final.dances[0].result) : null

  const rows = final.rows.map<SkatingRow>((r) => ({
    ...base(r.competitorId),
    // The column counts are the Skating System working; a multi-dance final shows dance places instead
    majority: single ? (final.dances[0]?.result.columns[r.competitorId] ?? []).map((c) => c.count) : [],
    placedColumn: single ? (checks?.[r.competitorId]?.column ?? null) : null,
    check: single ? (checks?.[r.competitorId]?.note ?? '') : '',
    place: r.announcedPlace,
    shared: r.shared,
    dancePlaces: single ? [] : final.dances.map((d) => ({ dance: d.dance, place: r.dancePlaces[d.dance] ?? 0 })),
    byDance: base(r.competitorId).byDance.map((b) => {
      const own = final.dances.find((d) => d.dance === b.dance)
      const check = own ? explainDance(own.result)[r.competitorId] : undefined
      return { ...b, place: r.dancePlaces[b.dance] ?? null, majority: (own?.result.columns[r.competitorId] ?? []).map((c) => c.count), placedColumn: check?.column ?? null }
    }),
    decidedBy: r.decidedBy,
  }))
  rows.sort((a, b) => a.place - b.place || byBackNumber(a, b))
  return { roundId, kind: 'placing', complete, adjudicators: adjudicatorList, places: single ? finalists.length : 0, rows }
}

export const scrutiny = {
  getRecallTable: (ctx: Ctx, roundId: string) => assertCanView(ctx, roundId, () => recallTable(ctx, roundId)),

  getSkatingTable: (ctx: Ctx, roundId: string) => assertCanView(ctx, roundId, () => skatingTable(ctx, roundId)),

  getEventReport: (ctx: Ctx, eventId: string) => eventReport(ctx, eventId),

  proposeTieDecision(ctx: Ctx, roundId: string, choice: TieDecision['choice']): void {
    const round = getRoundRow(ctx, roundId)
    if (round.recallNumber === null) return fail('A final has no recall to decide.', 409)
    if (round.status !== 'marking' && round.status !== 'review') return fail('This round is already decided.', 409)
    if (choice !== 'more' && choice !== 'fewer') return fail('Choose to recall more or fewer.')
    const tie = callbackFor(ctx, round, round.recallNumber).result.tie
    if (!tie) return fail('There is no tie to decide.', 409)
    if (choice === 'fewer' && tie.fewerCount === 0) return fail('Recalling only those above the tie would recall nobody.', 409)
    const user = actor(ctx)
    const previous = tieDecisionOf(ctx, roundId)
    ctx.db.delete(t.tieDecisions).where(eq(t.tieDecisions.roundId, roundId)).run()
    ctx.db.insert(t.tieDecisions).values({ roundId, choice, proposedBy: user.id, proposedAt: now() }).run()
    record(ctx.db, user.id, 'Proposed tie decision', roundId, { before: previous, after: { choice } })
    tell(ctx, round, [Role.Chairperson], 'Tie decision to confirm', 'the scrutineer proposed how to settle the tie', '/scrutineer/recall')
  },

  confirmTieDecision(ctx: Ctx, roundId: string): void {
    const round = getRoundRow(ctx, roundId)
    if (round.status !== 'marking' && round.status !== 'review') return fail('This round is already decided.', 409)
    const decision = found(ctx.db.select().from(t.tieDecisions).where(eq(t.tieDecisions.roundId, roundId)).get(), 'Tie decision')
    const user = actor(ctx)
    ctx.db.update(t.tieDecisions).set({ confirmedBy: user.id, confirmedAt: now() }).where(eq(t.tieDecisions.roundId, roundId)).run()
    record(ctx.db, user.id, 'Confirmed tie decision', roundId, { after: { choice: decision.choice } })
    tell(ctx, round, [Role.Scrutineer], 'Tie decision confirmed', 'the round can go to the chairperson', '/scrutineer/recall')
  },

// Ties in a final that the Skating System leaves shared, and what has been decided about them
  getFinalTie(ctx: Ctx, roundId: string): FinalTie {
    const round = getRoundRow(ctx, roundId)
    if (round.recallNumber !== null) return { roundId, groups: [], decision: null }
    const groups = tiedGroups(finalOf(ctx, round))
    const ids = groups.flatMap((g) => g.ids)
    const numbers = backNumbers(ctx, competitionIdOf(ctx, round.eventId), ids)
    const people = peopleOf(ctx, ids)
    const row = finalDecisionOf(ctx, roundId)
    return {
      roundId,
      groups: groups.map((g) => ({
        place: g.place,
        competitors: g.ids.map((id) => ({ competitorId: id, backNumber: numbers.get(id) ?? null, names: people.get(id)?.names ?? [] })),
      })),
      decision: row
        ? { mode: row.mode, order: row.order, proposedBy: row.proposedBy, confirmedBy: row.confirmedBy, confirmedByName: staffName(ctx, row.confirmedBy) }
        : null,
    }
  },

  // Keep the shared place, or settle it with a tie-break whose order (best first) was typed in
  proposeFinalTie(ctx: Ctx, roundId: string, mode: 'keep' | 'order', order: string[] = []): void {
    const round = getRoundRow(ctx, roundId)
    if (round.recallNumber !== null) return fail('Only a final can have a tie to decide here.', 409)
    if (round.status !== 'marking' && round.status !== 'review') return fail('This round is already decided.', 409)
    if (mode !== 'keep' && mode !== 'order') return fail('Choose to keep the shared place or to settle it with a tie-break.')
    const tied = tiedGroups(finalOf(ctx, round)).flatMap((g) => g.ids)
    if (tied.length === 0) return fail('There is no tie to decide.', 409)
    const list = Array.isArray(order) ? order.map(String) : []
    if (mode === 'order' && !sameSet(list, tied)) return fail('Put every tied competitor in the order the tie-break gave, each once.')
    const user = actor(ctx)
    const previous = finalDecisionOf(ctx, roundId)
    ctx.db.delete(t.finalTieDecisions).where(eq(t.finalTieDecisions.roundId, roundId)).run()
    ctx.db.insert(t.finalTieDecisions).values({ roundId, mode, order: mode === 'order' ? list : [], proposedBy: user.id, proposedAt: now() }).run()
    record(ctx.db, user.id, 'Proposed final tie decision', roundId, { before: previous, after: { mode, order: mode === 'order' ? list : [] } })
    tell(ctx, round, [Role.Chairperson], 'Tie decision to confirm', 'the scrutineer proposed how to settle the tie', '/scrutineer/results')
  },

  confirmFinalTie(ctx: Ctx, roundId: string): void {
    const round = getRoundRow(ctx, roundId)
    if (round.status !== 'marking' && round.status !== 'review') return fail('This round is already decided.', 409)
    const decision = found(finalDecisionOf(ctx, roundId), 'Tie decision')
    const user = actor(ctx)
    ctx.db.update(t.finalTieDecisions).set({ confirmedBy: user.id, confirmedAt: now() }).where(eq(t.finalTieDecisions.roundId, roundId)).run()
    record(ctx.db, user.id, 'Confirmed final tie decision', roundId, { after: { mode: decision.mode, order: decision.order } })
    tell(ctx, round, [Role.Scrutineer], 'Tie decision confirmed', 'the final can go to the chairperson', '/scrutineer/results')
  },

  // The scrutineer hands the round to the chairperson; only the chairperson can approve it
  requestRoundApproval(ctx: Ctx, roundId: string): void {
    const user = actor(ctx)
    const round = getRoundRow(ctx, roundId)
    const event = getEventRow(ctx, round.eventId)
    if (round.status !== 'review') return fail('Every adjudicator must submit before the round can go to the chairperson.', 409)
    assertEarlierRoundsApproved(ctx, round)
    if (round.recallNumber !== null) {
      const { result } = callbackFor(ctx, round, round.recallNumber)
      if (result.tie && !tieDecisionOf(ctx, roundId)?.confirmedBy) return fail('Resolve the tie and get the chairperson to confirm it first.', 409)
    } else {
      assertFinalTieSettled(ctx, round)
    }
    ctx.db.update(t.rounds).set({ approvalRequestedAt: now(), approvalRequestedBy: user.id }).where(eq(t.rounds.id, roundId)).run()
    record(ctx.db, user.id, 'Sent round to the chairperson', `Event ${event.number}, ${round.type}`)
    tell(ctx, round, [Role.Chairperson], 'Round waiting for approval', 'sent by the scrutineer', round.recallNumber === null ? '/scrutineer/results' : '/scrutineer/recall')
    ctx.defer(() => ctx.hub.floor(null))
  },

  // The chairperson takes a couple out of the recall, or puts one in, before approving. The marks are not changed.
  setRecallOverride(ctx: Ctx, roundId: string, competitorId: string, action: 'add' | 'remove' | 'clear', reason = ''): void {
    const user = actor(ctx)
    const round = getRoundRow(ctx, roundId)
    const event = getEventRow(ctx, round.eventId)
    if (round.recallNumber === null) return fail('A final has no recall to change.', 409)
    if (round.status !== 'review') return fail('Every adjudicator must submit before the recall can be changed.', 409)
    if (action !== 'add' && action !== 'remove' && action !== 'clear') return fail('Choose to add, remove or clear.')
    if (!fieldOf(ctx, round).includes(competitorId)) return fail('That couple is not in this round.', 404)
    const had = overridesOf(ctx, roundId).get(competitorId)
    if (action === 'clear') {
      if (!had) return
      ctx.db.delete(t.recallOverrides).where(and(eq(t.recallOverrides.roundId, roundId), eq(t.recallOverrides.competitorId, competitorId))).run()
      record(ctx.db, user.id, 'Cleared a recall change', `Event ${event.number}, ${round.type}`, { before: { action: had.action, reason: had.reason } })
      return
    }
    const why = String(reason ?? '').replace(/\s+/g, ' ').trim()
    if (why.length < 3 || why.length > 200) return fail('Give the reason in a few words.')
    const { result } = callbackFor(ctx, round, round.recallNumber)
    const choice = tieDecisionOf(ctx, roundId)?.choice
    if (result.tie && !choice) return fail('Resolve the tie first.', 409)
    const base = recalledIds(result, result.tie ? choice : undefined)
    if (action === 'remove' && !base.includes(competitorId)) return fail('That couple is not recalled.', 409)
    if (action === 'add' && base.includes(competitorId)) return fail('That couple is already recalled.', 409)
    ctx.db.delete(t.recallOverrides).where(and(eq(t.recallOverrides.roundId, roundId), eq(t.recallOverrides.competitorId, competitorId))).run()
    ctx.db.insert(t.recallOverrides).values({ roundId, competitorId, action, reason: why, decidedBy: user.id, decidedAt: now() }).run()
    record(ctx.db, user.id, action === 'add' ? 'Added a couple to the recall' : 'Removed a couple from the recall', `Event ${event.number}, ${round.type}`, { before: had ? { action: had.action } : null, after: { competitorId, action, reason: why } })
  },

  approveRound(ctx: Ctx, roundId: string): void {
    const user = actor(ctx)
    const round = getRoundRow(ctx, roundId)
    const event = getEventRow(ctx, round.eventId)
    if (round.status !== 'review') return fail('Every adjudicator must submit before approving.', 409)
    assertEarlierRoundsApproved(ctx, round)

    if (round.recallNumber !== null) {
      const { result } = callbackFor(ctx, round, round.recallNumber)
      const decision = tieDecisionOf(ctx, roundId)
      if (result.tie && !decision?.confirmedBy) return fail('Resolve the tie and get the chairperson to confirm it first.', 409)
      const recalled = recalledWithOverrides(ctx, round, result, decision?.choice)
      if (recalled.length < round.recallNumber) return fail(`At least ${round.recallNumber} couples must go through. Add ${round.recallNumber - recalled.length} more first.`, 409)
      const next = found(roundsOfEvent(ctx, round.eventId).find((r) => r.position === round.position + 1), 'Next round')
      saveHeats(ctx, next.id, groupsFor(ctx, next, recalled))
    } else {
      assertFinalTieSettled(ctx, round)
      writeResults(ctx, round, event, user.id)
    }

    ctx.db.update(t.rounds).set({ status: 'approved', onFloorAt: null }).where(eq(t.rounds.id, roundId)).run()
    record(ctx.db, user.id, 'Approved round', `Event ${event.number}, ${round.type}`, { before: { status: round.status }, after: { status: 'approved' } })
    keepOfficials(ctx.db, roundId, user.id)
    if (round.recallNumber === null) tell(ctx, round, [Role.Admin, Role.Scrutineer], 'Final approved, ready to publish', 'the admin publishes it on Results', '/admin/results')
    else tell(ctx, round, [Role.Scrutineer, Role.Compere], 'Round approved', 'the couples who go through are set, the next round can start', '/scrutineer/live')
    ctx.defer(() => {
      ctx.hub.floor(null)
      ctx.hub.submissions(roundId, submissionSnapshot(ctx, roundId))
      if (round.recallNumber === null) ctx.hub.rankings()
      ctx.afterApproval?.()
    })
  },

  publishRound(ctx: Ctx, roundId: string): void {
    const round = getRoundRow(ctx, roundId)
    if (round.status !== 'approved') return fail('Approve the round before publishing it.', 409)
    publishApproved(ctx, round)
  },

  // Publishes every approved final of a competition, and the approved earlier rounds too when asked: those make every adjudicator's marks public
  publishRounds(ctx: Ctx, competitionId: string, includeEarlier?: boolean): { published: number } {
    found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    const approved = ctx.db
      .select({ round: t.rounds })
      .from(t.rounds)
      .innerJoin(t.events, eq(t.events.id, t.rounds.eventId))
      .where(and(eq(t.events.competitionId, competitionId), eq(t.rounds.status, 'approved')))
      .all()
      .map((r) => r.round)
      .filter((r) => includeEarlier === true || r.recallNumber === null)
    ctx.db.transaction(() => approved.forEach((round) => publishApproved(ctx, round)))
    return { published: approved.length }
  },

  getAnnouncements: (ctx: Ctx) => announcements(ctx),

  getResultsRelease(ctx: Ctx, competitionId: string): ResultsRelease {
    const competition = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    const finals = ctx.db
      .select({ status: t.rounds.status })
      .from(t.rounds)
      .innerJoin(t.events, eq(t.events.id, t.rounds.eventId))
      .where(and(eq(t.events.competitionId, competitionId), eq(t.rounds.type, 'final')))
      .all()
    return {
      hold: competition.holdResults,
      revealedAt: competition.resultsRevealedAt,
      waiting: finals.filter((f) => f.status === RoundStatus.Published).length,
      total: finals.length,
    }
  },

  revealResults(ctx: Ctx, competitionId: string): void {
    const user = actor(ctx)
    const competition = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get(), 'Competition')
    if (!competition.holdResults) return fail('This competition does not hold its results.', 409)
    if (competition.resultsRevealedAt) return fail('The results are already revealed.', 409)
    const at = now()
    ctx.db.update(t.competitions).set({ resultsRevealedAt: at }).where(eq(t.competitions.id, competitionId)).run()
    record(ctx.db, user.id, 'Revealed results', competition.name, { before: { revealedAt: null }, after: { revealedAt: at } })
    const finals = ctx.db
      .select({ id: t.rounds.id, eventId: t.rounds.eventId })
      .from(t.rounds)
      .innerJoin(t.events, eq(t.events.id, t.rounds.eventId))
      .where(and(eq(t.events.competitionId, competitionId), eq(t.rounds.type, 'final'), eq(t.rounds.status, 'published')))
      .all()
    ctx.defer(() => {
      for (const f of finals) ctx.hub.published({ competitionId, eventId: f.eventId, roundId: f.id })
      ctx.hub.rankings()
    })
  },
}

// The public sheet of an event. Adjudicators' marks show only for published rounds; the listing and ranking, which
// cover every round, only once the final is published
function eventReport(ctx: Ctx, eventId: string): EventReport {
  const event = getEventRow(ctx, eventId)
  const all = roundsOfEvent(ctx, eventId)
  const rounds = all.filter((r) => r.status === RoundStatus.Published)
  if (rounds.length === 0) return fail('These results are not published yet.', 403)
  if (!isStaff(ctx) && heldEventIds(ctx).has(eventId)) return fail('These results are held until the awarding.', 403)
  const finalOut = rounds.some((r) => r.recallNumber === null)
  // Before the final is out, stop one round after the last published one, which says who was recalled from it
  const counted = finalOut ? all : all.slice(0, all.indexOf(rounds.at(-1)!) + 2)

  const identities = new Map(counted.map((round) => [round.id, roundIdentities(ctx, round)]))
  const removed = removedFrom(ctx, eventId)
  const roundInputs = counted.map((round) => {
    const decided = roundAdvanced(round.status)
    const isFinal = decided && round.recallNumber === null
    const marks = decided ? countedMarksOf(ctx, round) : []
    const markedBy = new Set(marks.map((m) => m.adjudicatorId))
    return {
      type: round.type,
      isFinal,
      adjudicators: countedAdjudicatorIds(ctx, round)
        .filter((id) => markedBy.has(id))
        .map((id) => ({ id, letter: identities.get(round.id)?.get(id)?.letter ?? '?' }))
        .sort((a, b) => compareLetters(a.letter, b.letter)),
      field: (isFinal ? [...new Set(marks.map((m) => m.competitorId))] : fieldOf(ctx, round)).filter((id) => !removed.has(id)),
      marks: marks.filter((m) => !removed.has(m.competitorId)).map((m) => ({ adjudicatorId: m.adjudicatorId, competitorId: m.competitorId, dance: m.dance, kind: m.kind, placing: m.kind === 'placing' ? m.placing : null })),
    }
  })

  const ids = [...new Set(roundInputs.flatMap((r) => r.field))]
  const numbers = backNumbers(ctx, event.competitionId, ids)
  const teamOf = teamNamesIn(ctx, event.competitionId)
  const people = new Map(
    [...peopleOf(ctx, ids).values()].map((c) => [c.id, { competitorId: c.id, backNumber: numbers.get(c.id) ?? null, names: c.names, team: teamOf(c) }]),
  )
  const results = ctx.db.select().from(t.results).where(eq(t.results.eventId, eventId)).all()
  const competition = found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, event.competitionId)).get(), 'Competition')

  // Kept at approval, the final's first; the accounts are only read for a round with nothing kept
  const kept = [...rounds].reverse().flatMap((r) => (r.officials ? [r.officials.scrutineer] : []))
  const scrutineer = kept.length > 0 ? (kept.find((s) => s)?.name ?? '') : (scrutineerOf(ctx.db, rounds)?.name ?? '')

  const built = buildEventReport({
    rounds: roundInputs,
    people,
    results: results.map((r) => ({ competitorId: r.competitorId, place: r.place, placeFrom: r.placeFrom, placeTo: r.placeTo })),
  })
  const shown = new Set(rounds.map((r) => r.type))

  return {
    competition: { name: competition.name, date: competition.date, venue: competition.venue, organizer: competition.organizer, executor: competition.executor || competition.organizer },
    scrutineer: competition.scrutineer || scrutineer,
    chiefOfAdjudicator: competition.chiefOfAdjudicator,
    compere: competition.compere,
    discJockey: competition.discJockey,
    // Everyone who marked any round of the event
    adjudicators: eventAdjudicators(ctx, eventId, rounds, identities),
    listing: finalOut ? built.listing : [],
    ranking: finalOut ? built.ranking : [],
    rounds: built.rounds.filter((r) => shown.has(r.roundType)),
  }
}

// Staff see a round's tables at any stage. Everyone else, signed in or not, only once it is published.
function assertCanView<T>(ctx: Ctx, roundId: string, build: () => T): T {
  if (isStaff(ctx)) return build()
  const round = getRoundRow(ctx, roundId)
  if (round.status !== RoundStatus.Published) return fail('These results are not published yet.', 403)
  if (heldEventIds(ctx).has(round.eventId)) return fail('These results are held until the awarding.', 403)
  return build()
}

function finalDecisionOf(ctx: Ctx, roundId: string) {
  return ctx.db.select().from(t.finalTieDecisions).where(eq(t.finalTieDecisions.roundId, roundId)).get() ?? null
}

// The final's places by the Skating System, before any tie decision
function finalOf(ctx: Ctx, round: typeof t.rounds.$inferSelect) {
  const panel = countedAdjudicatorIds(ctx, round)
  const placings = countedMarksOf(ctx, round).filter((m) => m.kind === 'placing')
  return placeFinal({
    competitorIds: [...new Set(placings.map((m) => m.competitorId))],
    adjudicatorIds: panel,
    dances: dancesIn(placings).map((dance) => ({
      dance,
      marks: placings
        .filter((m) => m.dance === dance)
        .map((m) => ({ adjudicatorId: m.adjudicatorId, competitorId: m.competitorId, placing: m.kind === 'placing' ? m.placing : 0 })),
    })),
  })
}

// Competitors who share a place after Rules 9 to 11, by the place they share
function tiedGroups(final: ReturnType<typeof finalOf>): Array<{ place: number; ids: string[] }> {
  const groups = new Map<number, string[]>()
  for (const r of final.rows) if (r.shared) groups.set(r.announcedPlace, [...(groups.get(r.announcedPlace) ?? []), r.competitorId])
  return [...groups].map(([place, ids]) => ({ place, ids })).sort((a, b) => a.place - b.place)
}

// A tie-break order spreads each shared place over the places it covers, best first
function placesWithDecision(final: ReturnType<typeof finalOf>, decision: { mode: 'keep' | 'order'; order: string[] } | null) {
  const sharing = (place: number) => final.rows.filter((r) => r.announcedPlace === place).length
  const settled = new Map<string, number>()
  if (decision?.mode === 'order') {
    for (const group of tiedGroups(final)) {
      const ordered = decision.order.filter((id) => group.ids.includes(id))
      ordered.forEach((id, i) => settled.set(id, group.place + i))
    }
  }
  return final.rows.map((r) => {
    const own = settled.get(r.competitorId)
    return own !== undefined
      ? { competitorId: r.competitorId, place: own, placeFrom: own, placeTo: own }
      : { competitorId: r.competitorId, place: r.announcedPlace, placeFrom: r.announcedPlace, placeTo: r.announcedPlace + sharing(r.announcedPlace) - 1 }
  })
}

const sameSet = (a: string[], b: string[]) => new Set(a).size === a.length && a.length === b.length && a.every((id) => b.includes(id))

// Stops an approval while a tie in the final has no confirmed decision, or the decision no longer fits the marks
// Every earlier round of the event is approved first, from round 1 up to the final
function assertEarlierRoundsApproved(ctx: Ctx, round: typeof t.rounds.$inferSelect) {
  const open = roundsOfEvent(ctx, round.eventId).find((r) => r.position < round.position && r.status !== 'approved' && r.status !== 'published')
  if (open) fail('Approve the earlier rounds first, starting from round 1.', 409)
}

function assertFinalTieSettled(ctx: Ctx, round: typeof t.rounds.$inferSelect) {
  const groups = tiedGroups(finalOf(ctx, round))
  if (groups.length === 0) return
  const decision = finalDecisionOf(ctx, round.id)
  if (!decision?.confirmedBy) return fail('The final has a tie. Decide it, and get the chairperson to confirm, before approving.', 409)
  if (decision.mode === 'order' && !sameSet(decision.order, groups.flatMap((g) => g.ids))) {
    return fail('The marks changed since the tie was decided. Decide it again.', 409)
  }
}

// The final places and the places of everyone cut before it. A couple in excluded is placed as if never in the event;
// no mark is changed, so who was recalled stays as it was
export function computePlaces(ctx: Ctx, round: typeof t.rounds.$inferSelect, excluded: Set<string> = new Set()) {
  const final = finalOf(ctx, round)
  // Excused numbers are placed as if they were never in the event, the same as a couple who did not dance
  excluded = new Set([...excluded, ...excusedFrom(ctx, round.eventId)])

  const sequence = roundsOfEvent(ctx, round.eventId)
  const kept = (ids: string[]) => ids.filter((id) => !excluded.has(id))
  const outcomes: RoundOutcome[] = sequence
    .filter((r) => r.recallNumber !== null)
    .map((r) => {
      const next = sequence.find((n) => n.position === r.position + 1)
      const xCounts: Record<string, number> = {}
      for (const m of countedMarksOf(ctx, r)) xCounts[m.competitorId] = (xCounts[m.competitorId] ?? 0) + 1
      return {
        roundType: r.type,
        competitorIds: kept(fieldOf(ctx, r)),
        recalledIds: next ? kept(fieldOf(ctx, next)) : [],
        xCounts,
      }
    })
  return [
    ...placesWithDecision(final, finalDecisionOf(ctx, round.id)).map((r) => ({ ...r, stage: 'final' as const })),
    ...placeEliminated(outcomes).map((e) => ({ competitorId: e.competitorId, place: e.announcedPlace, placeFrom: e.from, placeTo: e.to, stage: e.roundType })),
  ]
}

// Works out the places and stores them
export function writeResults(ctx: Ctx, round: typeof t.rounds.$inferSelect, event: typeof t.events.$inferSelect, approvedBy: string) {
  const places = computePlaces(ctx, round)
  const at = now()
  ctx.db.delete(t.results).where(eq(t.results.eventId, event.id)).run()
  for (const r of places) {
    ctx.db.insert(t.results).values({ id: newId(), eventId: event.id, ...r, approvedBy, approvedAt: at }).run()
  }
  recomputeEventPoints(ctx, event.id)
}

// ---- Compere ----

function announcements(ctx: Ctx): Announcement[] {
  const competition = currentCompetition(ctx)
  if (!competition) return []
  const events = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competition.id)).orderBy(asc(t.events.number)).all()
  const eventById = new Map(events.map((e) => [e.id, e]))
  const allRounds = events.flatMap((e) => roundsOfEvent(ctx, e.id))
  const call: Announcement[] = []
  // The day: calls, then who goes through and who is in each final. The awarding is last and holds only the results
  const order = (eventNumber: number, position: number) => `${String(eventNumber).padStart(4, '0')}#${String(position).padStart(2, '0')}`
  const day: Array<{ at: string; items: Announcement[] }> = []
  const awards: Array<{ at: string; items: Announcement[] }> = []

  const base = (event: Event, round: Round) => ({
    roundId: round.id,
    eventNumber: event.number,
    dances: event.dances,
    ageGroup: event.ageGroup,
    class: event.class,
    discipline: event.discipline,
    roundType: round.type,
    heat: null,
    select: round.recallNumber,
    numbers: [] as number[],
    entries: [] as Announcement['entries'],
    result: null,
  })
  const teamOf = teamNamesIn(ctx, competition.id)
  const logoOf = teamLogosIn(ctx, competition.id)
  const numberOf = registrationsOf(ctx, competition.id)
  const entriesOf = (type: RoundType, ids: string[]): Announcement['entries'] => {
    if (type !== RoundType.SemiFinal && type !== RoundType.Final) return []
    const people = peopleOf(ctx, ids)
    return ids
      .map((id) => people.get(id))
      .flatMap((c) => {
        const backNumber = c && numberOf.get(c.id)?.backNumber
        return c && typeof backNumber === 'number' ? [{ backNumber, names: c.names, teamName: teamOf(c) }] : []
      })
      .sort((a, b) => a.backNumber - b.backNumber)
  }
  const numbersOf = (ids: string[]) =>
    [...backNumbers(ctx, competition.id, ids).values()].filter((n): n is number => typeof n === 'number').sort((a, b) => a - b)

  // The compere leads the show: every round with a known field is called in program order, every heat in turn,
  // whether or not the scrutineer has started it
  const lines = new Map(
    ctx.db.select().from(t.programSlots).where(eq(t.programSlots.competitionId, competition.id)).all()
      .filter((s) => s.eventId && s.roundType)
      .map((s) => [`${s.eventId}:${s.roundType}`, s.sequence] as const),
  )
  const inShowOrder = [...allRounds].sort(
    (a, b) =>
      (lines.get(`${a.eventId}:${a.type}`) ?? Infinity) - (lines.get(`${b.eventId}:${b.type}`) ?? Infinity) ||
      (eventById.get(a.eventId)?.number ?? 0) - (eventById.get(b.eventId)?.number ?? 0) ||
      a.position - b.position,
  )
  const removed = removedByEvent(ctx, events.map((e) => e.id))
  for (const round of inShowOrder) {
    const row = eventById.get(round.eventId)
    if (!row) continue
    const kept = currentHeatGroups(ctx, round)
    const gone = removed.get(round.eventId)
    const groups = (kept.length > 0 ? kept : groupsFor(ctx, round, fieldOf(ctx, round))).map((ids) => ids.filter((id) => !gone?.has(id)))
    const saved = heatsOfRound(ctx, round.id).length > 0
    groups.forEach((ids, i) => {
      if (ids.length === 0) return
      const heat = i + 1
      call.push({ ...base(toEvent(row), toRound(round)), id: `call:${round.id}:${heat}`, kind: 'call', heat, numbers: numbersOf(ids), entries: entriesOf(round.type, ids) })
      // A heat danced again is called again
      if (!saved) return
      for (const again of ctx.db.select().from(t.redances).where(and(eq(t.redances.roundId, round.id), eq(t.redances.heat, heat))).orderBy(asc(t.redances.seq)).all()) {
        const danced = again.competitorIds ? again.competitorIds.filter((id) => !gone?.has(id)) : ids
        if (danced.length === 0) continue
        call.push({ ...base(toEvent(row), toRound(round)), id: `call:${round.id}:${heat}:redance${again.seq}`, kind: 'call', heat, redance: true, numbers: numbersOf(danced), entries: entriesOf(round.type, danced) })
      }
    })
  }

  const holding = competition.holdResults
  const held = holding && !competition.resultsRevealedAt
  // Who goes through is called as soon as a round is approved; a final waits until it is published
  const announced = allRounds.filter((r) => (r.recallNumber === null ? r.status === 'published' : roundAdvanced(toRound(r).status)))
  for (const round of announced) {
    const row = eventById.get(round.eventId)
    if (!row) continue
    if (round.recallNumber === null && held) continue
    const event = toEvent(row)
    const roundOut = toRound(round)
    if (round.recallNumber !== null) {
      const next = roundsOfEvent(ctx, round.eventId).find((r) => r.position === round.position + 1)
      const through = next ? heatsOfRound(ctx, next.id).flatMap((h) => h.competitorIds).filter((id) => !removed.get(round.eventId)?.has(id)) : []
      day.push({ at: order(event.number, round.position), items: [{ ...base(event, roundOut), id: `recall:${round.id}`, kind: 'recall', numbers: numbersOf(through), entries: entriesOf(next?.type ?? round.type, through) }] })
      continue
    }
    const placed = ctx.db
      .select()
      .from(t.results)
      .where(and(eq(t.results.eventId, round.eventId), eq(t.results.stage, 'final')))
      .all()
      .sort((a, b) => b.place - a.place)
    const people = peopleOf(ctx, placed.map((p) => p.competitorId))
    const items: Announcement[] = [
      { ...base(event, roundOut), id: `finalists:${round.id}`, kind: 'finalists', numbers: numbersOf(placed.map((p) => p.competitorId)), entries: entriesOf(round.type, placed.map((p) => p.competitorId)) },
      ...(placed.length > 0 ? [{ ...base(event, roundOut), id: `results:${round.id}`, kind: 'results' as const }] : []),
      ...placed.map<Announcement>((r) => {
        const dancer = people.get(r.competitorId)
        return {
          ...base(event, roundOut),
          id: `result:${r.id}`,
          kind: 'result',
          // Read out from last place up, one at a time
          result: { place: r.place, backNumber: numberOf.get(r.competitorId)?.backNumber ?? null, names: dancer?.names ?? [], teamName: dancer ? teamOf(dancer) : '', ...(r.place <= 3 ? { teamLogo: dancer ? logoOf(dancer) : null } : {}) },
        }
      }),
    ]
    day.push({ at: order(event.number, round.position), items: items.slice(0, 1) })
    awards.push({ at: order(event.number, round.position), items: items.slice(1) })
  }

  const inOrder = (list: typeof day) => [...list].sort((a, b) => a.at.localeCompare(b.at)).flatMap((d) => d.items)
  return [...call, ...inOrder(day), ...inOrder(awards)]
}

// Everyone who marked any round of the event, as they were in that round. One person shows once; a letter kept by two people shows for both.
function eventAdjudicators(ctx: Ctx, eventId: string, published: { id: string; eventId: string; type: string }[], identities: Map<string, Map<string, { letter: string; name: string }>>) {
  const found = new Map<string, { letter: string; name: string }>()
  if (published.length === 0) {
    const live = new Map(ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.counted, true)).all().map((a) => [a.id, { letter: a.letter, name: a.name }]))
    for (const id of panelAdjudicatorIds(ctx, eventId)) if (live.has(id)) found.set(id, live.get(id)!)
  }
  for (const round of published) {
    const who = identities.get(round.id) ?? roundIdentities(ctx, round)
    for (const id of countedAdjudicatorIds(ctx, round)) if (who.has(id) && !found.has(id)) found.set(id, who.get(id)!)
  }
  return [...found.values()].sort((a, b) => compareLetters(a.letter, b.letter) || a.name.localeCompare(b.name))
}
