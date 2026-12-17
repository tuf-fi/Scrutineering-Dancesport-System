import {
  PROGRAM_START,
  ProgramKind,
  ProgramStatus,
  RoundStatus,
  Role,
  RoundType,
  clockTime,
  planForEntries,
  programNumbers,
  programStatuses,
  type BarkerBoard,
  type BarkerEvent,
  type BarkerHeat,
  type Program,
  type ProgramAddition,
  type ProgramRow,
  type ProgramSlotInput,
  ROUND_ORDER,
} from '@bis/shared'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import { record } from '../core/audit.ts'
import * as t from '../db/schema.ts'
import { newId } from '../ids.ts'
import { activeEntryRows, advancementOf, currentCompetition, fieldOf, heatsOfRound, planFor, reconcileHeats, removedByEvent, roundAdvanced, roundsOfEvent, registrationsOf, byLetter } from './shared.ts'

type Slot = typeof t.programSlots.$inferSelect

const MAX_MINUTES = 600

// Rounds of the same kind are danced together across events, so a new program starts in this order

// A starting guess for how long a round takes; the secretariat edits it on the program screen.
// WDSF rules: music of at most 2 minutes per dance (E.3.1), at most 10 couples in a heat before the final (8.2.5);
// one minute is added per heat for the couples to leave and enter the floor.
// Solo events are timed the same way: soloists dance together in heats
export const defaultMinutes = (type: RoundType, dances: number, couples: number) => {
  const heats = type === RoundType.Final ? 1 : Math.max(1, Math.ceil(couples / 10))
  return heats * (Math.max(1, dances) * 2 + 1)
}

const competitionRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, id)).get(), 'Competition')

const startOf = (ctx: Ctx, competitionId: string): string | null =>
  ctx.db.select().from(t.programStarts).where(eq(t.programStarts.competitionId, competitionId)).get()?.start ?? null

// Philippine date, whatever the server's own time zone
const todayHere = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

// Once the competition's day has passed its program is a record: it stays public and nobody changes it
function openCompetition(ctx: Ctx, id: string) {
  const competition = competitionRow(ctx, id)
  if (competition.date < todayHere()) return fail('This competition is finished, so its program can no longer be changed.')
  return competition
}

const slotRow = (ctx: Ctx, id: string) =>
  found(ctx.db.select().from(t.programSlots).where(eq(t.programSlots.id, id)).get(), 'Program line')

const slotsOf = (ctx: Ctx, competitionId: string) =>
  ctx.db.select().from(t.programSlots).where(eq(t.programSlots.competitionId, competitionId)).orderBy(asc(t.programSlots.sequence)).all()

// Keeps the order 1..n with no gaps, and "together" only on a round that follows a round
function renumber(ctx: Ctx, ordered: Slot[]) {
  ordered.forEach((slot, i) => {
    const together = slot.together && slot.kind === ProgramKind.Round && ordered[i - 1]?.kind === ProgramKind.Round
    const patch: Partial<Slot> = {}
    if (slot.sequence !== i + 1) patch.sequence = i + 1
    if (slot.together !== together) patch.together = together
    if (Object.keys(patch).length > 0) ctx.db.update(t.programSlots).set(patch).where(eq(t.programSlots.id, slot.id)).run()
  })
}

function setTogether(ctx: Ctx, slot: Slot, together: boolean) {
  if (slot.together === together) return
  slot.together = together
  ctx.db.update(t.programSlots).set({ together }).where(eq(t.programSlots.id, slot.id)).run()
}

// A line that is moved or removed leaves its group, and the line after it in the old place starts a group of its own
function leaveGroup(ctx: Ctx, order: Slot[], slot: Slot) {
  const next = order[order.indexOf(slot) + 1]
  if (!slot.together && next) setTogether(ctx, next, false)
  setTogether(ctx, slot, false)
}

// A line dropped in a new place does not pull in the line that is now after it
function dropGroup(ctx: Ctx, order: Slot[], slot: Slot) {
  const next = order[order.indexOf(slot) + 1]
  if (next) setTogether(ctx, next, false)
}

// The line and the lines danced together with it
function groupOf(order: Slot[], slot: Slot): Slot[] {
  let from = order.indexOf(slot)
  let to = from
  while (from > 0 && order[from]!.together) from--
  while (order[to + 1]?.together) to++
  return order.slice(from, to + 1)
}

