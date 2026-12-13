import type { CompetitorRow, Event, EventReport, SheetSignatures } from '@bis/shared'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from './db/schema.ts'
import { keepMissingOfficials } from './services/officials.ts'
import { startTestApp, type TestApp } from './testing.ts'

let app: TestApp
let admin = ''
let eventId = ''
let sender = ''

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  const secretariat = await app.signIn.staff('secretariat')
  const date = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
  const competition = (await app.ok<{ id: string }>('saveCompetition', [{ name: 'Posted Open', date, venue: 'Gym', organizer: 'Org', image: 'data:image/png;base64,iVBORw0KGgo=' }], admin)).id
  eventId = (await app.ok<Event>('saveEvent', [competition, { number: 1, ageGroup: 'adult', class: 'D', discipline: 'latin', dances: ['samba'], isSolo: true }], secretariat)).id
  const team = (await app.ok<{ id: string }>('saveTeam', [{ name: 'Posted Team', contactName: '', contactEmail: '', contactPhone: '' }], secretariat)).id
  const dancer = (await app.ok<CompetitorRow>('createCompetitor', [{ names: ['Posted Dancer'], teamId: team }], secretariat)).id
  sender = (await app.ok<{ user: { id: string } }>('createStaffUser', [{ name: 'Sender Scrutineer', username: 'sender@example.com', role: 'scrutineer', photo: 'data:image/png;base64,iVBORw0KGgo=' }], admin)).user.id
  app.db.insert(t.rounds).values({ id: 'posted-final', eventId, type: 'final', position: 1, recallNumber: null, status: 'published', approvalRequestedBy: sender }).run()
  app.db.insert(t.results).values({ id: 'posted-result', eventId, competitorId: dancer, place: 1, placeFrom: 1, placeTo: 1, stage: 'final', approvedBy: 'staff-chairperson', approvedAt: '2026-10-10T00:00:00.000Z' }).run()
  const adjudicatorId = app.db.select().from(t.adjudicators).all()[0]!.id
  app.db.insert(t.roundAdjudicators).values({ roundId: 'posted-final', adjudicatorId, letter: 'A', name: 'Posted Adjud' }).run()
  app.db.insert(t.marks).values({ id: 'posted-mark', roundId: 'posted-final', adjudicatorId, competitorId: dancer, dance: 'samba', kind: 'placing', placing: 1, submittedAt: '2026-10-10T00:00:00.000Z' }).run()
  keepMissingOfficials(app.db)
})
afterAll(() => app.close())

describe('a posted result', () => {
  it('keeps its officials when their accounts change or go', async () => {
    const report = () => app.ok<EventReport>('getEventReport', [eventId])
    const sheet = () => app.ok<SheetSignatures>('getSheetSignatures', [eventId], admin)
    const before = { scrutineer: (await report()).scrutineer, sheet: await sheet() }
    expect(before.scrutineer).toBe('Sender Scrutineer')
    expect(before.sheet.chairperson?.name).toBeTruthy()

    app.db.update(t.staffUsers).set({ disabled: true }).where(eq(t.staffUsers.role, 'chairperson')).run()
    await app.ok('deleteStaffUser', [sender, true], admin)

    expect((await report()).scrutineer).toBe(before.scrutineer)
    expect(await sheet()).toEqual(before.sheet)
  })

  it('names whoever is picked on the competition, on the report and the sheets alike', async () => {
    const [competition] = app.db.select().from(t.competitions).innerJoin(t.events, eq(t.events.competitionId, t.competitions.id)).where(eq(t.events.id, eventId)).all()
    const { id, name, date, venue, organizer } = competition!.competitions
    await app.ok('saveCompetition', [{ name, date, venue, organizer, scrutineer: 'Picked Scrutineer', chiefOfAdjudicator: 'Picked Chief' }, id], admin)
    expect(await app.ok<EventReport>('getEventReport', [eventId])).toMatchObject({ scrutineer: 'Picked Scrutineer', chiefOfAdjudicator: 'Picked Chief' })
    expect(await app.ok<SheetSignatures>('getSheetSignatures', [eventId], admin)).toEqual({ scrutineer: { name: 'Picked Scrutineer', signature: null }, chairperson: { name: 'Picked Chief', signature: null } })
  })
})
