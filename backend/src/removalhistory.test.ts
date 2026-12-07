import type { CompetitorRow, DeleteImpact, Event } from '@bis/shared'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from './db/schema.ts'
import { restoreBackNumbers } from './db/restore-back-numbers.ts'
import { startTestApp, type TestApp } from './testing.ts'

// Removing a dancer, team, coach or athlete keeps what is already on the board, and back numbers belong to a competition

let app: TestApp
let admin = ''
let secretariat = ''
const image = 'data:image/png;base64,iVBORw0KGgo='
const ids = { past: '', next: '', pastEvent: '', nextEvent: '', team: '', other: '', coach: '', dancer: '', second: '' }

const registration = (competitionId: string, competitorId = ids.dancer) =>
  app.db.select().from(t.competitionCompetitors).where(and(eq(t.competitionCompetitors.competitionId, competitionId), eq(t.competitionCompetitors.competitorId, competitorId))).get()

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  secretariat = await app.signIn.staff('secretariat')
  const competition = async (name: string, number: number) => {
    const id = (await app.ok<{ id: string }>('saveCompetition', [{ name, date: new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10), venue: 'Gym', organizer: 'Org', image }], admin)).id
    const event = await app.ok<Event>('saveEvent', [id, { number, ageGroup: 'adult', class: 'D', discipline: 'latin', dances: ['samba'], isSolo: true }], secretariat)
    return [id, event.id] as const
  }
  ;[ids.past, ids.pastEvent] = await competition('Past Open', 1)
  ;[ids.next, ids.nextEvent] = await competition('Next Open', 1)
  ids.team = (await app.ok<{ id: string }>('saveTeam', [{ name: 'Old Team', contactName: '', contactEmail: '', contactPhone: '' }], secretariat)).id
  ids.other = (await app.ok<{ id: string }>('saveTeam', [{ name: 'New Team', contactName: '', contactEmail: '', contactPhone: '' }], secretariat)).id
  ids.coach = (await app.ok<{ id: string }>('saveCoach', [{ name: 'Coach Kept', email: '', phone: '' }], secretariat)).id
  const details = { province: '', coachId: ids.coach, dancers: [], memberYear: null }
  for (const [key, name] of [['dancer', 'Rina Past'], ['second', 'Sol Later']] as const) {
    ids[key] = (await app.ok<CompetitorRow>('createCompetitor', [{ names: [name], teamId: ids.team, details }], secretariat)).id
  }
  for (const eventId of [ids.pastEvent, ids.nextEvent]) app.db.insert(t.entries).values({ id: `en-${eventId}`, eventId, competitorId: ids.dancer }).run()
  app.db.insert(t.entries).values({ id: 'en-second', eventId: ids.nextEvent, competitorId: ids.second }).run()
  await app.ok('setBackNumber', [ids.past, ids.dancer, 7], secretariat)
  app.db.insert(t.rounds).values({ id: 'removal-round', eventId: ids.pastEvent, type: 'final', position: 1, recallNumber: null, status: 'published' }).run()
  app.db.insert(t.results).values({ id: 'removal-result', eventId: ids.pastEvent, competitorId: ids.dancer, place: 1, placeFrom: 1, placeTo: 1, stage: 'final', approvedBy: 'staff-scrutineer', approvedAt: '2026-10-10T00:00:00.000Z' }).run()
})
afterAll(() => app.close())

describe('back numbers', () => {
  it('can go to different dancers in two competitions, but not twice in one', async () => {
    await app.ok('setBackNumber', [ids.next, ids.second, 7], secretariat)
    expect((await app.call('setBackNumber', [ids.next, ids.dancer, 7], secretariat)).error).toMatch(/already taken/)
    expect(await app.ok<number>('assignBackNumbers', [ids.next], secretariat)).toBe(1)
    expect(registration(ids.next)!.backNumber).toBe(1)
    expect(registration(ids.past)!.backNumber).toBe(7)
  })
})