// After the rounds of an event change: lines of rounds that are gone leave the program, and a round without a line
// gets one at the end, to be dragged where it belongs. A competition with no program yet is left for Generate.
export function syncEventSlots(ctx: Ctx, event: typeof t.events.$inferSelect, types: RoundType[]) {
  const all = slotsOf(ctx, event.competitionId)
  if (all.length === 0) return
  const stale = all.filter((s) => (s.kind === ProgramKind.Round || s.kind === ProgramKind.Redance) && s.eventId === event.id && !types.includes(s.roundType as RoundType))
  if (stale.length > 0) {
    ctx.db.delete(t.programSlots).where(inArray(t.programSlots.id, stale.map((s) => s.id))).run()
    // A round that is gone takes its set with it
    for (const s of stale) ctx.db.delete(t.roundSets).where(and(eq(t.roundSets.eventId, event.id), eq(t.roundSets.roundType, s.roundType as RoundType))).run()
  }
  const kept = all.filter((s) => !stale.includes(s))
  const couples = activeEntryRows(ctx, event.id).length
  const added: Slot[] = types
    .filter((type) => !kept.some((s) => s.kind === ProgramKind.Round && s.eventId === event.id && s.roundType === type))
    .map((type, i) => ({
      id: newId(),
      competitionId: event.competitionId,
      sequence: kept.length + i + 1,
      kind: ProgramKind.Round,
      eventId: event.id,
      roundType: type,
      label: null,
      redanceId: null,
      together: false,
      minutes: defaultMinutes(type, event.dances.length, couples),
    }))
  if (added.length > 0) ctx.db.insert(t.programSlots).values(added).run()
  const at = beforeAwarding(kept)
  renumber(ctx, [...kept.slice(0, at), ...added, ...kept.slice(at)])
  changed(ctx)
}

// A redance joins the program where the chairperson placed it, otherwise right after its round, and can be dragged later.
// A competition with no program yet has nothing to add to.
export function addRedanceSlot(ctx: Ctx, round: typeof t.rounds.$inferSelect, redanceId: string, minutes: number, afterSequence?: number | null) {
  const event = ctx.db.select().from(t.events).where(eq(t.events.id, round.eventId)).get()
  if (!event) return
  const all = slotsOf(ctx, event.competitionId)
  if (all.length === 0) return
  const after = all.findIndex((s) => s.kind === ProgramKind.Round && s.eventId === round.eventId && s.roundType === round.type)
  // A round with no line yet: before the awarding
  const at = Number.isInteger(afterSequence) ? Math.min(Math.max(afterSequence!, 0), all.length) : after >= 0 ? after + 1 : beforeAwarding(all)
  const added: Slot = { id: newId(), competitionId: event.competitionId, sequence: at + 1, kind: ProgramKind.Redance, eventId: event.id, roundType: round.type, label: null, minutes, together: false, redanceId }
  ctx.db.insert(t.programSlots).values(added).run()
  renumber(ctx, [...all.slice(0, at), added, ...all.slice(at)])
  changed(ctx)
}

// New rounds go before the awarding, which closes the day; with no awarding they go last
function beforeAwarding(slots: Slot[]) {
  const i = slots.findIndex((s) => s.kind === ProgramKind.Awarding)
  return i < 0 ? slots.length : i
}

// Lines that have run or are running stay where they are, and nothing is placed above them
function lockedLines(ctx: Ctx, competitionId: string) {
  const rows = build(ctx, competitionId).rows
  return rows.reduce((n, r, i) => (r.status === ProgramStatus.Completed || r.status === ProgramStatus.Current ? i + 1 : n), 0)
}

// A redance still waiting can be placed anywhere: it is danced whenever the secretariat plans it
const waitingRedance = (ctx: Ctx, slot: Slot) =>
  slot.kind === ProgramKind.Redance && !(slot.redanceId && ctx.db.select({ doneAt: t.redances.doneAt }).from(t.redances).where(eq(t.redances.id, slot.redanceId)).get()?.doneAt)

function checkMovable(ctx: Ctx, competitionId: string, from: number, to: number, slot?: Slot) {
  if (from === to || (slot && waitingRedance(ctx, slot))) return
  const locked = lockedLines(ctx, competitionId)
  if (from < locked) fail('That line has already run, so it stays where it is.', 409)
  if (to < locked) fail('Place it after the last round that has run.', 409)
}

