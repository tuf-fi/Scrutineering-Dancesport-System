import type { RecallTable } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// The chairperson approves a round, and can take a couple out of the recall or put one in first
let app: TestApp
let scrutineer: string
let chairperson: string
let secretariat: string
const ROUND = 'comp-sorsogon-2026:e11:round_2'

const table = () => app.ok<RecallTable>('getRecallTable', [ROUND], scrutineer)
const heatsOfNext = () =>
  (app.sqlite.prepare("SELECT hc.competitor_id AS id FROM heat_competitors hc JOIN heats h ON h.id = hc.heat_id JOIN rounds r ON r.id = h.round_id WHERE r.event_id = 'comp-sorsogon-2026:e11' AND r.position = (SELECT position + 1 FROM rounds WHERE id = ?)").all(ROUND) as Array<{ id: string }>).map((r) => r.id)

beforeAll(async () => {
  app = await startTestApp()
  scrutineer = await app.signIn.staff('scrutineer')
  chairperson = await app.signIn.staff('chairperson')
  secretariat = await app.signIn.staff('secretariat')
})
afterAll(() => app.close())

describe('approving a round', () => {
  it('is for the chairperson alone, and the scrutineer only sends the round over', async () => {
    expect((await app.call('approveRound', [ROUND], scrutineer)).status).toBe(403)
    expect((await app.call('approveRound', [ROUND], secretariat)).status).toBe(403)
    expect((await app.call('requestRoundApproval', [ROUND], secretariat)).status).toBe(403)
    // Not every adjudicator has submitted yet
    expect((await app.call('requestRoundApproval', [ROUND], scrutineer)).status).toBe(409)
    expect((await app.call('setRecallOverride', [ROUND, 'x', 'remove', 'Two votes only'], chairperson)).status).toBe(409)
  })

  it('records that the scrutineer sent it', async () => {
    app.sqlite.prepare("UPDATE rounds SET status = 'review' WHERE id = ?").run(ROUND)
    await app.ok('requestRoundApproval', [ROUND], scrutineer)
    const rows = await app.ok<Array<{ roundId: string; approvalRequested?: boolean }>>('getCompetitionRounds', ['comp-sorsogon-2026'], scrutineer)
    expect(rows.find((r) => r.roundId === ROUND)?.approvalRequested).toBe(true)
  })
})

describe('changing who is recalled', () => {
  it('is only for the chairperson, and needs a reason', async () => {
    const t = await table()
    const first = t.rows.find((r) => r.outcome === 'recalled')!
    expect((await app.call('setRecallOverride', [ROUND, first.competitorId, 'remove', 'Two votes only'], scrutineer)).status).toBe(403)
    expect((await app.call('setRecallOverride', [ROUND, first.competitorId, 'remove', ''], chairperson)).status).toBe(400)
  })

  it('takes a recalled couple out, shows why and lowers the count', async () => {
    const before = await table()
    const lowest = [...before.rows].reverse().find((r) => r.outcome === 'recalled')!
    await app.ok('setRecallOverride', [ROUND, lowest.competitorId, 'remove', 'Two votes only'], chairperson)
    const after = await table()
    expect(after.recalled).toBe(before.recalled - 1)
    expect(after.rows.find((r) => r.competitorId === lowest.competitorId)).toMatchObject({ outcome: 'out', override: { action: 'remove', reason: 'Two votes only' } })
    // A couple who was never recalled cannot be removed, and a recalled one cannot be added
    const out = before.rows.find((r) => r.outcome === 'out')!
    expect((await app.call('setRecallOverride', [ROUND, out.competitorId, 'remove', 'Not there'], chairperson)).status).toBe(409)
    expect((await app.call('setRecallOverride', [ROUND, before.rows[0]!.competitorId, 'add', 'Already in'], chairperson)).status).toBe(409)
  })

  it('refuses to approve while fewer couples go through than the recall number', async () => {
    let t = await table()
    for (const r of t.rows.filter((x) => x.outcome === 'recalled' && !x.override).reverse().slice(0, t.recalled - t.recallNumber + 1)) {
      await app.ok('setRecallOverride', [ROUND, r.competitorId, 'remove', 'Too few votes'], chairperson)
    }
    t = await table()
    expect(t.recalled).toBeLessThan(t.recallNumber)
    const refused = await app.call('approveRound', [ROUND], chairperson)
    expect(refused.status).toBe(409)
    expect(refused.error).toMatch(/At least 12 couples/)
  })

  it('adds the best couple not recalled, clears a change, and approves with exactly that list', async () => {
    let t = await table()
    const add = t.rows.find((r) => r.outcome === 'out' && !r.override)!
    await app.ok('setRecallOverride', [ROUND, add.competitorId, 'add', 'Next highest on votes'], chairperson)
    const cleared = t.rows.find((r) => r.override?.action === 'remove')!
    await app.ok('setRecallOverride', [ROUND, cleared.competitorId, 'clear'], chairperson)
    t = await table()
    expect(t.recalled).toBeGreaterThanOrEqual(t.recallNumber)
    const through = t.rows.filter((r) => r.outcome === 'recalled').map((r) => r.competitorId).sort()

    await app.ok('approveRound', [ROUND], chairperson)
    expect([...heatsOfNext()].sort()).toEqual(through)
    expect(app.sqlite.prepare("SELECT action FROM audit_log WHERE action = 'Added a couple to the recall'").all().length).toBe(1)
    // Decided: the list can no longer change
    expect((await app.call('setRecallOverride', [ROUND, add.competitorId, 'clear'], chairperson)).status).toBe(409)
  })
})