describe('searching by back number', () => {
  it('gets every number held when no competition is asked for', async () => {
    const rows = await app.ok<CompetitorRow[]>('getCompetitorRows', [], secretariat)
    expect(rows.find((c) => c.id === ids.dancer)!.allBackNumbers).toContain(7)
  })
})

describe('back numbers on past results', () => {
  it('are frozen once the dancer has danced, and the row says so', async () => {
    for (const n of [8, null]) expect((await app.call('setBackNumber', [ids.past, ids.dancer, n], secretariat)).error).toMatch(/already danced/)
    const row = (await app.ok<CompetitorRow[]>('getCompetitorRows', [ids.past], secretariat)).find((c) => c.id === ids.dancer)!
    expect(row).toMatchObject({ backNumber: 7, numberFrozen: true })
    expect((await app.ok<CompetitorRow[]>('getCompetitorRows', [ids.next], secretariat)).find((c) => c.id === ids.dancer)!.numberFrozen).toBeUndefined()
  })

  it('can be put back from the audit log when they were changed before the freeze', () => {
    app.db.insert(t.rounds).values({ id: 'restore-round', eventId: ids.pastEvent, type: 'semi_final', position: 0, recallNumber: 6, status: 'published', onFloorAt: '2026-01-01T00:00:00.000Z' }).run()
    app.db.update(t.competitionCompetitors).set({ backNumber: null }).where(and(eq(t.competitionCompetitors.competitionId, ids.past), eq(t.competitionCompetitors.competitorId, ids.dancer))).run()
    app.db.insert(t.auditLog).values({ id: 'restore-log', actorId: 'x', action: 'Set back number', target: 'Rina Past, Past Open', before: { backNumber: 7 }, after: { backNumber: null }, at: '2026-02-01T00:00:00.000Z' }).run()
    expect(restoreBackNumbers(app.sqlite)).toEqual([{ competition: 'Past Open', names: 'Rina Past', current: null, restored: 7 }])
    expect(registration(ids.past)!.backNumber).toBeNull()
    restoreBackNumbers(app.sqlite, true)
    expect(registration(ids.past)!.backNumber).toBe(7)
    expect(restoreBackNumbers(app.sqlite).filter((r) => r.competition === 'Past Open')).toEqual([])
  })

  it('reads changes logged before numbers belonged to a competition, which name only the dancers', () => {
    app.db.update(t.competitionCompetitors).set({ backNumber: null }).where(and(eq(t.competitionCompetitors.competitionId, ids.past), eq(t.competitionCompetitors.competitorId, ids.dancer))).run()
    app.db.update(t.auditLog).set({ target: 'Rina Past', at: '2026-01-15T00:00:00.000Z' }).where(eq(t.auditLog.id, 'restore-log')).run()
    expect(restoreBackNumbers(app.sqlite, true).filter((r) => r.competition === 'Past Open')).toEqual([{ competition: 'Past Open', names: 'Rina Past', current: null, restored: 7 }])
    expect(registration(ids.past)!.backNumber).toBe(7)
  })

  it('lists a past dancer with no number on record, and lets staff fill it in once', async () => {
    app.db.delete(t.auditLog).where(eq(t.auditLog.target, 'Rina Past')).run()
    app.db.update(t.competitionCompetitors).set({ backNumber: null }).where(and(eq(t.competitionCompetitors.competitionId, ids.past), eq(t.competitionCompetitors.competitorId, ids.dancer))).run()
    app.db.delete(t.auditLog).where(and(eq(t.auditLog.action, 'Set back number'), eq(t.auditLog.target, 'Rina Past, Past Open'))).run()
    expect(restoreBackNumbers(app.sqlite).filter((r) => r.competition === 'Past Open')).toMatchObject([{ names: 'Rina Past', current: null, restored: null, skipped: expect.stringMatching(/by hand/) }])
    expect((await app.ok<CompetitorRow[]>('getCompetitorRows', [ids.past], secretariat)).find((c) => c.id === ids.dancer)!.numberFrozen).toBeUndefined()
    await app.ok('setBackNumber', [ids.past, ids.dancer, 7], secretariat)
    expect((await app.call('setBackNumber', [ids.past, ids.dancer, null], secretariat)).error).toMatch(/already danced/)
  })
})