// Everything a program needs, read in a few queries instead of a few queries for every line
function loadProgramData(ctx: Ctx, competitionId: string, eventIds: string[]) {
  const roundsByEvent = new Map<string, Array<typeof t.rounds.$inferSelect>>()
  const entriesByEvent = new Map<string, string[]>()
  const heatsByRound = new Map<string, string[][]>()
  const panelByEvent = new Map<string, string[]>()
  const setByKey = new Map<string, string[]>()
  const removed = removedByEvent(ctx, eventIds)
  if (eventIds.length > 0) {
    const rounds = ctx.db.select().from(t.rounds).where(inArray(t.rounds.eventId, eventIds)).orderBy(asc(t.rounds.position)).all()
    for (const r of rounds) roundsByEvent.set(r.eventId, [...(roundsByEvent.get(r.eventId) ?? []), r])
    for (const e of ctx.db.select().from(t.entries).where(and(inArray(t.entries.eventId, eventIds), eq(t.entries.scratched, false))).all()) {
      if (removed.get(e.eventId)?.has(e.competitorId)) continue
      entriesByEvent.set(e.eventId, [...(entriesByEvent.get(e.eventId) ?? []), e.competitorId])
    }
    const roundIds = rounds.map((r) => r.id)
    if (roundIds.length > 0) {
      const heats = ctx.db.select().from(t.heats).where(inArray(t.heats.roundId, roundIds)).orderBy(asc(t.heats.number)).all()
      const members = heats.length > 0 ? ctx.db.select().from(t.heatCompetitors).where(inArray(t.heatCompetitors.heatId, heats.map((h) => h.id))).all() : []
      for (const h of heats) {
        heatsByRound.set(h.roundId, [...(heatsByRound.get(h.roundId) ?? []), members.filter((m) => m.heatId === h.id).map((m) => m.competitorId)])
      }
    }
    for (const r of ctx.db
      .select({ eventId: t.panels.eventId, letter: t.adjudicators.letter })
      .from(t.panels)
      .innerJoin(t.panelMembers, eq(t.panelMembers.panelId, t.panels.id))
      .innerJoin(t.adjudicators, eq(t.adjudicators.id, t.panelMembers.adjudicatorId))
      .where(inArray(t.panels.eventId, eventIds))
      .orderBy(...byLetter(t.adjudicators.letter))
      .all()) {
      panelByEvent.set(r.eventId, [...(panelByEvent.get(r.eventId) ?? []), r.letter])
    }
    for (const r of ctx.db
      .select({ eventId: t.roundSets.eventId, roundType: t.roundSets.roundType, letter: t.adjudicators.letter })
      .from(t.roundSets)
      .innerJoin(t.adjudicators, eq(t.adjudicators.id, t.roundSets.adjudicatorId))
      .where(inArray(t.roundSets.eventId, eventIds))
      .orderBy(...byLetter(t.adjudicators.letter))
      .all()) {
      const key = `${r.eventId}:${r.roundType}`
      setByKey.set(key, [...(setByKey.get(key) ?? []), r.letter])
    }
  }
  const rules = advancementOf(ctx, competitionId)
  const roundsOf = (eventId: string) => roundsByEvent.get(eventId) ?? []

  // Who dances a round and how many are recalled from it. Before rounds are planned this follows the plan the
  // scrutineer would get, so the program can be laid out early.
  const fieldFor = (eventId: string, type: RoundType): { entryCount: number; recallNumber: number | null } => {
    const entered = entriesByEvent.get(eventId)?.length ?? 0
    const saved = roundsOf(eventId)
    const list = saved.length > 0 ? saved.map((r) => ({ type: r.type, recall: r.recallNumber })) : planForEntries(rules, entered)
    const i = list.findIndex((r) => r.type === type)
    if (i < 0) return { entryCount: 0, recallNumber: null }
    return { entryCount: i === 0 ? entered : (list[i - 1]!.recall ?? 0), recallNumber: list[i]!.recall }
  }

  // The same rule as fieldOf, from what was read above
  const heatSizes = (round: typeof t.rounds.$inferSelect): number[] => {
    const gone = removed.get(round.eventId)
    const saved = (heatsByRound.get(round.id) ?? []).map((ids) => ids.filter((id) => !gone?.has(id)))
    if (saved.length === 0) return []
    const previous = roundsOf(round.eventId).find((r) => r.position === round.position - 1)
    const entered = entriesByEvent.get(round.eventId) ?? []
    const field = !previous && round.status === 'pending' ? entered : saved.flat().length > 0 ? saved.flat() : !previous ? entered : []
    return reconcileHeats(saved, field).map((g) => g.length)
  }

  const setLetters = (eventId: string, roundType: string | null): { letters: string[]; custom: boolean } => {
    const custom = roundType ? setByKey.get(`${eventId}:${roundType}`) : undefined
    return custom && custom.length > 0 ? { letters: custom, custom: true } : { letters: panelByEvent.get(eventId) ?? [], custom: false }
  }

  return { roundsOf, fieldFor, heatSizes, setLetters, panelLetters: (eventId: string) => panelByEvent.get(eventId) ?? [] }
}

