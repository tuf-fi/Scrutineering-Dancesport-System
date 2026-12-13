import { syllabusFor, type Competition, type Event } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// An event can carry its own syllabus; without one there is no syllabus box

let app: TestApp
let admin = ''
let competitionId = ''

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  competitionId = (await app.ok<Competition[]>('getCompetitions', [], admin))[0]!.id
})
afterAll(() => app.close())

describe('event syllabus', () => {
  it('is kept with the event, trimmed, and cleared when emptied', async () => {
    const input = { number: 777, ageGroup: 'junior_1', class: 'D', discipline: 'latin', dances: ['samba'], isSolo: false }
    const made = await app.ok<Event>('saveEvent', [competitionId, { ...input, syllabus: '  Bronze figures only  ' }], admin)
    expect(made.syllabus).toBe('Bronze figures only')
    const cleared = await app.ok<Event>('saveEvent', [competitionId, { ...input, syllabus: '' }, made.id], admin)
    expect(cleared.syllabus).toBeUndefined()
  })

  it('keeps the Chief of Adjudicator as typed text on the event report', async () => {
    const input = { number: 778, ageGroup: 'junior_1', class: 'D', discipline: 'latin', dances: ['samba'], isSolo: false }
    const made = await app.ok<Event>('saveEvent', [competitionId, { ...input, chiefOfAdjudicator: '  Ana Reyes ' }], admin)
    expect(made.chiefOfAdjudicator).toBe('Ana Reyes')
    const kept = await app.ok<Event>('saveEvent', [competitionId, input, made.id], admin)
    expect(kept.chiefOfAdjudicator).toBe('Ana Reyes')
  })

  it('offers the chairperson account names for the Chief of Adjudicator', async () => {
    const names = await app.ok<string[]>('getChiefOfAdjudicatorChoices', [], admin)
    expect(Array.isArray(names)).toBe(true)
    expect((await app.call('getChiefOfAdjudicatorChoices', [])).status).not.toBe(200)
  })

  it('shows only the text the event has, and nothing otherwise', () => {
    expect(syllabusFor({})).toBe('')
    expect(syllabusFor({ syllabus: '  Own text ' })).toBe('Own text')
  })
})
