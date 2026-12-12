import type { Excuse, LivePick, RecallTable } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// The chairperson excuses a number from an event, and can take the excuse back while the round is open
let app: TestApp
let scrutineer: string
let chairperson: string
const EVENT = 'comp-sorsogon-2026:e11'
const ROUND = `${EVENT}:round_2`

const table = () => app.ok<RecallTable>('getRecallTable', [ROUND], scrutineer)
const task = () => app.ok<{ competitors: Array<{ id: string }> }>('getMarkingTask', [ROUND], scrutineer)
const excused = () => app.ok<Excuse[]>('getExcuses', [EVENT], scrutineer)

beforeAll(async () => {
  app = await startTestApp()
  scrutineer = await app.signIn.staff('scrutineer')
  chairperson = await app.signIn.staff('chairperson')
})
afterAll(() => app.close())

describe('excusing a number', () => {
  it('is only for the chairperson, and needs a reason', async () => {
    const who = (await task()).competitors[0]!.id
    expect((await app.call('excuseCompetitor', [EVENT, who, 'Cannot come'], scrutineer)).status).toBe(403)
    expect((await app.call('revokeExcuse', [EVENT, who], scrutineer)).status).toBe(403)
    expect((await app.call('excuseCompetitor', [EVENT, who, ''], chairperson)).status).toBe(400)
    expect((await app.call('excuseCompetitor', [EVENT, 'nobody', 'Cannot come'], chairperson)).status).toBe(404)
  })

  it('takes the number out of the phones and the recall, and keeps who and why', async () => {
    const before = await table()
    const who = before.rows.find((r) => r.outcome === 'recalled')!
    await app.ok('excuseCompetitor', [EVENT, who.competitorId, 'Injured on the way'], chairperson)

    expect((await task()).competitors.map((c) => c.id)).not.toContain(who.competitorId)
    const after = await table()
    expect(after.rows.map((r) => r.competitorId)).not.toContain(who.competitorId)
    expect(after.rows).toHaveLength(before.rows.length - 1)
    expect(after.rows.filter((r) => r.outcome === 'recalled').length).toBeGreaterThanOrEqual(after.recallNumber)
    expect(await excused()).toMatchObject([{ competitorId: who.competitorId, backNumber: who.backNumber, reason: 'Injured on the way' }])
    expect((await app.call('excuseCompetitor', [EVENT, who.competitorId, 'Again'], chairperson)).status).toBe(409)
  })

  it('puts the number back with its marks when the excuse is revoked', async () => {
    const [one] = await excused()
    await app.ok('revokeExcuse', [EVENT, one!.competitorId], chairperson)
    expect(await excused()).toEqual([])
    expect((await task()).competitors.map((c) => c.id)).toContain(one!.competitorId)
    expect((await table()).rows.map((r) => r.competitorId)).toContain(one!.competitorId)
    expect((await app.call('revokeExcuse', [EVENT, one!.competitorId], chairperson)).status).toBe(404)
  })

  it('refuses an excuse that would leave too few couples to recall', async () => {
    const ids = (await task()).competitors.map((c) => c.id)
    const recall = (await table()).recallNumber
    for (const id of ids.slice(0, ids.length - recall - 1)) await app.ok('excuseCompetitor', [EVENT, id, 'Cannot come'], chairperson)
    const refused = await app.call('excuseCompetitor', [EVENT, ids[ids.length - 1]!, 'Cannot come'], chairperson)
    expect(refused.status).toBe(409)
    expect(refused.error).toMatch(/could no longer recall/)
    for (const e of await excused()) await app.ok('revokeExcuse', [EVENT, e.competitorId], chairperson)
  })

  it('leaves the number out of the next round, and cannot be taken back after the round is approved', async () => {
    app.sqlite.prepare("UPDATE rounds SET status = 'review' WHERE id = ?").run(ROUND)
    const who = (await table()).rows.find((r) => r.outcome === 'recalled')!
    await app.ok('excuseCompetitor', [EVENT, who.competitorId, 'Went home ill'], chairperson)
    await app.ok('approveRound', [ROUND], chairperson)
    const next = app.sqlite.prepare("SELECT hc.competitor_id AS id FROM heat_competitors hc JOIN heats h ON h.id = hc.heat_id JOIN rounds r ON r.id = h.round_id WHERE r.event_id = ? AND r.position = (SELECT position + 1 FROM rounds WHERE id = ?)").all(EVENT, ROUND) as Array<{ id: string }>
    expect(next.length).toBeGreaterThan(0)
    expect(next.map((r) => r.id)).not.toContain(who.competitorId)
    const refused = await app.call('revokeExcuse', [EVENT, who.competitorId], chairperson)
    expect(refused.status).toBe(409)
    expect(refused.error).toMatch(/already approved/)
  })
})

describe('seeing what the adjudicators are marking', () => {
  it('shows the sent marks, and what a phone has picked so far, to the scrutineer and chairperson only', async () => {
    const round = 'comp-sorsogon-2026:e11:round_2'
    app.sqlite.prepare("UPDATE rounds SET status = 'marking' WHERE id = ?").run(round)
    const panel = app.sqlite.prepare('SELECT adjudicator_id AS id FROM panel_members WHERE panel_id = (SELECT id FROM panels WHERE event_id = ?)').all('comp-sorsogon-2026:e11') as Array<{ id: string }>
    const marked = new Set((app.sqlite.prepare('SELECT DISTINCT adjudicator_id AS id FROM marks WHERE round_id = ?').all(round) as Array<{ id: string }>).map((r) => r.id))
    const waiting = panel.find((p) => !marked.has(p.id))!
    const field = (await task()).competitors.slice(0, 2)
    app.hub.setPicks(waiting.id, round, { cha_cha_cha: field.map((c) => c.id), samba: ['not-in-this-round'] })

    const picks = await app.ok<LivePick[]>('getLivePicks', [round], chairperson)
    expect(picks.find((p) => p.adjudicatorId === waiting.id)).toMatchObject({ state: 'marking', dances: [{ dance: 'cha_cha_cha', numbers: expect.any(Array) }] })
    expect(picks.find((p) => p.adjudicatorId === waiting.id)!.dances[0]!.numbers).toHaveLength(2)
    expect(picks.filter((p) => p.state === 'submitted').length).toBe(marked.size)
    expect(await app.ok<LivePick[]>('getLivePicks', [round], scrutineer)).toHaveLength(panel.length)
    expect((await app.call('getLivePicks', [round], await app.signIn.staff('secretariat'))).status).toBe(403)
    expect((await app.call('getLivePicks', [round], await app.signIn.staff('compere'))).status).toBe(403)

    // Picks left over from another round are not shown
    app.hub.setPicks(waiting.id, 'another-round', { cha_cha_cha: field.map((c) => c.id) })
    expect((await app.ok<LivePick[]>('getLivePicks', [round], chairperson)).find((p) => p.adjudicatorId === waiting.id)!.state).toBe('none')
  })
})