// "Redance E3 · heat 2 · 2 couples": named from the redance itself, so it stays right
function redanceLabel(slot: Slot, event: typeof t.events.$inferSelect | undefined, byId: Map<string, typeof t.redances.$inferSelect>, round: typeof t.rounds.$inferSelect | undefined) {
  const again = slot.redanceId ? byId.get(slot.redanceId) : undefined
  const parts = [`Redance ${event ? `E${event.number}` : ''}`.trim()]
  if (again) parts.push(round?.recallNumber === null ? 'final' : `heat ${again.heat}`)
  if (again?.competitorIds) parts.push(`${again.competitorIds.length} couples`)
  return parts.join(' · ')
}

// How many couples a redance dances: the chosen ones, otherwise the whole heat
function redanceCouples(slot: Slot, byId: Map<string, typeof t.redances.$inferSelect>, round: typeof t.rounds.$inferSelect | undefined, data: ReturnType<typeof loadProgramData>, fallback: number) {
  const again = slot.redanceId ? byId.get(slot.redanceId) : undefined
  if (!again) return fallback
  return again.competitorIds?.length ?? (round && round.type !== RoundType.Final ? data.heatSizes(round)[again.heat - 1] : undefined) ?? fallback
}

function build(ctx: Ctx, competitionId: string): Program {
  const competition = competitionRow(ctx, competitionId)
  const slots = slotsOf(ctx, competitionId)
  const start = startOf(ctx, competitionId)
  const events = new Map(ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).all().map((e) => [e.id, e]))
  const data = loadProgramData(ctx, competitionId, [...events.keys()])

  // Results that were entered without rounds (an imported past competition) still mean the event is done
  const decided = new Set(
    events.size === 0 ? [] : ctx.db.select({ eventId: t.results.eventId }).from(t.results).where(inArray(t.results.eventId, [...events.keys()])).all().map((r) => r.eventId),
  )

  const redanceById = new Map(
    ctx.db.select().from(t.redances).where(inArray(t.redances.id, slots.flatMap((s) => (s.redanceId ? [s.redanceId] : [])))).all().map((r) => [r.id, r]),
  )
  const roundOf = (slot: Slot) => (slot.eventId && slot.roundType ? data.roundsOf(slot.eventId).find((r) => r.type === slot.roundType) : undefined)

  // A line is danced together only with a round just above it, whatever was stored
  const grouped = slots.map((x, i) => x.together && x.kind === ProgramKind.Round && slots[i - 1]?.kind === ProgramKind.Round)
  const states = slots.map((slot) => {
    const round = roundOf(slot)
    if (slot.kind === ProgramKind.Redance) return slot.redanceId && redanceById.get(slot.redanceId)?.doneAt ? ProgramStatus.Completed : ProgramStatus.Upcoming
    if (slot.kind !== ProgramKind.Round) return null
    if (round && roundAdvanced(round.status)) return ProgramStatus.Completed
    if (!round && slot.eventId && decided.has(slot.eventId)) return ProgramStatus.Completed
    if (round && round.onFloorAt !== null && round.status !== RoundStatus.Pending) return ProgramStatus.Current
    return ProgramStatus.Upcoming
  })

  // A competition whose day has passed and that has results is over, including its trailing breaks and the awarding, even if a round was left on the floor
  const over = competition.date < todayHere() && states.includes(ProgramStatus.Completed)
  const status = over ? states.map(() => ProgramStatus.Completed) : programStatuses(states, grouped)

  const numbers = programNumbers(grouped)
  let elapsed = 0
  // Lines danced together start with the first of them and take its length
  let groupStart = start ? clockTime(start, 0) : null
  let groupMinutes = 0
  const rows = slots.map<ProgramRow>((slot, i) => {
    if (!grouped[i]) {
      groupStart = start ? clockTime(start, elapsed) : null
      groupMinutes = slot.minutes
      elapsed += slot.minutes
    }
    const event = slot.eventId ? events.get(slot.eventId) : undefined
    const field = event && slot.roundType ? data.fieldFor(event.id, slot.roundType) : null
    const round = roundOf(slot)
    const set = event ? data.setLetters(event.id, slot.roundType) : { letters: [], custom: false }
    const row: ProgramRow = {
      slotId: slot.id,
      sequence: slot.sequence,
      number: numbers[i]!,
      together: grouped[i]!,
      kind: slot.kind,
      startTime: groupStart,
      minutes: groupMinutes,
      label: slot.kind === ProgramKind.Redance ? redanceLabel(slot, event, redanceById, round) : slot.label,
      eventId: event?.id ?? null,
      eventNumber: event?.number ?? null,
      ageGroup: event?.ageGroup ?? null,
      class: event?.class ?? null,
      discipline: event?.discipline ?? null,
      isSolo: event?.isSolo ?? null,
      dances: event?.dances ?? [],
      roundType: slot.roundType,
      recallNumber: field?.recallNumber ?? null,
      entryCount: slot.kind === ProgramKind.Redance ? redanceCouples(slot, redanceById, round, data, field?.entryCount ?? 0) : (field?.entryCount ?? 0),
      heats: round && round.type !== RoundType.Final && slot.kind !== ProgramKind.Redance ? data.heatSizes(round) : [],
      panel: event ? data.panelLetters(event.id) : [],
      adjudicators: set.letters,
      customSet: set.custom,
      status: status[i]!,
    }
    return row
  })
  return { start, rows, posted: !competition.programHidden || competition.date < todayHere() }
}

