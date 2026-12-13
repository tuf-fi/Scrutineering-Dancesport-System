import type { Competition } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// A finished competition keeps its date, payment, results hold and deadlines; the names and the photo can still be corrected

let app: TestApp
let admin = ''
let finished: Competition

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
  const all = await app.ok<Competition[]>('getCompetitions', [], admin)
  finished = all.find((c) => c.date < today)!
})
afterAll(() => app.close())

const base = () => ({
  name: finished.name, date: finished.date, venue: finished.venue, organizer: finished.organizer,
  entryDeadline: finished.entryDeadline ?? null, feeDeadline: finished.feeDeadline ?? null,
  paymentRequired: finished.paymentRequired, holdResults: finished.holdResults ?? false,
})

describe('a finished competition', () => {
  it('still lets the names be corrected', async () => {
    const saved = await app.ok<Competition>('saveCompetition', [{ ...base(), scrutineer: 'Ana Reyes', chiefOfAdjudicator: 'Ben Cruz', venue: 'New Hall' }, finished.id], admin)
    expect([saved.scrutineer, saved.chiefOfAdjudicator, saved.venue]).toEqual(['Ana Reyes', 'Ben Cruz', 'New Hall'])
  })

  it('keeps its date, payment, results hold and deadlines', async () => {
    const attempts = [
      { date: '2099-01-01' },
      { entryDeadline: '2099-01-01' },
      { feeDeadline: '2099-01-01' },
      { paymentRequired: !finished.paymentRequired },
      { holdResults: !(finished.holdResults ?? false) },
    ]
    for (const change of attempts) {
      expect((await app.call('saveCompetition', [{ ...base(), ...change }, finished.id], admin)).status).toBe(409)
    }
  })
})
