import {
  PROGRAM_START,
  ProgramKind,
  ProgramStatus,
  RoundStatus,
  RoundType,
  clockTime,
  programNumbers,
  programStatuses,
  type Program,
  type ProgramAddition,
  type ProgramRow,
  type ProgramSlotInput,
  compareLetters,
  ROUND_ORDER,
} from '@bis/shared'
import { adjudicators, panels } from './data/adjudicators.ts'
import { entries } from './data/entries.ts'
import { events } from './data/events.ts'
import { planRounds, rounds } from './data/progress.ts'
import { currentRoundId } from './scrutinizing.ts'

// The sample running order, kept in memory like the rest of the sample data
interface Slot {
  id: string
  kind: ProgramKind
  eventId: string | null
  roundType: RoundType | null
  label: string | null
  minutes: number
  // Danced together with the line above
  together?: boolean
}

const slots = new Map<string, Slot[]>()
const starts = new Map<string, string | null>()

// WDSF rules: at most 2 minutes of music per dance and 10 couples a heat before the final, plus a minute per heat
const defaultMinutes = (type: RoundType, dances: number, couples: number) =>
  (type === RoundType.Final ? 1 : Math.max(1, Math.ceil(couples / 10))) * (Math.max(1, dances) * 2 + 1)
const slotsOf = (competitionId: string) => slots.get(competitionId) ?? slots.set(competitionId, []).get(competitionId)!
const find = (slotId: string) => {
  for (const [competitionId, list] of slots) {
    const slot = list.find((s) => s.id === slotId)
    if (slot) return { competitionId, list, slot }
  }
  throw new Error('Program line not found')
}
const minutesOf = (value: unknown) => {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 600) throw new Error('Minutes is a whole number from 1 to 600.')
  return value as number
}

function fieldFor(eventId: string, type: RoundType) {
  const entered = entries.filter((e) => e.eventId === eventId && !e.scratched).length
  const saved = rounds.filter((r) => r.eventId === eventId)
  const list = saved.length > 0 ? saved.map((r) => ({ type: r.type, recall: r.recallNumber })) : planRounds(entered)
  const i = list.findIndex((r) => r.type === type)
  if (i < 0) return { entryCount: 0, recallNumber: null }
  return { entryCount: i === 0 ? entered : (list[i - 1]!.recall ?? 0), recallNumber: list[i]!.recall }
}

// The sample's round sets, by event and round type; no entry means the whole panel
const roundSets = new Map<string, string[]>()
const setKey = (eventId: string, roundType: string) => `${eventId}:${roundType}`
const poolOf = (eventId: string) => adjudicators.filter((a) => (panels.find((p) => p.eventId === eventId)?.adjudicatorIds ?? []).includes(a.id)).sort((a, b) => compareLetters(a.letter, b.letter))
const setOf = (eventId: string, roundType: string | null) => {
  const chosen = roundType ? roundSets.get(setKey(eventId, roundType)) : undefined
  return chosen ? poolOf(eventId).filter((a) => chosen.includes(a.id)) : poolOf(eventId)
}
const started = (eventId: string, roundType: string) => rounds.some((r) => r.eventId === eventId && r.type === roundType && r.status !== RoundStatus.Pending)

export const sampleRoundSets = (competitionId: string) =>
  [...roundSets]
    .map(([key, adjudicatorIds]) => ({ eventId: key.split(':').slice(0, -1).join(':'), roundType: key.split(':').at(-1) as RoundType, adjudicatorIds }))
    .filter((r) => events.find((e) => e.id === r.eventId)?.competitionId === competitionId)

export const sampleRoundSet = (roundId: string) => {
  const round = rounds.find((r) => r.id === roundId)
  return round ? setOf(round.eventId, round.type).map((a) => a.id) : []
}

export function setSampleRoundSet(eventId: string, roundType: RoundType, ids: string[] | null) {
  if (started(eventId, roundType)) throw new Error('This round has started, so its adjudicators can no longer change.')
  const pool = poolOf(eventId).map((a) => a.id)
  if (ids === null) return void roundSets.delete(setKey(eventId, roundType))
  const list = [...new Set(ids)]
  if (list.length === 0) throw new Error('Choose at least one adjudicator.')
  if (list.some((id) => !pool.includes(id))) throw new Error("Choose from the adjudicators on the event's panel.")
  if (list.length === pool.length) roundSets.delete(setKey(eventId, roundType))
  else roundSets.set(setKey(eventId, roundType), list)
}

export function rotateSampleSets(competitionId: string, size: number): number {
  if (!Number.isInteger(size) || size < 1) throw new Error('Say how many adjudicators judge each round.')
  let turn = 0
  let done = 0
  for (const slot of slotsOf(competitionId)) {
    if (slot.kind !== ProgramKind.Round || !slot.eventId || !slot.roundType || started(slot.eventId, slot.roundType)) continue
    const pool = poolOf(slot.eventId).map((a) => a.id)
    if (pool.length === 0) continue
    const n = Math.min(size, pool.length)
    if (n === pool.length) roundSets.delete(setKey(slot.eventId, slot.roundType))
    else roundSets.set(setKey(slot.eventId, slot.roundType), Array.from({ length: n }, (_, i) => pool[(turn + i) % pool.length]!))
    turn += 1
    done += 1
  }
  return done
}

