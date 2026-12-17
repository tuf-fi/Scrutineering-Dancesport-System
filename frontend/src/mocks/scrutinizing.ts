import { buildEventReport, explainDance, placeFinal, tallyCallback, xCheck } from '@bis/scoring'
import {
  Role,
  RoundStatus,
  type EventReport,
  type HeatAssignment,
  type Mark,
  type Excuse,
  type RecallRow,
  type RecallTable,
  type Round,
  type RoundRow,
  type SkatingRow,
  type SkatingTable,
  type TieDecision,
  compareLetters,
} from '@bis/shared'
import { roundField } from './adjudicating.ts'
import { adjudicators, panels } from './data/adjudicators.ts'
import { competitions } from './data/competitions.ts'
import { competitors } from './data/competitors.ts'
import { entries } from './data/entries.ts'
import { events } from './data/events.ts'
import { heats, liveRoundId, rounds } from './data/progress.ts'
import { results } from './data/results.ts'
import { staffUsers } from './data/staff.ts'
import { teams } from './data/teams.ts'
import { isLiveRound, liveRoundComplete, visibleMarks } from './realtime.ts'

const found = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`${what} not found`)
  return value
}

export const currentRoundId = () => liveRoundId

// The live round turns to review once every adjudicator has submitted
const statusOf = (round: Round): RoundStatus =>
  round.status === RoundStatus.Marking && isLiveRound(round.id) && liveRoundComplete()
    ? RoundStatus.Review
    : round.status

const roundOf = (id: string) => found(rounds.find((r) => r.id === id), 'Round')
const person = (id: string) => competitors.find((c) => c.id === id)

export function roundRows(competitionId: string): RoundRow[] {
  return rounds.flatMap((round): RoundRow[] => {
    const event = events.find((e) => e.id === round.eventId)
    if (!event || event.competitionId !== competitionId) return []
    return [
      {
        roundId: round.id,
        eventId: event.id,
        eventNumber: event.number,
        dances: event.dances,
        ageGroup: event.ageGroup,
        class: event.class,
        discipline: event.discipline,
        type: round.type,
        recallNumber: round.recallNumber,
        status: statusOf(round),
        onFloor: round.id === liveRoundId,
        heatCount: heats.filter((h) => h.roundId === round.id).length,
        entryCount: entries.filter((e) => e.eventId === event.id && !e.scratched).length,
        sequence: null,
        approvalRequested: approvalRequested.has(round.id),
      },
    ]
  })
}

export function heatAssignments(roundId: string): HeatAssignment[] {
  const existing = heats.filter((h) => h.roundId === roundId)
  if (existing.length > 0) {
    return existing.flatMap((h) => h.competitorIds.map((competitorId) => ({ competitorId, heat: h.number })))
  }
  return roundField(roundId).map((c) => ({ competitorId: c.id, heat: c.heat ?? 1 }))
}

export function saveHeatAssignments(roundId: string, assignments: HeatAssignment[]): void {
  const round = roundOf(roundId)
  const status = statusOf(round)
  if (status === RoundStatus.Approved || status === RoundStatus.Published) {
    throw new Error('Heats cannot change after the round is approved.')
  }
  const field = new Set(roundField(roundId).map((c) => c.id))
  if (assignments.length !== field.size || assignments.some((a) => !field.has(a.competitorId))) {
    throw new Error('Every competitor in the round needs a heat.')
  }
  const numbers = [...new Set(assignments.map((a) => a.heat))].sort((a, b) => a - b)
  if (numbers.some((n) => !Number.isInteger(n) || n < 1)) throw new Error('Heat numbers start at 1.')
  for (let i = heats.length - 1; i >= 0; i--) if (heats[i].roundId === roundId) heats.splice(i, 1)
  // Heats are renumbered from 1 so there are no gaps
  numbers.forEach((n, i) =>
    heats.push({
      id: `${roundId}:h${i + 1}`,
      roundId,
      number: i + 1,
      competitorIds: assignments.filter((a) => a.heat === n).map((a) => a.competitorId),
    }),
  )
}

const tieDecisions = new Map<string, TieDecision>()

const panelOf = (round: Round) => panels.find((p) => p.eventId === round.eventId)?.adjudicatorIds ?? []
const dancesIn = (list: Mark[]) => [...new Set(list.map((m) => m.dance))]

// The engine only needs the adjudicators who have submitted, so partial rounds give a provisional tally
function callbackFor(round: Round, roundId: string, recall: number) {
  const roundMarks = visibleMarks(roundId).filter((m) => m.kind === 'x')
  const field = roundField(roundId)
  const result = tallyCallback({
    competitorIds: field.map((c) => c.id),
    adjudicatorIds: panelOf(round).filter((id) => roundMarks.some((m) => m.adjudicatorId === id)),
    dances: dancesIn(roundMarks),
    recallNumber: recall,
    marks: roundMarks.map((m) => ({ adjudicatorId: m.adjudicatorId, competitorId: m.competitorId, dance: m.dance })),
  })
  return { result, field }
}

