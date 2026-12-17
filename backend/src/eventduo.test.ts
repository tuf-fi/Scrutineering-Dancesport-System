import type { Competition, Event } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// An event can be a duo: two dancers like a couple, but kept and shown as a duo

let app: TestApp
let admin = ''
let competitionId = ''

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  competitionId = (await app.ok<Competition[]>('getCompetitions', [], admin))[0]!.id
})
afterAll(() => app.close())

describe('duo event', () => {
  const input = { number: 778, ageGroup: 'junior_1', class: 'D', discipline: 'latin', dances: ['samba'] }

  it('is kept as a duo, and switching type is shown back', async () => {
    const made = await app.ok<Event>('saveEvent', [competitionId, { ...input, isSolo: false, isDuo: true }], admin)
    expect(made.isSolo).toBe(false)
    expect(made.isDuo).toBe(true)
    const couple = await app.ok<Event>('saveEvent', [competitionId, { ...input, isSolo: false }, made.id], admin)
    expect(couple.isDuo).toBeUndefined()
    const solo = await app.ok<Event>('saveEvent', [competitionId, { ...input, isSolo: true, isDuo: true }, made.id], admin)
    expect(solo.isSolo).toBe(true)
    expect(solo.isDuo).toBeUndefined()
  })
})