function checkMinutes(minutes: unknown): number {
  if (!Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > MAX_MINUTES) {
    return fail(`Minutes is a whole number from 1 to ${MAX_MINUTES}.`)
  }
  return minutes as number
}

const changed = (ctx: Ctx) => ctx.defer(() => ctx.hub.program())

// The barker's board: the rounds on the floor now, and the next one, each with its competitors by back number
function barkerBoard(ctx: Ctx): BarkerBoard {
  const competition = currentCompetition(ctx)
  if (!competition) return { competitionName: null, ongoing: [], next: null }
  const rows = build(ctx, competition.id).rows.filter((r) => r.kind === ProgramKind.Round && r.eventId !== null && r.roundType !== null)

  const people = (ids: string[]) =>
    new Map(ids.length === 0 ? [] : ctx.db.select().from(t.competitors).where(inArray(t.competitors.id, ids)).all().map((c) => [c.id, c]))
  const numbers = registrationsOf(ctx, competition.id)
  const listOf = (ids: string[], lookup: ReturnType<typeof people>) =>
    ids
      .map((id) => ({ backNumber: numbers.get(id)?.backNumber ?? null, names: lookup.get(id)?.names ?? [] }))
      .sort((a, b) => (a.backNumber ?? Infinity) - (b.backNumber ?? Infinity))

  const eventOf = (row: ProgramRow): BarkerEvent => {
    const round = roundsOfEvent(ctx, row.eventId!).find((r) => r.type === row.roundType)
    const saved = round ? heatsOfRound(ctx, round.id) : []
    // Before heats are set, the first round is everyone entered; a later round waits for the recall
    const groups = saved.length > 0 ? saved.map((h) => ({ heat: h.number, ids: h.competitorIds })) : [{ heat: null, ids: round ? fieldOf(ctx, round) : row.entryCount === activeEntryRows(ctx, row.eventId!).length ? activeEntryRows(ctx, row.eventId!).map((e) => e.competitorId) : [] }]
    const lookup = people(groups.flatMap((g) => g.ids))
    const heats: BarkerHeat[] = groups.map((g) => ({ heat: row.roundType === RoundType.Final ? null : g.heat, competitors: listOf(g.ids, lookup) }))
    return {
      eventId: row.eventId!,
      eventNumber: row.eventNumber!,
      ageGroup: row.ageGroup!,
      class: row.class!,
      discipline: row.discipline!,
      dances: row.dances,
      isSolo: row.isSolo ?? false,
      roundType: row.roundType!,
      heats,
    }
  }

  const next = rows.find((r) => r.status === ProgramStatus.Next)
  return {
    competitionName: competition.name,
    ongoing: rows.filter((r) => r.status === ProgramStatus.Current).map(eventOf),
    next: next ? eventOf(next) : null,
  }
}