export function recallTable(roundId: string): RecallTable {
  const round = roundOf(roundId)
  if (round.recallNumber === null) throw new Error('A final is placed, not recalled.')
  const recall = round.recallNumber
  const { result, field } = callbackFor(round, roundId, recall)
  const adjudicatorIds = panelOf(round)
  const submitted = new Set(visibleMarks(roundId).map((m) => m.adjudicatorId))
  const backNumber = new Map(field.map((c) => [c.id, c.backNumber]))
  const decision = result.tie ? (tieDecisions.get(roundId) ?? null) : null

  // A round that is already decided has its recall in the next round's heats, whatever the counts say
  const sequence = rounds.filter((r) => r.eventId === round.eventId)
  const nextRound = sequence[sequence.indexOf(round) + 1]
  const decided = round.status === RoundStatus.Approved || round.status === RoundStatus.Published
  const through = decided && nextRound
    ? new Set(heats.filter((h) => h.roundId === nextRound.id).flatMap((h) => h.competitorIds))
    : null
  const settled = through !== null && through.size > 0

  let delta = 0
  const rows: RecallRow[] = [...result.rows]
    .filter((r) => !isExcused(roundId, r.competitorId))
    .sort((a, b) => b.xCount - a.xCount || (backNumber.get(a.competitorId) ?? 0) - (backNumber.get(b.competitorId) ?? 0))
    .map((r, i) => {
      let outcome = r.outcome
      if (settled) outcome = through.has(r.competitorId) ? 'recalled' : 'out'
      else if (r.outcome === 'tied' && decision) outcome = decision.choice === 'more' ? 'recalled' : 'out'
      const change = recallOverrides.get(roundId)?.get(r.competitorId)
      if (change && !settled) {
        if (change.action === 'add' && outcome !== 'recalled') delta++
        if (change.action === 'remove' && outcome === 'recalled') delta--
        outcome = change.action === 'add' ? 'recalled' : 'out'
      }
      return {
        ...(change && { override: { ...change, byName: 'Chairperson' } }),
        competitorId: r.competitorId,
        backNumber: backNumber.get(r.competitorId) ?? null,
        names: person(r.competitorId)?.names ?? [],
        xCount: r.xCount,
        // Position in the list, so the cutoff line sits under the last recalled row
        rank: i + 1,
        outcome,
      }
    })

  const tie = result.tie
  return {
    roundId,
    recallNumber: recall,
    adjudicatorCount: adjudicatorIds.length,
    submittedCount: adjudicatorIds.filter((id) => submitted.has(id)).length,
    rows,
    recalled: settled
      ? through.size
      : !tie
        ? rows.filter((r) => r.outcome === 'recalled').length
        : (decision ? (decision.choice === 'more' ? tie.moreCount : tie.fewerCount) : recall) + delta,
    tie: tie && !settled ? { xCount: tie.xCount, count: tie.competitorIds.length, decision } : null,
  }
}

// What the chairperson changed in a recall, and the rounds the scrutineer has sent over
const recallOverrides = new Map<string, Map<string, { action: 'add' | 'remove'; reason: string }>>()
const approvalRequested = new Set<string>()
const excusedNumbers = new Map<string, Map<string, { reason: string; at: string }>>()

function actorWithRole(actorId: string, role: string, what: string) {
  const user = staffUsers.find((s) => s.id === actorId)
  if (user?.role !== role) throw new Error(`Only the ${what} can do this.`)
  return user
}

export function proposeTie(actorId: string, roundId: string, choice: TieDecision['choice']): void {
  actorWithRole(actorId, Role.Scrutineer, 'scrutineer')
  if (!recallTable(roundId).tie) throw new Error('There is no tie to decide.')
  tieDecisions.set(roundId, { choice, proposedBy: actorId, confirmedBy: null })
}

export function confirmTie(actorId: string, roundId: string): void {
  const chair = actorWithRole(actorId, Role.Chairperson, 'chairperson')
  const decision = tieDecisions.get(roundId)
  if (!decision) throw new Error('The scrutineer has not proposed a decision yet.')
  decision.confirmedBy = actorId
  decision.confirmedByName = chair.name
}

