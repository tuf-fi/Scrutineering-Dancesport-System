import { priceSampleEvents } from './db/sample-fees.ts'
import type { EntryRequest, MemberClaimRow, MemberRoster, MemberRosterRow, PaymentDetail, RegistrationQuote } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from './auth/password.ts'
import * as t from './db/schema.ts'
import { startTestApp, type TestApp } from './testing.ts'
import { upgradeEntryNotes } from './db/entryNotes.ts'
import { eq } from 'drizzle-orm'

// A team sends an entry request with a payment screenshot; the secretariat approves it into real entries

let app: TestApp
let secretariat = ''
let admin = ''
let team = ''
let athlete = ''
let competitionId = ''
const events: Record<string, string> = {}

const SHOT = 'data:image/png;base64,iVBORw0KGgo='
const details = { province: 'Camarines Sur', coachId: null, dancers: [{ birthDate: '2090-03-02', address: '', email: '', phone: '' }], memberYear: null }
const event = (number: number, over: Record<string, unknown> = {}) => ({ number, ageGroup: 'juvenile_1', class: 'C', discipline: 'latin', dances: ['samba'], isSolo: true, ...over })

beforeAll(async () => {
  app = await startTestApp({ seed: false })
  for (const [id, username, role] of [['s1', 'admin', 'admin'], ['s2', 'secretariat', 'secretariat']] as const) {
    app.db.insert(t.staffUsers).values({ id, name: username, username: `${username}@sample.example`, role, passwordHash: hashPassword('pw-' + username), disabled: false }).run()
  }
  admin = await app.signIn.staff('admin', 'pw-admin')
  secretariat = await app.signIn.staff('secretariat', 'pw-secretariat')
  app.db.insert(t.teams).values([
    { id: 'team-1', name: 'Naga Dancers', contactName: '', contactEmail: '', contactPhone: '' },
    { id: 'team-2', name: 'Legazpi Stars', contactName: '', contactEmail: '', contactPhone: '' },
  ]).run()
  competitionId = (await app.ok<{ id: string }>('saveCompetition', [{ name: '4th Quarter', date: '2099-12-06', venue: 'Robinsons Naga', organizer: 'BGDT', image: 'data:image/png;base64,iVBORw0KGgo=' }], admin)).id
  const make = async (key: string, input: object) => {
    events[key] = (await app.ok<{ id: string }>('saveEvent', [competitionId, input], secretariat)).id
    priceSampleEvents(app.db)
  }
  await make('solo1', event(1))
  await make('solo2', event(2, { dances: ['rumba'] }))
  await make('couple', event(3, { isSolo: false, dances: ['jive'] }))
  await app.ok('createCompetitor', [{ names: ['Ana Cruz'], teamId: 'team-1', details }], secretariat)
  await app.ok('createCompetitor', [{ names: ['Mia Tan'], teamId: 'team-2', details }], secretariat)
  await app.ok('createCompetitor', [{ names: ['Ana Cruz', 'Luis Cruz'], teamId: 'team-1', details: { ...details, dancers: [details.dancers[0], details.dancers[0]] } }], secretariat)

  team = await app.signIn.memberSignUp('team', 'Naga Dancers', 'naga@test.example', 'a-long-password')
  await app.ok('claimRecord', ['team-1'], team)
  const [claim] = await app.ok<MemberClaimRow[]>('getMemberClaims', [], secretariat)
  await app.ok('approveMemberClaim', [claim!.memberId], secretariat)
  athlete = await app.signIn.athleteSignUp('Ana Cruz', 'ana@test.example', 'a-long-password')
})
afterAll(() => app.close())

const entrantsOf = (cookie: string) => app.ok<MemberRosterRow[]>('getMyEntrants', [], cookie)
const request = (competitorId: string, eventIds: string[], over: Record<string, unknown> = {}) => ({ competitorId, eventIds, method: 'gcash', reference: 'GC123', receipt: SHOT, ...over })

