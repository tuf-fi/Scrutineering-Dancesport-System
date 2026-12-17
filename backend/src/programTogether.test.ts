import type { Program } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

const COMP = 'comp-sorsogon-2026'
let app: TestApp
let secretariat = ''

const read = () => app.ok<Program>('getProgram', [COMP], secretariat)
const rounds = (p: Program) => p.rows.filter((r) => r.kind === 'round')

beforeAll(async () => {
  app = await startTestApp()
  secretariat = await app.signIn.staff('secretariat')
  app.sqlite.exec(`
    DELETE FROM tie_decisions; DELETE FROM marks; DELETE FROM submissions; DELETE FROM heat_competitors; DELETE FROM heats;
    DELETE FROM results; DELETE FROM ranking_points; DELETE FROM rounds; UPDATE competitions SET date = date('now', '+8 hours');
    DELETE FROM program_slots;
  `)
  await app.ok('generateProgram', [COMP], secretariat)
  await app.ok('setProgramStart', [COMP, '09:00'], secretariat)
})
afterAll(() => app.close())

describe('rounds danced together', () => {
  it('count as one sequence, start together and take one length', async () => {
    const before = await read()
    const [a, b, c] = rounds(before)
    const joined = await app.ok<Program>('updateProgramSlot', [b!.slotId, { together: true }], secretariat)
    const [a2, b2, c2] = rounds(joined)
    expect(b2!.together).toBe(true)
    expect(b2!.number).toBe(a2!.number)
    expect(b2!.startTime).toBe(a2!.startTime)
    expect(a2!.minutes).toBe(Math.max(a!.minutes, b!.minutes))
    expect(b2!.minutes).toBe(a2!.minutes)
    // The line after starts when the group ends, and numbers close up
    expect(c2!.number).toBe(a2!.number + 1)
    expect(c2!.startTime).not.toBe(c!.startTime)
    expect(joined.rows.map((r) => r.sequence)).toEqual(joined.rows.map((_, i) => i + 1))
  })

  it('share a status', async () => {
    const [a, b] = rounds(await read())
    expect(b!.status).toBe(a!.status)
  })

  it('change length together', async () => {
    const [a] = rounds(await read())
    const changed = await app.ok<Program>('updateProgramSlot', [a!.slotId, { minutes: 17 }], secretariat)
    const [a2, b2] = rounds(changed)
    expect([a2!.minutes, b2!.minutes]).toEqual([17, 17])
  })

  it('split when a line is moved away', async () => {
    const [a, b] = rounds(await read())
    const moved = await app.ok<Program>('moveProgramSlotTo', [a!.slotId, 5], secretariat)
    const byId = new Map(moved.rows.map((r) => [r.slotId, r]))
    expect(byId.get(a!.slotId)!.together).toBe(false)
    expect(byId.get(b!.slotId)!.together).toBe(false)
  })

  it('refuse a break', async () => {
    const program = await read()
    const added = await app.ok<Program>('addProgramBreak', [COMP, { kind: 'break', label: 'Lunch', minutes: 30, afterSequence: 1 }], secretariat)
    const lunch = added.rows.find((r) => r.label === 'Lunch')!
    const next = added.rows[lunch.sequence]!
    const refused = await app.call('updateProgramSlot', [next.slotId, { together: true }], secretariat)
    expect(refused.status).toBe(409)
    expect(program.rows.length).toBeLessThan(added.rows.length)
  })
})