describe('what is already danced stays', () => {
  it('keeps the team of a started competition when the dancer moves', async () => {
    await app.ok('updateCompetitor', [ids.dancer, { names: ['Rina Past'], teamId: ids.other }], secretariat)
    expect(registration(ids.past)!.teamName).toBe('Old Team')
    expect(registration(ids.next)!.teamName).toBe('New Team')
  })

  it('retires a team with history, keeps its name on past results and frees it', async () => {
    await app.ok('deleteTeam', [ids.team, true], secretariat)
    expect(app.db.select().from(t.teams).where(eq(t.teams.id, ids.team)).get()!.retiredAt).not.toBeNull()
    expect(registration(ids.past)!.teamName).toBe('Old Team')
    expect((await app.ok<Array<{ id: string }>>('getTeams', [], secretariat)).some((x) => x.id === ids.team)).toBe(false)
    expect((await app.call('createLateEntry', [{ competitorId: ids.second, eventId: ids.pastEvent, paidInCash: true }], secretariat)).error).toMatch(/no current team/)
    await app.ok('saveTeam', [{ name: 'Old Team', contactName: '', contactEmail: '', contactPhone: '' }], secretariat)
  })

  it('retires a coach with history and takes them off dancers', async () => {
    await app.ok('deleteCoach', [ids.coach, true], secretariat)
    expect(registration(ids.past)!.coachName).toBe('Coach Kept')
    expect(registration(ids.next, ids.second)!.coachName).toBe('')
    expect((await app.ok<Array<{ id: string }>>('getCoaches', [], secretariat)).some((x) => x.id === ids.coach)).toBe(false)
  })

  it('retires a dancer: results stay, and only unstarted entries go', async () => {
    const impact = await app.ok<DeleteImpact>('getDeleteImpact', ['competitor', ids.dancer], secretariat)
    expect(impact.items.map((i) => i.label)).toEqual(['Dancers and couples', 'Stays in past results', 'Taken off these events'])
    await app.ok('deleteCompetitor', [ids.dancer, true], secretariat)
    expect(app.db.select().from(t.results).where(eq(t.results.id, 'removal-result')).get()).toBeDefined()
    expect(app.db.select().from(t.entries).where(eq(t.entries.competitorId, ids.dancer)).all().map((e) => e.eventId)).toEqual([ids.pastEvent])
    expect(registration(ids.past)!.backNumber).toBe(7)
    expect(registration(ids.next)).toBeUndefined()
    expect((await app.ok<CompetitorRow[]>('getCompetitorRows', [], secretariat)).some((c) => c.id === ids.dancer)).toBe(false)
    expect((await app.ok<CompetitorRow[]>('getCompetitorRows', [ids.past], secretariat)).find((c) => c.id === ids.dancer)).toMatchObject({ backNumber: 7, teamName: 'Old Team', retired: true })
  })
})

describe('an athlete account', () => {
  const account = { name: 'Paid Person', email: 'paid.person@example.com' }

  it('with a membership is retired: no sign-in, and the email is free', async () => {
    app.db.insert(t.athletes).values({ id: 'ath-paid', name: account.name, email: account.email, passwordHash: 'x', membershipId: 'A-09999' }).run()
    await app.ok('deleteAthlete', ['ath-paid', true], secretariat)
    expect(app.db.select().from(t.athletes).where(eq(t.athletes.id, 'ath-paid')).get()!.retiredAt).not.toBeNull()
    app.db.insert(t.athletes).values({ id: 'ath-again', name: 'Again', email: account.email, passwordHash: 'x' }).run()
  })
})
