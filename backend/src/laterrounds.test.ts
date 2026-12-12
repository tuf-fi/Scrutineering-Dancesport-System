import type { MarkSubmission, RoundRow } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// After a round is approved, the rounds that have not started can still change: fewer recalled, or a round dropped

const COMP = 'comp-sorsogon-2026'
let app: TestApp
let scrutineer = ''
let eventId = ''
let recalled = 0

const rounds = async () => (await app.ok<RoundRow[]>('getCompetitionRounds', [COMP], scrutineer)).filter((r) => r.eventId === eventId)
const heatsOf = (roundId: string) => (app.sqlite.prepare('SELECT count(*) AS n FROM heat_competitors hc JOIN heats h ON h.id = hc.heat_id WHERE h.round_id = ?').get(roundId) as { n: number }).n

beforeAll(async () => {
  app = await startTestApp()
  scrutineer = await app.signIn.staff('scrutineer')
  const chairperson = await app.signIn.staff('chairperson')
  const admin = await app.signIn.staff('admin')
  app.sqlite.exec(`
    DELETE FROM tie_decisions; DELETE FROM marks; DELETE FROM submissions; DELETE FROM heat_competitors; DELETE FROM heats;
    DELETE FROM results; DELETE FROM ranking_points; DELETE FROM rounds; UPDATE rounds SET on_floor_at = NULL;
    UPDATE payments SET status = 'paid_at_venue' WHERE status IN ('unpaid', 'for_checking', 'rejected');
  `)
  await app.ok('generatePins', [COMP], admin)
  const biggest = app.sqlite
    .prepare('SELECT e.event_id AS id, count(*) AS n FROM entries e JOIN events ev ON ev.id = e.event_id JOIN competition_competitors c ON c.competitor_id = e.competitor_id AND c.competition_id = ev.competition_id WHERE ev.competition_id = ? AND e.scratched = 0 AND c.back_number IS NOT NULL AND json_array_length(ev.dances) = 1 GROUP BY e.event_id ORDER BY n DESC LIMIT 1')
    .get(COMP) as { id: string; n: number }
  eventId = biggest.id
  recalled = biggest.n - 3
  await app.ok('setEventRounds', [eventId, [{ type: 'quarter_final', recall: recalled }, { type: 'semi_final', recall: 3 }, { type: 'final', recall: null }]], scrutineer)
  const adjudicators = (app.sqlite.prepare('SELECT id FROM adjudicators ORDER BY letter LIMIT 5').all() as Array<{ id: string }>).map((a) => a.id)
  await app.ok('setPanel', [eventId, adjudicators], admin)
  const quarter = (await rounds()).find((r) => r.type === 'quarter_final')!
  await app.ok('startRound', [quarter.roundId], scrutineer)
  for (const id of adjudicators) {
    const pin = (app.sqlite.prepare('SELECT pin FROM adjudicator_pins WHERE competition_id = ? AND adjudicator_id = ?').get(COMP, id) as { pin: string }).pin
    const phone = await app.signIn.adjudicator(pin)
    const state = await app.ok<{ task: { dances: string[]; recallNumber: number | null; competitors: Array<{ id: string; backNumber: number }> } }>('getAdjudicatorState', [], phone)
    const chosen = [...state.task.competitors].sort((a, b) => a.backNumber - b.backNumber).slice(0, state.task.recallNumber ?? undefined).map((c) => c.id)
    await app.ok('submitAdjudicatorMarks', [quarter.roundId, state.task.dances.map((dance) => ({ dance: dance as MarkSubmission['dance'], competitorIds: chosen }))], phone)
  }
  await app.ok('approveRound', [quarter.roundId], chairperson)
})
afterAll(() => app.close())

describe('changing the rounds after one is approved', () => {
  it('lowers the recall of the next round', async () => {
    await app.ok('setEventRounds', [eventId, [{ type: 'quarter_final', recall: recalled }, { type: 'semi_final', recall: 2 }, { type: 'final', recall: null }]], scrutineer)
    expect((await rounds()).find((r) => r.type === 'semi_final')!.recallNumber).toBe(2)
  })

  it('drops the semi-final and keeps its couples for the final', async () => {
    await app.ok('setEventRounds', [eventId, [{ type: 'quarter_final', recall: recalled }, { type: 'final', recall: null }]], scrutineer)
    const list = await rounds()
    expect(list.map((r) => r.type)).toEqual(['quarter_final', 'final'])
    expect(heatsOf(list[1]!.roundId)).toBe(recalled)
  })

  it('does not change a round that has started', async () => {
    const res = await app.call('setEventRounds', [eventId, [{ type: 'quarter_final', recall: recalled - 1 }, { type: 'final', recall: null }]], scrutineer)
    expect(res.status).toBe(409)
  })
})
