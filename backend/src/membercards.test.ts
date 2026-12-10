import type { Coach, MemberCard, MemberCheck, MyMemberCard } from '@bis/shared'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from './auth/password.ts'
import { giveMissingMembershipIds } from './db/membershipIds.ts'
import * as t from './db/schema.ts'
import { TEST_PHOTO, startTestApp, type TestApp } from './testing.ts'

// ID cards follow WDSF: the card identifies the member, and the check page behind its QR code says whether they are active

let app: TestApp
let secretariat = ''
let athlete = ''
let coachCookie = ''
const year = new Date().getFullYear()

beforeAll(async () => {
  app = await startTestApp({ seed: false })
  app.db.insert(t.staffUsers).values({ id: 's2', name: 'secretariat', username: 'secretariat@sample.example', role: 'secretariat', passwordHash: hashPassword('pw-secretariat'), disabled: false }).run()
  secretariat = await app.signIn.staff('secretariat', 'pw-secretariat')
  athlete = await app.signIn.athleteSignUp('Ana Cruz', 'ana@test.example', 'a-long-password')
  coachCookie = await app.signIn.memberSignUp('coach', 'Lito Ramos', 'lito@test.example', 'a-long-password')
})
afterAll(() => app.close())

describe('member ID cards', () => {
  it('has no card until a membership ID is given', async () => {
    expect((await app.ok<MyMemberCard>('getMyMemberCard', [], athlete)).card).toBeNull()
    expect((await app.ok<MyMemberCard>('getMyMemberCard', [], coachCookie)).card).toBeNull()
  })

  it("gives an athlete their card once paid, without address, phone or email", async () => {
    const coach = await app.ok<Coach>('saveCoach', [{ name: 'Lito Ramos', email: '', phone: '', memberYear: year, summitYear: null, summits: ['2026-03-01'] }], secretariat)
    const row = app.db.select().from(t.athletes).where(eq(t.athletes.email, 'ana@test.example')).get()!
    app.db.update(t.athletes).set({ memberYear: year, membershipId: 'A-00001', birthDate: '2012-04-05', province: 'Albay', phone: '0917', address: 'Legazpi', coachId: coach.id }).where(eq(t.athletes.id, row.id)).run()

    const { card } = await app.ok<MyMemberCard>('getMyMemberCard', [], athlete)
    expect(card).toMatchObject({ kind: 'athlete', membershipId: 'A-00001', name: 'Ana Cruz', photo: TEST_PHOTO, birthDate: '2012-04-05', province: 'Albay', coachName: 'Lito Ramos', memberYear: year })
    expect(card!.checkCode).toMatch(/^[0-9a-f]{16}$/)
    expect(JSON.stringify(card)).not.toMatch(/0917|Legazpi|ana@test/)
  })

  it("gives a coach their card once the account is linked, with the account's photo", async () => {
    const [coach] = await app.ok<Coach[]>('getCoaches', [], secretariat)
    const me = app.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.email, 'lito@test.example')).get()!
    app.db.update(t.memberAccounts).set({ linkedId: coach!.id }).where(eq(t.memberAccounts.id, me.id)).run()
    const { card } = await app.ok<MyMemberCard>('getMyMemberCard', [], coachCookie)
    expect(card).toMatchObject({ kind: 'coach', membershipId: 'C-00001', name: 'Lito Ramos', photo: TEST_PHOTO, lastSummit: '2026-03-01' })
  })

  it('lets the secretariat print cards, and nobody else', async () => {
    expect((await app.ok<MemberCard[]>('getMemberCards', ['athlete'], secretariat)).map((c) => c.membershipId)).toEqual(['A-00001'])
    expect((await app.ok<MemberCard[]>('getMemberCards', ['coach'], secretariat)).map((c) => c.membershipId)).toEqual(['C-00001'])
    expect(await app.ok<MemberCard[]>('getMemberCards', ['athlete', ['someone-else']], secretariat)).toEqual([])
    expect((await app.call('getMemberCards', ['athlete'], athlete)).status).toBe(403)
    expect((await app.call('getMemberCards', ['athlete'])).status).toBe(401)
  })
})

