import type { Adjudicator, Competition, DeleteImpact, Event } from '@bis/shared'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from './db/schema.ts'
import { exportDay, importDay } from './db/dayPackage.ts'
import { freezeRound, roundAdjudicatorIds, roundIdentities } from './services/shared.ts'
import { startTestApp, type TestApp } from './testing.ts'

// An adjudicator who is deleted after marking is retired: the results keep their letter, name and marks, and the letter is free again

let app: TestApp
let admin = ''
let competitionId = ''
let marker: Adjudicator
let other: Adjudicator
const photo = 'data:image/png;base64,iVBORw0KGgo='

beforeAll(async () => {
  app = await startTestApp()
  admin = await app.signIn.staff('admin')
  const secretariat = await app.signIn.staff('secretariat')
  competitionId = (await app.ok<Competition[]>('getCompetitions', [], admin))[0]!.id
  const event = await app.ok<Event>('saveEvent', [competitionId, { number: 951, ageGroup: 'adult', class: 'D', discipline: 'latin', dances: ['samba'], isSolo: false }], secretariat)
  const all = await app.ok<Adjudicator[]>('getAdjudicators', [], admin)
  marker = all[0]!
  other = all[1]!
  await app.ok('setPanel', [event.id, [marker.id, other.id]], admin)
  const competitor = app.db.select().from(t.competitors).get()!
  app.db.insert(t.rounds).values({ id: 'hist-round', eventId: event.id, type: 'final', position: 1, recallNumber: null, status: 'published' }).run()
  app.db.insert(t.marks).values({ id: 'hist-mark', roundId: 'hist-round', adjudicatorId: marker.id, competitorId: competitor.id, dance: 'samba', kind: 'placing', placing: 1, submittedAt: 'now' }).run()
  app.db.insert(t.submissions).values({ roundId: 'hist-round', adjudicatorId: marker.id, submittedAt: 'now' }).run()
  for (const a of [marker, other]) app.db.insert(t.roundAdjudicators).values({ roundId: 'hist-round', adjudicatorId: a.id, letter: a.letter, name: a.name }).run()
})
afterAll(() => app.close())

describe('deleting an adjudicator who marked', () => {
  it('says the past results stay as they are', async () => {
    const impact = await app.ok<DeleteImpact>('getDeleteImpact', ['adjudicator', marker.id], admin)
    expect(impact.items.map((i) => i.label)).toContain('Stays in past results')
  })

  it('retires them: marks, sheets and the round list stay, and the letter is free for someone new', async () => {
    await app.ok('deleteAdjudicator', [marker.id, true], admin)
    const row = app.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, marker.id)).get()!
    expect(row.retiredAt).not.toBeNull()
    expect(app.db.select().from(t.marks).where(eq(t.marks.id, 'hist-mark')).get()).toBeDefined()
    expect(app.db.select().from(t.submissions).where(eq(t.submissions.roundId, 'hist-round')).all()).toHaveLength(1)

    const fresh = await app.ok<Adjudicator>('createAdjudicator', [{ name: 'New Person', letter: marker.letter, photo }], admin)
    expect(fresh.letter).toBe(marker.letter)

    const round = app.db.select().from(t.rounds).where(eq(t.rounds.id, 'hist-round')).get()!
    const ctx = { db: app.db } as never
    expect(roundAdjudicatorIds(ctx, round).sort()).toEqual([marker.id, other.id].sort())
    expect(roundIdentities(ctx, round).get(marker.id)).toEqual({ letter: marker.letter, name: marker.name })
  })

  it('lists the retired one as retired and refuses a second delete', async () => {
    const list = await app.ok<Adjudicator[]>('getAdjudicators', [], admin)
    expect(list.find((a) => a.id === marker.id)?.retired).toBe(true)
    expect((await app.call('deleteAdjudicator', [marker.id, true], admin)).status).toBe(404)
  })

  it('keeps them off new panels', async () => {
    const event = app.db.select().from(t.events).where(eq(t.events.number, 951)).get()!
    app.db.update(t.rounds).set({ status: 'pending' }).where(eq(t.rounds.id, 'hist-round')).run()
    expect((await app.call('setPanel', [event.id, [marker.id]], admin)).error).toMatch(/at least one adjudicator/)
  })

  it('hard deletes an adjudicator with no history', async () => {
    const free = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].find((l) => !app.db.select().from(t.adjudicators).where(eq(t.adjudicators.letter, l)).all().some((a) => !a.retiredAt))!
    const clean = await app.ok<Adjudicator>('createAdjudicator', [{ name: 'No History', letter: free, photo }], admin)
    await app.ok('deleteAdjudicator', [clean.id, true], admin)
    expect(app.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, clean.id)).get()).toBeUndefined()
  })

  it('exports the history and refuses a venue letter that someone else holds online', () => {
    const pkg = exportDay(app.sqlite, competitionId)
    expect(pkg.replaced.round_adjudicators?.length).toBeGreaterThan(0)
    const clash = { ...pkg, added: { ...pkg.added, adjudicators: [{ id: 'venue-adj', name: 'Venue Person', letter: other.letter, photo: null, session_version: 0, retired_at: null }] } }
    expect(() => importDay(app.sqlite, clash, { dryRun: true })).toThrow(/already .* online/)
  })

  it('freezes who marks a round when it starts, and lets go when it is taken off the floor', async () => {
    const event = app.db.select().from(t.events).where(eq(t.events.number, 951)).get()!
    app.db.insert(t.rounds).values({ id: 'hist-freeze', eventId: event.id, type: 'semi_final', position: 0, recallNumber: 6, status: 'pending' }).run()
    const round = app.db.select().from(t.rounds).where(eq(t.rounds.id, 'hist-freeze')).get()!
    const ctx = { db: app.db } as never
    const before = roundAdjudicatorIds(ctx, round).sort()
    freezeRound(ctx, round)
    const added = await app.ok<Adjudicator>('createAdjudicator', [{ name: 'Late Person', letter: marker.letter, photo }], admin).catch(() => null)
    app.db.insert(t.panelMembers).values({ panelId: app.db.select().from(t.panels).where(eq(t.panels.eventId, event.id)).get()!.id, adjudicatorId: added?.id ?? other.id }).onConflictDoNothing().run()
    expect(roundAdjudicatorIds(ctx, round).sort()).toEqual(before)
    freezeRound(ctx, round, true)
    expect(app.db.select().from(t.roundAdjudicators).where(eq(t.roundAdjudicators.roundId, 'hist-freeze')).all()).toHaveLength(0)
  })
})

describe('changing a letter', () => {
  it('moves to a free letter only, and started rounds keep the old one', async () => {
    const round = app.db.select().from(t.rounds).where(eq(t.rounds.id, 'hist-round')).get()!
    const live = (await app.ok<Adjudicator[]>('getAdjudicators', [], admin)).filter((a) => !a.retired)
    const taken = live.find((a) => a.id !== other.id)!.letter
    const free = [...'ABCDEFGHIJ'].find((l) => !live.some((a) => a.letter === l))!
    expect((await app.call('updateAdjudicator', [other.id, { name: other.name, letter: taken }], admin)).status).toBe(409)
    const moved = await app.ok<Adjudicator>('updateAdjudicator', [other.id, { name: other.name, letter: free }], admin)
    expect(moved.letter).toBe(free)
    expect(roundIdentities({ db: app.db } as never, round).get(other.id)?.letter).toBe(other.letter)
  })
})
