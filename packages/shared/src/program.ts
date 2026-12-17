import type { Checked } from './catalog.ts'
import { ProgramStatus, RoundType } from './enums.ts'

export const PROGRAM_START = /^([01]\d|2[0-3]):[0-5]\d$/

// The clock time "plusMinutes" after a start given as "HH:MM"; wraps past midnight
export function clockTime(start: string, plusMinutes: number): string {
  const [h, m] = start.split(':').map(Number) as [number, number]
  const total = (h * 60 + m + plusMinutes) % (24 * 60)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

// The sequence number each line shows: lines danced together share the number of the first
export function programNumbers(together: boolean[]): number[] {
  let n = 0
  return together.map((t) => (t && n > 0 ? n : ++n))
}

// Each line's status from the state of its round: null for a break or the awarding, which have no round.
// A break is over once a later round has started, and the first line still to come after the current one is next.
// Lines flagged together are one step: they share a status, and only the first of them can be next.
export function programStatuses(rounds: Array<ProgramStatus | null>, together: boolean[] = []): ProgramStatus[] {
  if (together.some(Boolean)) {
    const groups: number[][] = []
    rounds.forEach((_, i) => (together[i] && groups.length > 0 ? groups.at(-1)!.push(i) : groups.push([i])))
    const merged = groups.map((g) => {
      const states = g.map((i) => rounds[i]!)
      const done = states.filter((s) => s === ProgramStatus.Completed).length
      if (states.length === 1) return states[0]!
      if (states.includes(ProgramStatus.Current) || (done > 0 && done < states.length)) return ProgramStatus.Current
      return done === states.length ? ProgramStatus.Completed : ProgramStatus.Upcoming
    })
    const merged2 = programStatuses(merged)
    return groups.flatMap((g, k) => g.map(() => merged2[k]!))
  }
  let lastDone = -1
  rounds.forEach((s, i) => {
    if (s === ProgramStatus.Completed || s === ProgramStatus.Current) lastDone = i
  })
  const status = rounds.map((s, i) => s ?? (i < lastDone ? ProgramStatus.Completed : ProgramStatus.Upcoming))
  const next = status.findIndex((s, i) => s === ProgramStatus.Upcoming && i > status.indexOf(ProgramStatus.Current))
  if (next >= 0) status[next] = ProgramStatus.Next
  return status
}

// ---- The rounds of an event ----

// How many couples a round recalls; null for the final
export interface RoundPlanInput {
  type: RoundType
  recall: number | null
}

// The numbered rounds come first; most events need only the first two
export const NUMBERED_ROUNDS: RoundType[] = [RoundType.Round1, RoundType.Round2, RoundType.Round3, RoundType.Round4, RoundType.Round5, RoundType.Round6, RoundType.Round7, RoundType.Round8]
export const ROUND_ORDER: RoundType[] = [...NUMBERED_ROUNDS, RoundType.QuarterFinal, RoundType.SemiFinal, RoundType.Final]

// How many numbered rounds to offer on screen: two, or as many as are in use
export const numberedIn = (types: RoundType[]) => Math.max(2, ...types.map((t) => NUMBERED_ROUNDS.indexOf(t) + 1))
export const roundColumns = (numbered: number): RoundType[] => ROUND_ORDER.filter((t) => NUMBERED_ROUNDS.indexOf(t) < numbered)

// From this many entries up (until the next row), an event is danced in these rounds
export interface AdvancementRule {
  from: number
  rounds: RoundPlanInput[]
}

const FINAL: RoundPlanInput = { type: RoundType.Final, recall: null }
const SEMI = (recall: number): RoundPlanInput => ({ type: RoundType.SemiFinal, recall })

// Used until the scrutineer saves a table: up to 7 couples dance one final; 15 to 16 recall 9 to the semi-final
export const DEFAULT_ADVANCEMENT: AdvancementRule[] = [
  { from: 1, rounds: [FINAL] },
  { from: 8, rounds: [SEMI(6), FINAL] },
  { from: 15, rounds: [{ type: RoundType.Round1, recall: 9 }, SEMI(6), FINAL] },
  { from: 17, rounds: [{ type: RoundType.Round1, recall: 12 }, SEMI(6), FINAL] },
  { from: 25, rounds: [{ type: RoundType.Round1, recall: 24 }, { type: RoundType.Round2, recall: 12 }, SEMI(6), FINAL] },
]

// The rounds an event with this many entries starts with
export function planForEntries(rules: AdvancementRule[], entryCount: number): RoundPlanInput[] {
  const row = [...rules].reverse().find((r) => entryCount >= r.from) ?? rules[0] ?? DEFAULT_ADVANCEMENT[0]!
  return row.rounds.map((r) => ({ ...r }))
}

// The scrutineer's table: rows start at 1 and rise, each a valid round plan whose first round recalls fewer than the row's entries
export function checkAdvancementRules(input: unknown): Checked<AdvancementRule[]> {
  if (!Array.isArray(input) || input.length === 0) return { error: 'Add at least one row.', status: 400 }
  const rules: AdvancementRule[] = []
  let before = 0
  for (const item of input as Array<Partial<AdvancementRule>>) {
    const from = item?.from
    if (!Number.isInteger(from) || (from as number) < 1 || (from as number) > 500) return { error: 'Entries start at a whole number from 1.', status: 400 }
    if (rules.length === 0 && from !== 1) return { error: 'The first row starts at 1 entry.', status: 400 }
    if ((from as number) <= before) return { error: 'Each row starts at more entries than the one before.', status: 400 }
    const plan = checkRoundPlan(item.rounds)
    if ('error' in plan) return plan
    const first = plan.values[0]!.recall
    if (first !== null && first >= (from as number)) return { error: `A row from ${from} entries cannot recall ${first} in its first round.`, status: 400 }
    before = from as number
    rules.push({ from: from as number, rounds: plan.values })
  }
  return { values: rules }
}

// The secretariat or the scrutineer chooses the rounds: in order, ending with the final, each recalling fewer couples
export function checkRoundPlan(input: unknown): Checked<RoundPlanInput[]> {
  if (!Array.isArray(input) || input.length === 0) return { error: 'Choose at least one round.', status: 400 }
  const plan: RoundPlanInput[] = []
  let last = -1
  let before = Infinity
  for (const item of input as Array<Partial<RoundPlanInput>>) {
    const at = ROUND_ORDER.indexOf(item?.type as RoundType)
    if (at < 0) return { error: 'Choose a valid round.', status: 400 }
    if (at <= last) return { error: 'Rounds come in order, each one once: Round 1, Round 2 and so on, Quarter-final, Semi-final, Final.', status: 400 }
    last = at
    if (item.type === RoundType.Final) {
      plan.push({ type: RoundType.Final, recall: null })
      continue
    }
    const recall = item.recall
    if (!Number.isInteger(recall) || (recall as number) < 1 || (recall as number) > 500) return { error: 'Couples recalled is a whole number from 1.', status: 400 }
    if ((recall as number) >= before) return { error: 'Each round recalls fewer couples than the one before.', status: 400 }
    before = recall as number
    plan.push({ type: item.type as RoundType, recall: recall as number })
  }
  if (plan[plan.length - 1]!.type !== RoundType.Final) return { error: 'The last round is the final.', status: 400 }
  return { values: plan }
}