describe('entering a competition online', () => {
  it('lets a team enter only its own team\'s dancers, and keeps athletes out', async () => {
    const teamList = await entrantsOf(team)
    expect(teamList.map((r) => r.names.join(' & ')).sort()).toEqual(['Ana Cruz', 'Ana Cruz & Luis Cruz'])
    // An athlete cannot enter or pay for events, only the team can
    expect((await app.call('getMyEntrants', [], athlete)).status).toBe(403)

    const mia = (await app.ok<Array<{ id: string; names: string[] }>>('getCompetitorRows', [], secretariat)).find((c) => c.names[0] === 'Mia Tan')!
    expect((await app.call('quoteMyEntries', [mia.id, [events.solo1]], team)).status).toBe(403)
    expect((await app.call('submitEntryRequest', [request(mia.id, [events.solo1])], athlete)).status).toBe(403)
    expect((await app.call('getMyEntrants', [], secretariat)).status).toBe(403)
  })

  it('shows the fee before sending, and refuses what the entry form would refuse', async () => {
    const [ana] = await entrantsOf(team)
    const quote = await app.ok<RegistrationQuote>('quoteMyEntries', [ana!.competitorId, [events.solo1, events.solo2]], team)
    expect(quote.total).toBeGreaterThan(0)

    const solo = ana!.competitorId
    expect((await app.call('submitEntryRequest', [request(solo, [events.solo1], { method: 'cash' })], team)).error).toMatch(/GCash, Maya or bank/)
    expect((await app.call('submitEntryRequest', [request(solo, [events.solo1], { receipt: '' })], team)).error).toMatch(/screenshot/)
    expect((await app.call('submitEntryRequest', [request(solo, [events.solo1], { receipt: 'not-a-picture' })], team)).error).toMatch(/JPEG, PNG or WebP/)
    expect((await app.call('submitEntryRequest', [request(solo, [events.couple])], team)).error).toMatch(/couple event/)
    expect((await app.call('submitEntryRequest', [request(solo, [])], team)).error).toMatch(/at least one event/)
  })

  it('sends a request, keeps the screenshot away from the list, and blocks a duplicate', async () => {
    const solo = (await entrantsOf(team)).find((r) => r.names.length === 1)!.competitorId
    const before = app.hub.sent.filter((e) => e.event === 'alert').length
    const sent = await app.ok<EntryRequest>('submitEntryRequest', [request(solo, [events.solo1, events.solo2])], team)
    // The secretariat's open screens get a pop-up the moment it arrives
    const alerts = app.hub.sent.filter((e) => e.event === 'alert')
    expect(alerts).toHaveLength(before + 1)
    expect(alerts.at(-1)!.payload).toMatchObject({ roles: ['secretariat', 'admin'], note: { title: 'New entry request', link: expect.stringMatching(/^\/secretariat\/entry-requests\?request=/) } })
    expect(sent).toMatchObject({ status: 'waiting', eventNumbers: [1, 2], requesterRole: 'team', method: 'gcash' })
    expect(sent.receipt).toBeUndefined()
    expect((await app.ok<EntryRequest[]>('getMyEntryRequests', [], team)).map((r) => r.id)).toEqual([sent.id])
    expect((await app.call('submitEntryRequest', [request(solo, [events.solo2])], team)).error).toMatch(/already waiting/)
    // Only the requester sees it
    expect((await app.call('getMyEntryRequests', [], athlete)).status).toBe(403)
  })

  it('keeps the alert for each staff role to read later, with its own read mark', async () => {
    const mine = await app.ok<Array<{ id: string; title: string; link: string | null; readAt: string | null }>>('getMyNotifications', [], secretariat)
    const alert = mine.find((n) => n.title === 'New entry request')!
    expect(alert).toMatchObject({ link: expect.stringMatching(/^\/secretariat\/entry-requests\?request=/), readAt: null })
    // The admin is told too; a role it was not for is not
    expect((await app.ok<Array<{ title: string }>>('getMyNotifications', [], admin)).some((n) => n.title === 'New entry request')).toBe(true)
    expect((await app.ok<Array<{ title: string }>>('getMyNotifications', [], team)).some((n) => n.title === 'New entry request')).toBe(false)
    await app.ok('markNotificationsRead', [[alert.id]], secretariat)
    expect((await app.ok<Array<{ id: string; readAt: string | null }>>('getMyNotifications', [], secretariat)).find((n) => n.id === alert.id)!.readAt).not.toBeNull()
    // Reading it is personal
    expect((await app.ok<Array<{ id: string; readAt: string | null }>>('getMyNotifications', [], admin)).find((n) => n.id === alert.id)!.readAt).toBeNull()
  })

  it('lets the requester take a waiting request back', async () => {
    const solo = (await entrantsOf(team)).find((r) => r.names.length === 1)!.competitorId
    const [waiting] = await app.ok<EntryRequest[]>('getMyEntryRequests', [], team)
    await app.ok('cancelEntryRequest', [waiting!.id], team)
    expect(await app.ok<EntryRequest[]>('getMyEntryRequests', [], team)).toEqual([])
    await app.ok('submitEntryRequest', [request(solo, [events.solo1])], team)
  })

  it('shows the secretariat the request with its screenshot, and approving makes the entries and the payment', async () => {
    const [waiting] = await app.ok<EntryRequest[]>('getEntryRequests', [], secretariat)
    expect(waiting).toMatchObject({ status: 'waiting', receipt: SHOT, requesterName: 'Naga Dancers' })
    expect((await app.call('getEntryRequests', [], team)).status).toBe(403)
    // The sender sees their own screenshot through its address, and nobody else but the staff
    const [mineFirst] = await app.ok<EntryRequest[]>('getMyEntryRequests', [], team)
    expect(mineFirst).toMatchObject({ receiptUrl: `/api/entry-request-receipt/${waiting!.id}` })
    expect(mineFirst!.receipt).toBeUndefined()
    const seen = (cookie?: string) => app.app.inject({ method: 'GET', url: mineFirst!.receiptUrl!, headers: cookie ? { cookie } : {} })
    for (const who of [team, secretariat, admin]) expect((await seen(who)).statusCode).toBe(200)
    for (const who of [athlete, undefined]) expect((await seen(who)).statusCode).toBe(403)
    expect((await app.call('approveEntryRequest', [waiting!.id], team)).status).toBe(403)

    // While it waits, the form can grey the event out; once approved, it is an entered event
    expect((await entrantsOf(team)).find((r) => r.competitorId === waiting!.competitorId)).toMatchObject({ waitingEventIds: [events.solo1], enteredEventIds: [] })
    await app.ok('approveEntryRequest', [waiting!.id], secretariat)
    expect((await entrantsOf(team)).find((r) => r.competitorId === waiting!.competitorId)).toMatchObject({ waitingEventIds: [], enteredEventIds: [events.solo1] })
    const entries = app.db.select().from(t.entries).all().filter((e) => e.competitorId === waiting!.competitorId)
    expect(entries.map((e) => e.eventId)).toEqual([events.solo1])
    const payment = app.db.select().from(t.payments).all().find((p) => p.id === entries[0]!.paymentId)!
    expect(payment).toMatchObject({ teamId: 'team-1', method: 'gcash', referenceNumber: 'GC123', receipt: SHOT, status: 'approved' })
    expect((await app.call('approveEntryRequest', [waiting!.id], secretariat)).status).toBe(409)
    // The screenshot stays visible on the payment, to the admin and the secretariat only
    const detail = (await app.ok<PaymentDetail[]>('getPaymentDetails', [], admin)).find((p) => p.id === payment.id)!
    expect(detail.receiptUrl).toBe(`/api/payment-receipt/${payment.id}`)
    const shown = (cookie?: string) => app.app.inject({ method: 'GET', url: detail.receiptUrl!, headers: cookie ? { cookie } : {} })
    for (const staff of [admin, secretariat]) {
      const res = await shown(staff)
      expect(res.statusCode).toBe(200)
      expect(res.headers['content-type']).toBe('image/png')
    }
    // The team that paid sees it in its payment history too
    const { payments: mine } = await app.ok<MemberRoster>('getMyRoster', [], team)
    expect(mine.find((p) => p.id === payment.id)?.receiptUrl).toBe(detail.receiptUrl)
    // Each row says whose entries it pays for, and in which events
    expect(mine.find((p) => p.id === payment.id)).toMatchObject({ names: ['Ana Cruz'], eventNumbers: [1] })
    expect((await shown(team)).statusCode).toBe(200)
    expect((await shown(athlete)).statusCode).toBe(403)
    expect((await shown()).statusCode).toBe(403)
    // Already entered, so asking again is refused
    expect((await app.call('submitEntryRequest', [request(waiting!.competitorId, [events.solo1])], team)).error).toMatch(/Already entered/)
  })

  it('tells the team what was decided, and a turned-down request needs a reason', async () => {
    type Note = { kind: string; title: string; detail: string; link: string }
    const approved = (await app.ok<Note[]>('getMyNotifications', [], team)).find((n) => n.kind === 'entry_approved')!
    // It says which entry it is about, and opens that request
    expect(approved.detail).toMatch(/^Ana Cruz · 4th Quarter · E1\. Entered in 1 event\. Payment of ₱[\d,]+ received\.$/)
    expect(approved.link).toMatch(/^\/team\/requests\?request=/)

    const mine = (await entrantsOf(team)).find((r) => r.names.length === 2)!
    const sent = await app.ok<EntryRequest>('submitEntryRequest', [request(mine.competitorId, [events.couple])], team)
    expect((await app.call('rejectEntryRequest', [sent.id, '  '], secretariat)).error).toMatch(/Say why/)
    await app.ok('rejectEntryRequest', [sent.id, 'The screenshot is cut off'], secretariat)
    const [back] = (await app.ok<EntryRequest[]>('getMyEntryRequests', [], team)).filter((r) => r.id === sent.id)
    expect(back).toMatchObject({ status: 'rejected', rejectedReason: 'The screenshot is cut off' })
    const rejected = (await app.ok<Note[]>('getMyNotifications', [], team)).find((n) => n.kind === 'entry_rejected')!
    expect(rejected).toMatchObject({ detail: 'Ana Cruz & Luis Cruz · 4th Quarter · E3. Reason: The screenshot is cut off', link: `/team/requests?request=${sent.id}` })
    // A turned-down request can be sent again
    await app.ok('submitEntryRequest', [request(mine.competitorId, [events.couple])], team)
  })
})