// The rounds of the competition's events that have no line in the program yet, first rounds before finals
function missingRounds(ctx: Ctx, competitionId: string, existing: Slot[]) {
  const has = new Set(existing.filter((s) => s.kind === ProgramKind.Round).map((s) => `${s.eventId}:${s.roundType}`))
  const events = ctx.db.select().from(t.events).where(eq(t.events.competitionId, competitionId)).orderBy(asc(t.events.position)).all()
  return events
    .flatMap((event) => {
      const types = roundsOfEvent(ctx, event.id).map((r) => r.type)
      // An event nobody entered has no rounds to plan, so it gets no line
      const entered = activeEntryRows(ctx, event.id).length
      const planned = types.length > 0 ? types : entered === 0 ? [] : planFor(ctx, competitionId, entered).map((p) => p.type)
      return planned.map((type) => ({ event, type }))
    })
    .filter(({ event, type }) => !has.has(`${event.id}:${type}`))
    .sort((a, b) => ROUND_ORDER.indexOf(a.type) - ROUND_ORDER.indexOf(b.type) || a.event.position - b.event.position)
}

// A program being started is a draft: the public sees it once someone posts it
const startDraft = (ctx: Ctx, competitionId: string) =>
  ctx.db.update(t.competitions).set({ programHidden: true }).where(eq(t.competitions.id, competitionId)).run()