export function programOf(competitionId: string): Program {
  const start = starts.get(competitionId) ?? null
  const list = slotsOf(competitionId)
  const states = list.map((slot) => {
    if (slot.kind !== ProgramKind.Round) return null
    const round = rounds.find((r) => r.eventId === slot.eventId && r.type === slot.roundType)
    if (round && (round.status === RoundStatus.Approved || round.status === RoundStatus.Published)) return ProgramStatus.Completed
    if (round && round.id === currentRoundId()) return ProgramStatus.Current
    return ProgramStatus.Upcoming
  })
  const grouped = list.map((x, i) => Boolean(x.together) && x.kind === ProgramKind.Round && list[i - 1]?.kind === ProgramKind.Round)
  const status = programStatuses(states, grouped)
  const numbers = programNumbers(grouped)

  let elapsed = 0
  let groupStart = start ? clockTime(start, 0) : null
  let groupMinutes = 0
  const rows = list.map<ProgramRow>((slot, i) => {
    if (!grouped[i]) {
      groupStart = start ? clockTime(start, elapsed) : null
      groupMinutes = slot.minutes
      elapsed += slot.minutes
    }
    const event = slot.eventId ? events.find((e) => e.id === slot.eventId) : undefined
    const field = event && slot.roundType ? fieldFor(event.id, slot.roundType) : null
    const panel = event ? (panels.find((p) => p.eventId === event.id)?.adjudicatorIds ?? []) : []
    const row: ProgramRow = {
      slotId: slot.id,
      sequence: i + 1,
      number: numbers[i]!,
      together: grouped[i]!,
      kind: slot.kind,
      startTime: groupStart,
      minutes: groupMinutes,
      label: slot.label,
      eventId: event?.id ?? null,
      eventNumber: event?.number ?? null,
      ageGroup: event?.ageGroup ?? null,
      class: event?.class ?? null,
      discipline: event?.discipline ?? null,
      isSolo: event?.isSolo ?? null,
      dances: event?.dances ?? [],
      roundType: slot.roundType,
      recallNumber: field?.recallNumber ?? null,
      entryCount: field?.entryCount ?? 0,
      heats: [],
      panel: adjudicators.filter((a) => panel.includes(a.id)).map((a) => a.letter).sort(compareLetters),
      adjudicators: event ? setOf(event.id, slot.roundType).map((a) => a.letter) : [],
      customSet: Boolean(event && slot.roundType && roundSets.has(setKey(event.id, slot.roundType))),
      status: status[i]!,
    }
    return row
  })
  return { start, rows, posted: !unposted.has(competitionId) }
}

export function setStart(competitionId: string, start: string | null): Program {
  if (start !== null && !PROGRAM_START.test(start)) throw new Error('The start time is hours and minutes, like 08:30.')
  starts.set(competitionId, start)
  return programOf(competitionId)
}

function missingRounds(competitionId: string) {
  const has = new Set(slotsOf(competitionId).filter((s) => s.kind === ProgramKind.Round).map((s) => `${s.eventId}:${s.roundType}`))
  return events
    .filter((e) => e.competitionId === competitionId)
    .sort((a, b) => a.number - b.number)
    .flatMap((event) => {
      const saved = rounds.filter((r) => r.eventId === event.id).map((r) => r.type)
      const types = saved.length > 0 ? saved : planRounds(entries.filter((e) => e.eventId === event.id && !e.scratched).length).map((p) => p.type)
      return types.map((type, i) => ({ event, type, order: event.number * 10 + i }))
    })
    .filter(({ event, type }) => !has.has(`${event.id}:${type}`))
    .sort((a, b) => ROUND_ORDER.indexOf(a.type) - ROUND_ORDER.indexOf(b.type) || a.order - b.order)
}

export function additionsOf(competitionId: string): ProgramAddition[] {
  return missingRounds(competitionId).map(({ event, type }) => ({
    eventId: event.id,
    eventNumber: event.number,
    ageGroup: event.ageGroup,
    class: event.class,
    discipline: event.discipline,
    isSolo: event.isSolo,
    dances: event.dances,
    roundType: type,
  }))
}

export function generate(competitionId: string): Program {
  const list = slotsOf(competitionId)
  if (list.length === 0) unposted.add(competitionId)
  const added = missingRounds(competitionId).map<Slot>(({ event, type }) => ({
    id: `slot-${event.id}-${type}`,
    kind: ProgramKind.Round,
    eventId: event.id,
    roundType: type,
    label: null,
    minutes: defaultMinutes(type, event.dances.length, entries.filter((e) => e.eventId === event.id && !e.scratched).length),
  }))
  // Before the awarding, which closes the day
  const awarding = list.findIndex((s) => s.kind === ProgramKind.Awarding)
  list.splice(awarding < 0 ? list.length : awarding, 0, ...added)
  return programOf(competitionId)
}

