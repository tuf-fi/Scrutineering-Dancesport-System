import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDatabase } from './db/client.ts'
import { runMigrations } from './db/migrate.ts'
import { seedSampleData } from './db/seed.ts'
import { recomputeMissingPoints } from './services/ranking.ts'

// Results approved before their points were stored (or before the event counted for the rankings) are given their points at start-up

const { db, sqlite } = openDatabase(':memory:')
const count = (sql: string, ...args: unknown[]) => (sqlite.prepare(sql).get(...args) as { n: number }).n

beforeAll(() => {
  runMigrations(db)
  seedSampleData(db)
})
afterAll(() => sqlite.close())

describe('standings that were left behind', () => {
  it('are worked out again for events that have results but no stored points', () => {
    const before = count('SELECT count(*) n FROM ranking_points')
    expect(before).toBeGreaterThan(0)
    sqlite.prepare('DELETE FROM ranking_points').run()
    expect(recomputeMissingPoints(db)).toBeGreaterThan(0)
    expect(count('SELECT count(*) n FROM ranking_points')).toBe(before)
  })

  it('leave an event alone that does not count towards the rankings, and do nothing twice', () => {
    const event = sqlite.prepare('SELECT event_id e FROM ranking_points LIMIT 1').get() as { e: string }
    sqlite.prepare('DELETE FROM ranking_points WHERE event_id = ?').run(event.e)
    sqlite.prepare('UPDATE events SET uses_points = 0 WHERE id = ?').run(event.e)
    recomputeMissingPoints(db)
    expect(count('SELECT count(*) n FROM ranking_points WHERE event_id = ?', event.e)).toBe(0)
    expect(recomputeMissingPoints(db)).toBe(0)
  })
})