describe('entering a free competition online', () => {
  it('needs no payment method or screenshot, and approving it makes entries with no payment', async () => {
    const free = (await app.ok<{ id: string }>('saveCompetition', [{ name: 'Free Cup', date: '2099-12-20', venue: 'Gym', organizer: 'BGDT', image: SHOT, paymentRequired: false }], admin)).id
    const eventId = (await app.ok<{ id: string }>('saveEvent', [free, event(1)], secretariat)).id
    const ana = (await entrantsOf(team)).find((r) => r.names.length === 1)!
    const sent = await app.ok<EntryRequest>('submitEntryRequest', [{ competitorId: ana.competitorId, eventIds: [eventId], method: 'unpaid', reference: '', receipt: '' }], team)
    expect(sent.total).toBe(0)
    const [waiting] = (await app.ok<EntryRequest[]>('getEntryRequests', [], secretariat)).filter((r) => r.id === sent.id)
    expect(waiting?.status).toBe('waiting')
    await app.ok('approveEntryRequest', [sent.id], secretariat)
    const entry = app.db.select().from(t.entries).all().find((e) => e.eventId === eventId)
    expect(entry?.paymentId).toBeNull()
  })

  it('lets a team pair its own athletes into a new dancer or couple, then enter them', async () => {
    // A record the secretariat keeps (no account yet), an athlete account on the team, and one on another team
    app.db.insert(t.athleteRecords).values({ id: 'r-rio', name: 'Rio Santos', birthDate: '2090-05-01', phone: '0917', address: 'Naga', province: 'Camarines Sur', teamId: 'team-1' }).run()
    app.db.insert(t.athletes).values([
      { id: 'a-joy', name: 'Joy Lim', email: 'joy@test.example', passwordHash: 'x', birthDate: '2090-07-01', teamId: 'team-1' },
      { id: 'a-far', name: 'Far Away', email: 'far@test.example', passwordHash: 'x', teamId: 'team-2' },
    ]).run()
    const roster = await app.ok<MemberRoster>('getMyRoster', [], team)
    expect(roster.dancers.filter((d) => d.athleteId).map((d) => d.name)).toEqual(expect.arrayContaining(['Joy Lim', 'Rio Santos']))

    expect((await app.call('addMyEntrant', [['a-far']], team)).status).toBe(403)
    expect((await app.call('addMyEntrant', [['r-rio', 'a-joy', 'a-far']], team)).error).toMatch(/one dancer, or two/)
    expect((await app.call('addMyEntrant', [['r-rio']], athlete)).status).toBe(403)

    const couple = await app.ok<MemberRosterRow>('addMyEntrant', [['r-rio', 'a-joy']], team)
    expect(couple.names).toEqual(['Rio Santos', 'Joy Lim'])
    expect((await entrantsOf(team)).some((r) => r.competitorId === couple.competitorId)).toBe(true)
    expect((await app.call('addMyEntrant', [['a-joy', 'r-rio']], team)).error).toMatch(/already on this team/)
    const saved = app.db.select().from(t.competitors).all().find((c) => c.id === couple.competitorId)!
    expect(saved.teamId).toBe('team-1')
    expect(saved.details?.dancers.map((d) => d.birthDate)).toEqual(['2090-05-01', '2090-07-01'])
    expect(saved.details?.dancers[1]?.email).toBe('joy@test.example')

    // The new couple is entered like any other: the request waits for the secretariat
    const sent = await app.ok<EntryRequest>('submitEntryRequest', [request(couple.competitorId, [events.couple])], team)
    expect(sent.status).toBe('waiting')
  })

  it('rewrites notifications sent before they named the entry, once', () => {
    const decided = app.db.select().from(t.entryRequests).all().find((r) => r.status === 'approved' && r.requesterRole === 'team')!
    const member = decided.requesterId
    app.db.insert(t.memberNotifications).values([
      { id: 'old-1', memberId: member, kind: 'entry_approved', title: 'Your entry was approved', detail: '1 event entered. Your payment was received.', link: '/team/entries', createdAt: decided.decidedAt!, readAt: null },
      { id: 'old-2', memberId: member, kind: 'entry_approved', title: 'Your entry was approved', detail: '1 event entered.', link: '/team/entries', createdAt: '2001-01-01T00:00:00.000Z', readAt: '2001-01-01T00:00:00.000Z' },
    ]).run()
    upgradeEntryNotes(app.db)
    upgradeEntryNotes(app.db)
    const [matched, alone] = ['old-1', 'old-2'].map((id) => app.db.select().from(t.memberNotifications).where(eq(t.memberNotifications.id, id)).get()!)
    expect(matched).toMatchObject({ title: 'Entry approved', link: `/team/requests?request=${decided.id}`, readAt: null })
    expect(matched!.detail).toMatch(/^Ana Cruz · 4th Quarter · E1\. Entered in 1 event\. Payment of ₱[\d,]+ received\.$/)
    // No request decided then: only the title changes, and it stays read
    expect(alone).toMatchObject({ title: 'Entry approved', detail: '1 event entered.', link: '/team/entries', readAt: '2001-01-01T00:00:00.000Z' })
  })
})