export function skatingTable(roundId: string): SkatingTable {
  const round = roundOf(roundId)
  const panel = panelOf(round)
  const roundMarks = visibleMarks(roundId)
  const isPlacing = roundMarks.some((m) => m.kind === 'placing') || round.recallNumber === null
  const adjudicatorList = panel.map((id) => ({ id, letter: adjudicators.find((a) => a.id === id)?.letter ?? '?' }))
  const markedBy = new Set(roundMarks.map((m) => m.adjudicatorId))
  const complete = panel.length > 0 && panel.every((id) => markedBy.has(id))

  const cellsFor = (competitorId: string, only?: string) => {
    const cells: Record<string, number | null> = {}
    for (const { id } of adjudicatorList) {
      const own = roundMarks.filter((m) => m.adjudicatorId === id && m.competitorId === competitorId && (!only || m.dance === only))
      cells[id] = markedBy.has(id) ? own.reduce((sum, m) => sum + (m.kind === 'placing' ? m.placing : 1), 0) : null
    }
    return cells
  }
  const base = (competitorId: string) => {
    const marks = cellsFor(competitorId)
    return {
      competitorId,
      backNumber: person(competitorId)?.backNumber ?? null,
      names: person(competitorId)?.names ?? [],
      marks,
      total: Object.values(marks).reduce<number>((sum, v) => sum + (v ?? 0), 0),
      byDance: dancesIn(roundMarks).length > 1 ? dancesIn(roundMarks).map((dance) => ({ dance, place: null as number | null, majority: [] as number[], placedColumn: null as number | null, marks: cellsFor(competitorId, dance) })) : [],
    }
  }
  const byBackNumber = (a: SkatingRow, b: SkatingRow) => (a.backNumber ?? 0) - (b.backNumber ?? 0)

  if (!isPlacing) {
    const { result } = callbackFor(round, roundId, round.recallNumber ?? 0)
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
    return { roundId, kind: 'x', complete, adjudicators: adjudicatorList, places: 0, rows }
  }

  const placings = roundMarks.filter((m) => m.kind === 'placing')
  const finalists = [...new Set(placings.map((m) => m.competitorId))]
  if (finalists.length === 0) return { roundId, kind: 'placing', complete, adjudicators: adjudicatorList, places: entries.filter((e) => e.eventId === round.eventId && !e.scratched).length, rows: [] }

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

export function approveRoundResults(actorId: string, roundId: string): void {
  actorWithRole(actorId, Role.Chairperson, 'chairperson')
  const round = roundOf(roundId)
  if (statusOf(round) !== RoundStatus.Review) throw new Error('Every adjudicator must submit before approving.')
  if (round.recallNumber !== null) {
    const table = recallTable(roundId)
    if (table.tie && !table.tie.decision?.confirmedBy) throw new Error('Resolve the tie and get the chairperson to confirm it first.')
    if (table.recalled < round.recallNumber) throw new Error(`At least ${round.recallNumber} couples must go through. Add ${round.recallNumber - table.recalled} more first.`)
  }
  round.status = RoundStatus.Approved
}

export function excusesOf(eventId: string): Excuse[] {
  return [...(excusedNumbers.get(eventId) ?? [])].map(([competitorId, e]) => ({
    eventId,
    competitorId,
    backNumber: person(competitorId) ? (rounds.flatMap((r) => (r.eventId === eventId ? roundField(r.id) : [])).find((c) => c.id === competitorId)?.backNumber ?? null) : null,
    names: person(competitorId)?.names ?? [],
    reason: e.reason,
    byName: 'Chairperson',
    at: e.at,
  }))
}

export function excuse(actorId: string, eventId: string, competitorId: string, reason: string): void {
  actorWithRole(actorId, Role.Chairperson, 'chairperson')
  if (reason.trim().length < 3) throw new Error('Give the reason in a few words.')
  const list = excusedNumbers.get(eventId) ?? new Map()
  if (list.has(competitorId)) throw new Error('That number is already excused.')
  list.set(competitorId, { reason: reason.trim(), at: new Date().toISOString() })
  excusedNumbers.set(eventId, list)
}

export function revoke(actorId: string, eventId: string, competitorId: string): void {
  actorWithRole(actorId, Role.Chairperson, 'chairperson')
  if (!excusedNumbers.get(eventId)?.delete(competitorId)) throw new Error('That number is not excused.')
}

export function isExcused(roundId: string, competitorId: string): boolean {
  return excusedNumbers.get(roundOf(roundId).eventId)?.has(competitorId) ?? false
}

export function requestApproval(actorId: string, roundId: string): void {
  actorWithRole(actorId, Role.Scrutineer, 'scrutineer')
  if (statusOf(roundOf(roundId)) !== RoundStatus.Review) throw new Error('Every adjudicator must submit before the round can go to the chairperson.')
  approvalRequested.add(roundId)
}

export function setOverride(actorId: string, roundId: string, competitorId: string, action: 'add' | 'remove' | 'clear', reason: string): void {
  actorWithRole(actorId, Role.Chairperson, 'chairperson')
  if (statusOf(roundOf(roundId)) !== RoundStatus.Review) throw new Error('Every adjudicator must submit before the recall can be changed.')
  const list = recallOverrides.get(roundId) ?? new Map()
  if (action === 'clear') list.delete(competitorId)
  else {
    if (reason.trim().length < 3) throw new Error('Give the reason in a few words.')
    list.set(competitorId, { action, reason: reason.trim() })
  }
  recallOverrides.set(roundId, list)
}

export function publishRoundResults(actorId: string, roundId: string): void {
  actorWithRole(actorId, Role.Admin, 'admin')
  const round = roundOf(roundId)
  if (round.status !== RoundStatus.Approved) throw new Error('Approve the round before publishing it.')
  round.status = RoundStatus.Published
}

export function publishApprovedRounds(actorId: string, competitionId: string, includeEarlier: boolean): number {
  actorWithRole(actorId, Role.Admin, 'admin')
  const ids = new Set(events.filter((e) => e.competitionId === competitionId).map((e) => e.id))
  const due = rounds.filter((r) => ids.has(r.eventId) && statusOf(r) === RoundStatus.Approved && (includeEarlier || r.recallNumber === null))
  due.forEach((r) => publishRoundResults(actorId, r.id))
  return due.length
}

// The public sheet of a published event, as the server builds it
export function eventReport(eventId: string): EventReport {
  const event = found(events.find((e) => e.id === eventId), 'Event')
  const all = rounds.filter((r) => r.eventId === eventId).sort((a, b) => (b.recallNumber ?? 0) - (a.recallNumber ?? 0))
  const published = all.filter((r) => statusOf(r) === RoundStatus.Published)
  if (published.length === 0) throw new Error('These results are not published yet.')
  const finalOut = published.some((r) => r.recallNumber === null)
  const counted = finalOut ? all : all.slice(0, all.indexOf(published.at(-1)!) + 2)
  const competition = found(competitions.find((c) => c.id === event.competitionId), 'Competition')

  const roundInputs = counted
    .map((round) => {
      const decided = statusOf(round) === RoundStatus.Approved || statusOf(round) === RoundStatus.Published
      const isFinal = decided && round.recallNumber === null
      const list = decided ? visibleMarks(round.id) : []
      const markedBy = new Set(list.map((m) => m.adjudicatorId))
      return {
        type: round.type,
        isFinal,
        adjudicators: panelOf(round)
          .filter((id) => markedBy.has(id))
          .map((id) => ({ id, letter: adjudicators.find((a) => a.id === id)?.letter ?? '?' }))
          .sort((a, b) => compareLetters(a.letter, b.letter)),
        field: isFinal ? [...new Set(list.map((m) => m.competitorId))] : roundField(round.id).map((c) => c.id),
        marks: list.map((m) => ({ adjudicatorId: m.adjudicatorId, competitorId: m.competitorId, dance: m.dance, kind: m.kind, placing: m.kind === 'placing' ? m.placing : null })),
      }
    })
  const ids = [...new Set(roundInputs.flatMap((r) => r.field))]
  const people = new Map(
    ids.flatMap((id) => {
      const c = person(id)
      return c ? [[id, { competitorId: id, backNumber: c.backNumber ?? null, names: c.names, team: teams.find((t) => t.id === c.teamId)?.name ?? '' }] as const] : []
    }),
  )
  const mine = results.filter((r) => r.eventId === eventId)
  const built = buildEventReport({
    rounds: roundInputs,
    people,
    results: mine.map((r) => ({ competitorId: r.competitorId, place: r.place, placeFrom: r.placeFrom ?? r.place, placeTo: r.placeTo ?? r.place })),
  })
  const shown = new Set(published.map((r) => r.type))
  return {
    competition: { name: competition.name, date: competition.date, venue: competition.venue, organizer: competition.organizer, executor: competition.executor || competition.organizer },
    scrutineer: competition.scrutineer || (staffUsers.find((u) => u.id === mine[0]?.approvedBy)?.name ?? ''),
    chiefOfAdjudicator: competition.chiefOfAdjudicator ?? '',
    compere: competition.compere ?? '',
    discJockey: competition.discJockey ?? '',
    adjudicators: panelOf(published.at(-1)!)
      .flatMap((id) => adjudicators.filter((a) => a.id === id))
      .map((a) => ({ letter: a.letter, name: a.name }))
      .sort((a, b) => compareLetters(a.letter, b.letter)),
    listing: finalOut ? built.listing : [],
    ranking: finalOut ? built.ranking : [],
    rounds: built.rounds.filter((r) => shown.has(r.roundType)),
  }
}