export function addBreak(competitionId: string, input: { kind: ProgramKind; label: string; minutes: number; afterSequence?: number }): Program {
  if (input.kind !== ProgramKind.Break && input.kind !== ProgramKind.Awarding) throw new Error('Choose a break or the awarding.')
  const label = input.label.trim()
  if (!label) throw new Error('Give it a name, like Lunch.')
  const list = slotsOf(competitionId)
  if (list.length === 0) unposted.add(competitionId)
  const at = Number.isInteger(input.afterSequence) ? Math.min(Math.max(input.afterSequence!, 0), list.length) : list.length
  list.splice(at, 0, { id: `slot-${crypto.randomUUID()}`, kind: input.kind, eventId: null, roundType: null, label, minutes: minutesOf(input.minutes) })
  return programOf(competitionId)
}

export function updateSlot(slotId: string, input: ProgramSlotInput): Program {
  const { competitionId, list, slot } = find(slotId)
  let minutes = input.minutes !== undefined ? minutesOf(input.minutes) : undefined
  if (input.label !== undefined) {
    if (slot.kind === ProgramKind.Round) throw new Error('A round is named by its event.')
    if (!input.label.trim()) throw new Error('Give it a name, like Lunch.')
    slot.label = input.label.trim()
  }
  if (input.together !== undefined && input.together !== Boolean(slot.together)) {
    const above = list[list.indexOf(slot) - 1]
    if (input.together) {
      if (slot.kind !== ProgramKind.Round || above?.kind !== ProgramKind.Round) throw new Error('Only a round can be danced together with the round above it.')
      minutes ??= Math.max(slot.minutes, above.minutes)
    }
    slot.together = input.together
  }
  if (minutes !== undefined) {
    // Lines danced together share one length
    let from = list.indexOf(slot)
    let to = from
    while (from > 0 && list[from]!.together) from--
    while (list[to + 1]?.together) to++
    for (const member of list.slice(from, to + 1)) member.minutes = minutes
    slot.minutes = minutes
  }
  return programOf(competitionId)
}

// A line that moves or goes leaves its group, and the line after it starts one of its own
function leave(list: Slot[], slot: Slot) {
  const next = list[list.indexOf(slot) + 1]
  if (!slot.together && next) next.together = false
  slot.together = false
}

export function moveSlot(slotId: string, direction: 'up' | 'down'): Program {
  const { competitionId, list, slot } = find(slotId)
  const from = list.indexOf(slot)
  const to = direction === 'up' ? from - 1 : from + 1
  if (to < 0 || to >= list.length) throw new Error('That line cannot move further.')
  leave(list, slot)
  ;[list[from], list[to]] = [list[to]!, list[from]!]
  const after = list[list.indexOf(slot) + 1]
  if (after) after.together = false
  return programOf(competitionId)
}

export function moveSlotTo(slotId: string, to: number): Program {
  const { competitionId, list, slot } = find(slotId)
  if (!Number.isInteger(to) || to < 1 || to > list.length) throw new Error('That place is not in the program.')
  const from = list.indexOf(slot)
  const locked = programOf(competitionId).rows.reduce((n, r, i) => (r.status === ProgramStatus.Completed || r.status === ProgramStatus.Current ? i + 1 : n), 0)
  if (to - 1 !== from && from < locked) throw new Error('That line has already run, so it stays where it is.')
  if (to - 1 !== from && to - 1 < locked) throw new Error('Place it after the last round that has run.')
  leave(list, slot)
  list.splice(from, 1)
  list.splice(to - 1, 0, slot)
  const after = list[list.indexOf(slot) + 1]
  if (after) after.together = false
  return programOf(competitionId)
}

// After an event's rounds change: lines of rounds that are gone leave, new rounds wait at the end
export function syncEvent(eventId: string, types: RoundType[]) {
  const event = events.find((e) => e.id === eventId)
  if (!event) return
  const list = slotsOf(event.competitionId)
  if (list.length === 0) return
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i]!
    if (s.kind === ProgramKind.Round && s.eventId === eventId && !types.includes(s.roundType as RoundType)) list.splice(i, 1)
  }
  const couples = entries.filter((e) => e.eventId === eventId && !e.scratched).length
  for (const type of types) {
    if (!list.some((s) => s.kind === ProgramKind.Round && s.eventId === eventId && s.roundType === type)) {
      list.push({ id: `slot-${eventId}-${type}`, kind: ProgramKind.Round, eventId, roundType: type, label: null, minutes: defaultMinutes(type, event.dances.length, couples) })
    }
  }
}

const unposted = new Set<string>()

export function setPosted(competitionId: string, posted: boolean): Program {
  if (posted) unposted.delete(competitionId)
  else unposted.add(competitionId)
  return programOf(competitionId)
}

export function removeAll(competitionId: string): Program {
  if (slotsOf(competitionId).length === 0) throw new Error('There is no program to remove.')
  slots.set(competitionId, [])
  return programOf(competitionId)
}

export function removeSlot(slotId: string): Program {
  const { competitionId, list, slot } = find(slotId)
  leave(list, slot)
  list.splice(list.indexOf(slot), 1)
  return programOf(competitionId)
}
