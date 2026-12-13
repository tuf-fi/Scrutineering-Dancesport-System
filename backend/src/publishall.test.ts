import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// The admin can publish every approved final of a competition at once; earlier rounds only when asked

let app: TestApp
let admin = ''
let scrutineer = ''
let competitionId = ''

const status = (type: 'final' | 'other') =>
  app.sqlite
    .prepare(`SELECT r.status s, count(*) n FROM rounds r JOIN events e ON e.id = r.event_id WHERE e.competition_id = ? AND (r.recall_number IS NULL) = ? GROUP BY r.status`)
    .all(competitionId, type === 'final' ? 1 : 0) as Array<{ s: string; n: number }>

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  scrutineer = await app.signIn.staff('scrutineer')
  competitionId = (app.sqlite.prepare(`SELECT e.competition_id c FROM rounds r JOIN events e ON e.id = r.event_id GROUP BY e.competition_id ORDER BY count(*) DESC LIMIT 1`).get() as { c: string }).c
  app.sqlite.prepare(`UPDATE rounds SET status = 'approved' WHERE event_id IN (SELECT id FROM events WHERE competition_id = ?)`).run(competitionId)
})
afterAll(() => app.close())

describe('publishing every approved round of a competition', () => {
  it('is for the admin only', async () => {
    expect((await app.call('publishRounds', [competitionId], scrutineer)).status).toBe(403)
  })

  it('works the standings points of a published final out again', async () => {
    const points = () => (app.sqlite.prepare('SELECT count(*) n FROM ranking_points WHERE competition_id = ?').get(competitionId) as { n: number }).n
    const had = points()
    expect(had).toBeGreaterThan(0)
    app.sqlite.prepare('DELETE FROM ranking_points WHERE competition_id = ?').run(competitionId)
    await app.ok('publishRounds', [competitionId], admin)
    expect(points()).toBe(had)
    // Back to approved for the next test
    app.sqlite.prepare(`UPDATE rounds SET status = 'approved' WHERE event_id IN (SELECT id FROM events WHERE competition_id = ?)`).run(competitionId)
  })

  it('publishes the approved finals and leaves the earlier rounds', async () => {
    const finals = status('final').reduce((n, r) => n + r.n, 0)
    expect(finals).toBeGreaterThan(0)
    expect(status('other').length).toBeGreaterThan(0)
    const result = await app.ok<{ published: number }>('publishRounds', [competitionId], admin)
    expect(result.published).toBe(finals)
    expect(status('final')).toEqual([{ s: 'published', n: finals }])
    for (const r of status('other')) expect(r.s).toBe('approved')
  })

  it('publishes the earlier rounds too when asked, and has nothing left after that', async () => {
    const earlier = status('other').reduce((n, r) => n + r.n, 0)
    expect((await app.ok<{ published: number }>('publishRounds', [competitionId, true], admin)).published).toBe(earlier)
    expect((await app.ok<{ published: number }>('publishRounds', [competitionId, true], admin)).published).toBe(0)
  })
})