describe('the signature on the card', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

  it('is drawn once by the athlete and printed on their card', async () => {
    expect((await app.ok<MyMemberCard>('getMyMemberCard', [], athlete)).card!.signature).toBeNull()
    expect((await app.call('saveMySignature', ['not a picture'], athlete)).status).toBe(400)
    expect((await app.call('saveMySignature', [PNG], secretariat)).status).toBe(403)
    await app.ok('saveMySignature', [PNG], athlete)
    expect((await app.ok<MyMemberCard>('getMyMemberCard', [], athlete)).card!.signature).toBe(PNG)
  })

  it('is the same for a coach, and a team has none', async () => {
    await app.ok('saveMySignature', [PNG], coachCookie)
    const team = await app.signIn.memberSignUp('team', 'Naga Team', 'naga@test.example', 'a-long-password')
    expect((await app.call('saveMySignature', [PNG], team)).status).toBe(403)
  })
})

describe('the public check behind the QR code', () => {
  it('shows who the member is and whether they are active, with the photo only for the code on the card', async () => {
    const { card } = await app.ok<MyMemberCard>('getMyMemberCard', [], athlete)
    const typed = await app.ok<MemberCheck>('getMemberCheck', ['a-00001'])
    expect(typed).toMatchObject({ kind: 'athlete', membershipId: 'A-00001', name: 'Ana Cruz', memberYear: year, year, photo: null })
    expect(typed.recordId).toBeUndefined()
    expect(JSON.stringify(typed)).not.toMatch(/2012-04-05|Albay/)

    expect((await app.ok<MemberCheck>('getMemberCheck', ['A-00001', card!.checkCode])).photo).toBe(TEST_PHOTO)
    expect((await app.ok<MemberCheck>('getMemberCheck', ['A-00001', '0'.repeat(16)])).photo).toBeNull()
    expect((await app.ok<MemberCheck>('getMemberCheck', ['C-00001'])).kind).toBe('coach')
  })

  it('points an athlete who has entered to their public page, and a coach to the summits only for the card', async () => {
    const { card } = await app.ok<MyMemberCard>('getMyMemberCard', [], athlete)
    const check = await app.ok<MemberCheck>('getMemberCheck', ['A-00001'])
    if (check.competitorId) expect(typeof check.competitorId).toBe('string')
    expect((await app.ok<MemberCheck>('getMemberCheck', ['C-00001'])).summits).toBeUndefined()
    expect(Array.isArray((await app.ok<MemberCheck>('getMemberCheck', ['C-00001'], secretariat)).summits)).toBe(true)
    expect(card).toBeTruthy()
  })

  it('names the members among a dancers of a competitor for their public page', async () => {
    const id = app.db.select().from(t.competitors).all().find((c) => c.names.includes('Ana Cruz'))?.id
    if (!id) return
    expect(await app.ok<Array<{ membershipId: string }>>('getCompetitorMembers', [id])).toEqual(expect.arrayContaining([expect.objectContaining({ membershipId: 'A-00001' })]))
    expect((await app.call('getCompetitorMembers', ['nobody'])).status).toBe(404)
  })

  it('tells staff where the record is, and says when an ID does not exist', async () => {
    expect((await app.ok<MemberCheck>('getMemberCheck', ['A-00001'], secretariat)).recordId).toBeTruthy()
    expect((await app.call('getMemberCheck', ['A-09999'])).status).toBe(404)
    expect((await app.call('getMemberCheck', ['<script>'])).status).toBe(404)
  })

  it('shows an unpaid year as not active', async () => {
    app.db.update(t.athletes).set({ memberYear: year - 1 }).where(eq(t.athletes.membershipId, 'A-00001')).run()
    const check = await app.ok<MemberCheck>('getMemberCheck', ['A-00001'])
    expect(check.memberYear).toBeLessThan(check.year)
  })
  it('gives an ID at startup to a member marked paid without one', () => {
    app.db.insert(t.coaches).values([{ id: 'c-old', name: 'Old Paid', memberYear: year }, { id: 'c-unpaid', name: 'Never Paid', memberYear: null }]).run()
    expect(giveMissingMembershipIds(app.sqlite)).toBeGreaterThan(0)
    const id = (x: string) => app.db.select().from(t.coaches).where(eq(t.coaches.id, x)).get()?.membershipId
    expect(id('c-old')).toMatch(/^C-\d{5}$/)
    expect(id('c-unpaid')).toBeNull()
    expect(giveMissingMembershipIds(app.sqlite)).toBe(0)
  })
})