export const program = {
  // Team accounts and visitors get nothing while the program is unposted
  getProgram(ctx: Ctx, competitionId: string): Program {
    const full = build(ctx, competitionId)
    const outsider = !ctx.user || ctx.user.role === Role.Athlete || ctx.user.role === Role.Coach
    return !full.posted && outsider ? { start: null, rows: [], posted: false } : full
  },

  getBarkerBoard: (ctx: Ctx): BarkerBoard => barkerBoard(ctx),

  // The events a back number is entered in, for "my entries" on the public program. Only event ids leave: heats and
  // results are public anyway, and no names or teams are given.
  getEntriesByBackNumber(ctx: Ctx, competitionId: string, backNumber: number): string[] {
    competitionRow(ctx, competitionId)
    if (!Number.isInteger(backNumber)) return []
    const removed = removedByEvent(ctx)
    return ctx.db
      .select({ eventId: t.events.id, competitorId: t.entries.competitorId })
      .from(t.entries)
      .innerJoin(t.events, eq(t.events.id, t.entries.eventId))
      .innerJoin(t.competitionCompetitors, and(eq(t.competitionCompetitors.competitorId, t.entries.competitorId), eq(t.competitionCompetitors.competitionId, t.events.competitionId)))
      .where(and(eq(t.events.competitionId, competitionId), eq(t.competitionCompetitors.backNumber, backNumber), eq(t.entries.scratched, false)))
      .all()
      .filter((r) => !removed.get(r.eventId)?.has(r.competitorId))
      .map((r) => r.eventId)
  },

  setProgramStart(ctx: Ctx, competitionId: string, start: string | null): Program {
    const competition = openCompetition(ctx, competitionId)
    if (start !== null && !PROGRAM_START.test(start)) return fail('The start time is hours and minutes, like 08:30.')
    const before = startOf(ctx, competitionId)
    if (start === null) ctx.db.delete(t.programStarts).where(eq(t.programStarts.competitionId, competitionId)).run()
    else ctx.db.insert(t.programStarts).values({ competitionId, start }).onConflictDoUpdate({ target: t.programStarts.competitionId, set: { start } }).run()
    record(ctx.db, actor(ctx).id, 'Set program start', competition.name, { before: { start: before }, after: { start } })
    changed(ctx)
    return build(ctx, competitionId)
  },

  // The rounds that have no line yet, for the confirmation before they are added
  getProgramAdditions(ctx: Ctx, competitionId: string): ProgramAddition[] {
    competitionRow(ctx, competitionId)
    return missingRounds(ctx, competitionId, slotsOf(ctx, competitionId)).map(({ event, type }) => ({
      eventId: event.id,
      eventNumber: event.number,
      ageGroup: event.ageGroup,
      class: event.class,
      discipline: event.discipline,
      isSolo: event.isSolo,
      dances: event.dances,
      roundType: type,
    }))
  },

  // Adds a line for every round that has none yet, before the awarding. The lines already there keep their order. Safe to run again.
  generateProgram(ctx: Ctx, competitionId: string): Program {
    const competition = openCompetition(ctx, competitionId)
    const existing = slotsOf(ctx, competitionId)
    const missing = missingRounds(ctx, competitionId, existing)

    if (existing.length === 0 && missing.length > 0) startDraft(ctx, competitionId)
    const at = beforeAwarding(existing)
    const added: Slot[] = missing.map(({ event, type }, i) => ({
      id: newId(),
      competitionId,
      sequence: at + i + 1,
      kind: ProgramKind.Round,
      eventId: event.id,
      roundType: type,
      label: null,
      redanceId: null,
      together: false,
      minutes: defaultMinutes(type, event.dances.length, activeEntryRows(ctx, event.id).length),
    }))
    if (added.length > 0) ctx.db.insert(t.programSlots).values(added).run()
    renumber(ctx, [...existing.slice(0, at), ...added, ...existing.slice(at)])
    record(ctx.db, actor(ctx).id, 'Generated program', competition.name, { after: { added: missing.length } })
    changed(ctx)
    return build(ctx, competitionId)
  },

  // A break or the awarding, after the given line or at the end
  addProgramBreak(
    ctx: Ctx,
    competitionId: string,
    input: { kind: ProgramKind; label: string; minutes: number; afterSequence?: number },
  ): Program {
    openCompetition(ctx, competitionId)
    if (input?.kind !== ProgramKind.Break && input?.kind !== ProgramKind.Awarding) return fail('Choose a break or the awarding.')
    const label = typeof input.label === 'string' ? input.label.trim() : ''
    if (!label) return fail('Give it a name, like Lunch.')
    const minutes = checkMinutes(input.minutes)
    const slots = slotsOf(ctx, competitionId)
    const at = Number.isInteger(input.afterSequence) ? Math.min(Math.max(input.afterSequence!, 0), slots.length) : slots.length
    const added: Slot = { id: newId(), competitionId, sequence: at + 1, kind: input.kind, eventId: null, roundType: null, label, minutes, together: false, redanceId: null }
    if (slots.length === 0) startDraft(ctx, competitionId)
    ctx.db.insert(t.programSlots).values(added).run()
    renumber(ctx, [...slots.slice(0, at), added, ...slots.slice(at)])
    record(ctx.db, actor(ctx).id, 'Added to program', label, { after: { kind: input.kind, minutes } })
    changed(ctx)
    return build(ctx, competitionId)
  },

  updateProgramSlot(ctx: Ctx, slotId: string, input: ProgramSlotInput): Program {
    const slot = slotRow(ctx, slotId)
    openCompetition(ctx, slot.competitionId)
    const order = slotsOf(ctx, slot.competitionId)
    const line = order.find((s) => s.id === slotId)!
    const patch: Partial<Slot> = {}
    let minutes = input?.minutes !== undefined ? checkMinutes(input.minutes) : undefined
    if (input?.label !== undefined) {
      if (slot.kind === ProgramKind.Round) return fail('A round is named by its event.')
      if (slot.kind === ProgramKind.Redance) return fail('A redance is named by its event.')
      const label = String(input.label).trim()
      if (!label) return fail('Give it a name, like Lunch.')
      patch.label = label
    }
    if (input?.together !== undefined) {
      if (typeof input.together !== 'boolean') return fail('Choose whether it is danced together with the line above.')
      if (input.together !== line.together) {
        const above = order[order.indexOf(line) - 1]
        if (input.together) {
          if (line.kind !== ProgramKind.Round || above?.kind !== ProgramKind.Round) return fail('Only a round can be danced together with the round above it.', 409)
          const rows = build(ctx, slot.competitionId).rows
          const started = (id: string) => rows.find((r) => r.slotId === id)?.status === ProgramStatus.Completed || rows.find((r) => r.slotId === id)?.status === ProgramStatus.Current
          if (started(line.id) || started(above.id)) return fail('A round that has started cannot be put together with another.', 409)
          // One length for the group: the longest, unless a length was given
          minutes ??= Math.max(...groupOf(order, above).map((s) => s.minutes), line.minutes)
        }
        ctx.db.update(t.programSlots).set({ together: input.together }).where(eq(t.programSlots.id, slotId)).run()
        line.together = input.together
        record(ctx.db, actor(ctx).id, input.together ? 'Put program lines together' : 'Split program lines', slot.label ?? `Line ${slot.sequence}`)
      }
    }
    if (minutes !== undefined) {
      patch.minutes = minutes
      // Lines danced together share one length
      for (const member of groupOf(order, line)) {
        if (member.id !== slotId) ctx.db.update(t.programSlots).set({ minutes }).where(eq(t.programSlots.id, member.id)).run()
      }
    }
    if (Object.keys(patch).length > 0) {
      ctx.db.update(t.programSlots).set(patch).where(eq(t.programSlots.id, slotId)).run()
      record(ctx.db, actor(ctx).id, 'Edited program line', slot.label ?? `Line ${slot.sequence}`, { before: { minutes: slot.minutes, label: slot.label }, after: patch })
    }
    changed(ctx)
    return build(ctx, slot.competitionId)
  },

  moveProgramSlot(ctx: Ctx, slotId: string, direction: 'up' | 'down'): Program {
    const slot = slotRow(ctx, slotId)
    openCompetition(ctx, slot.competitionId)
    const order = slotsOf(ctx, slot.competitionId)
    const from = order.findIndex((s) => s.id === slotId)
    const to = direction === 'up' ? from - 1 : from + 1
    if (to < 0 || to >= order.length) return fail('That line cannot move further.')
    checkMovable(ctx, slot.competitionId, from, to, slot)
    leaveGroup(ctx, order, order[from]!)
    ;[order[from], order[to]] = [order[to]!, order[from]!]
    dropGroup(ctx, order, order[to]!)
    renumber(ctx, order)
    record(ctx.db, actor(ctx).id, 'Moved program line', slot.label ?? `Line ${slot.sequence}`, { before: { sequence: from + 1 }, after: { sequence: to + 1 } })
    changed(ctx)
    return build(ctx, slot.competitionId)
  },

  // Drops a line at a place in the running order (1 is first), as dragging does
  moveProgramSlotTo(ctx: Ctx, slotId: string, to: number): Program {
    const slot = slotRow(ctx, slotId)
    openCompetition(ctx, slot.competitionId)
    const order = slotsOf(ctx, slot.competitionId)
    const from = order.findIndex((s) => s.id === slotId)
    if (!Number.isInteger(to) || to < 1 || to > order.length) return fail('That place is not in the program.')
    checkMovable(ctx, slot.competitionId, from, to - 1, slot)
    if (to - 1 !== from) {
      const line = order[from]!
      leaveGroup(ctx, order, line)
      order.splice(from, 1)
      order.splice(to - 1, 0, line)
      dropGroup(ctx, order, line)
      renumber(ctx, order)
      record(ctx.db, actor(ctx).id, 'Moved program line', slot.label ?? `Line ${slot.sequence}`, { before: { sequence: from + 1 }, after: { sequence: to } })
      changed(ctx)
    }
    return build(ctx, slot.competitionId)
  },

  setProgramPosted(ctx: Ctx, competitionId: string, posted: boolean): Program {
    const competition = openCompetition(ctx, competitionId)
    if (typeof posted !== 'boolean') return fail('Choose whether the program is posted.')
    ctx.db.update(t.competitions).set({ programHidden: !posted }).where(eq(t.competitions.id, competitionId)).run()
    record(ctx.db, actor(ctx).id, posted ? 'Posted program' : 'Unposted program', competition.name)
    changed(ctx)
    return build(ctx, competitionId)
  },

  // Takes every line off, so the public sees no program. The start time and the adjudicator sets stay.
  removeProgram(ctx: Ctx, competitionId: string): Program {
    const competition = openCompetition(ctx, competitionId)
    const lines = slotsOf(ctx, competitionId).length
    if (lines === 0) return fail('There is no program to remove.')
    ctx.db.delete(t.programSlots).where(eq(t.programSlots.competitionId, competitionId)).run()
    record(ctx.db, actor(ctx).id, 'Removed program', competition.name, { before: { lines } })
    changed(ctx)
    return build(ctx, competitionId)
  },

  removeProgramSlot(ctx: Ctx, slotId: string): Program {
    const slot = slotRow(ctx, slotId)
    openCompetition(ctx, slot.competitionId)
    const order = slotsOf(ctx, slot.competitionId)
    leaveGroup(ctx, order, order.find((s) => s.id === slotId)!)
    ctx.db.delete(t.programSlots).where(eq(t.programSlots.id, slotId)).run()
    renumber(ctx, slotsOf(ctx, slot.competitionId))
    record(ctx.db, actor(ctx).id, 'Removed program line', slot.label ?? `Line ${slot.sequence}`)
    changed(ctx)
    return build(ctx, slot.competitionId)
  },
}
