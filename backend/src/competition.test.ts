import { DEFAULT_MEMBERSHIP_FEES } from '@bis/shared'
import { priceSampleEvents } from './db/sample-fees.ts'
import type { Announcement, EventReport, MarkSubmission, RecallTable, RoundRow, SkatingTable } from '@bis/shared'
import { writePaymentSettings } from './paymentSettings.ts'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { hashPassword } from './auth/password.ts'
import * as t from './db/schema.ts'
import { TEST_PHOTO, startTestApp, type TestApp } from './testing.ts'

// A whole competition through the API, from an empty database: one solo event of ten dancers,
// five adjudicators, a semi-final with a tie at the cutoff, then a final.

let app: TestApp
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)

let admin: string
let secretariat: string
let scrutineer: string
let chairperson: string
let competitionId = ''
let eventId = ''
let adjudicatorIds: string[] = []
let pins: string[] = []
let dancerIds: string[] = []
const phones: string[] = []
let semiId = ''
let finalId = ''
let byNumber: string[] = []
let backupRuns: ReturnType<typeof vi.spyOn>

const solo = { number: 1, ageGroup: 'juvenile_1', class: 'E1', discipline: 'latin', dances: ['samba'], isSolo: true }

beforeAll(async () => {
  app = await startTestApp({ seed: false })
  const staff = [
    ['staff-admin', 'Admin One', 'admin', 'admin'],
    ['staff-sec', 'Secretariat One', 'secretariat', 'secretariat'],
    ['staff-scr', 'Scrutineer One', 'scrutineer', 'scrutineer'],
    ['staff-chair', 'Chair One', 'chairperson', 'chairperson'],
  ] as const
  for (const [id, name, username, role] of staff) {
    app.db.insert(t.staffUsers).values({ id, name, username: `${username}@sample.example`, role, passwordHash: hashPassword('pw-' + username), disabled: false }).run()
  }
  writePaymentSettings(app.sqlite, { memberships: DEFAULT_MEMBERSHIP_FEES, methods: [] })
  // Every approval should trigger a backup
  backupRuns = vi.spyOn(app.backups, 'run')
  admin = await app.signIn.staff('admin', 'pw-admin')
  secretariat = await app.signIn.staff('secretariat', 'pw-secretariat')
  scrutineer = await app.signIn.staff('scrutineer', 'pw-scrutineer')
  chairperson = await app.signIn.staff('chairperson', 'pw-chairperson')
})
afterAll(() => app.close())

const x = (...competitors: string[]): MarkSubmission[] => [{ dance: 'samba', competitorIds: competitors }]

describe('before the competition', () => {
  it('admin sets up the competition, event, adjudicators and panel', async () => {
    competitionId = (await app.ok<{ id: string }>('saveCompetition', [{ name: 'Test Open', date: today, venue: 'Gym', organizer: 'Org', image: 'data:image/png;base64,iVBORw0KGgo=' }], admin)).id
    eventId = (await app.ok<{ id: string }>('saveEvent', [competitionId, solo], admin)).id
    priceSampleEvents(app.db)
    for (const letter of 'ABCDE') {
      adjudicatorIds.push((await app.ok<{ id: string }>('createAdjudicator', [{ name: `Adjudicator ${letter}`, letter, photo: TEST_PHOTO }], admin)).id)
    }
    await app.ok('generatePins', [competitionId], admin)
    const issued = await app.ok<Array<{ adjudicatorId: string; pin: string }>>('getAdjudicatorPins', [competitionId], admin)
    // In panel order, so phone i belongs to adjudicator i
    pins = adjudicatorIds.map((id) => issued.find((p) => p.adjudicatorId === id)!.pin)
    expect(new Set(pins).size).toBe(5)
    const panel = await app.ok<{ adjudicatorIds: string[] }>('setPanel', [eventId, adjudicatorIds], admin)
    expect(panel.adjudicatorIds).toHaveLength(5)
  })

  it('the secretariat adds a team and ten dancers, and enters nine with their payments', async () => {
    const team = await app.ok<{ id: string }>('saveTeam', [{ name: 'Test Team', contactName: 'Coach', contactEmail: '', contactPhone: '' }], secretariat)
    // Two teams of the same name are refused
    expect((await app.call('saveTeam', [{ name: 'test team', contactName: '', contactEmail: '', contactPhone: '' }], secretariat)).status).toBe(409)
    const memberYear = Number(today.slice(0, 4))
    for (let i = 1; i <= 10; i++) {
      const dancer = await app.ok<{ id: string }>(
        'createCompetitor',
        [{ names: [`Dancer ${i}`], teamId: team.id, details: { province: '', coachId: null, dancers: [{ birthDate: '', address: '', email: '', phone: '' }], memberYear } }],
        secretariat,
      )
      dancerIds.push(dancer.id)
    }
    // Nine are entered with the secretariat; the tenth is a late entry at the venue
    for (const id of dancerIds.slice(0, 9)) {
      const result = await app.ok<{ total: number }>('registerCompetitor', [{ competitorId: id, eventIds: [eventId], method: 'gcash', reference: 'GC1234' }], secretariat)
      expect(result.total).toBe(400)
    }
    expect(app.sqlite.prepare("select count(*) as n, sum(amount_paid) as paid from payments where status = 'approved'").get()).toEqual({ n: 9, paid: 3600 })
  })

  it('the secretariat assigns back numbers and adds the late entry', async () => {
    const details = await app.ok<Array<{ status: string; teamName: string; lines: unknown[] }>>('getPaymentDetails', [], admin)
    expect(details).toHaveLength(9)
    expect(details[0]).toMatchObject({ status: 'approved', teamName: 'Test Team' })
    expect(details[0]!.lines).toHaveLength(1)

    const late = await app.ok<{ entryId: string; fee: number; late: boolean }>('createLateEntry', [{ competitorId: dancerIds[9], eventId, paidInCash: true }], secretariat)
    expect(late).toMatchObject({ fee: 500, late: true })
    expect((await app.call('createLateEntry', [{ competitorId: dancerIds[9], eventId, paidInCash: true }], secretariat)).status).toBe(409)

    expect(await app.ok<number>('assignBackNumbers', [competitionId], secretariat)).toBe(10)
    const rows = await app.ok<Array<{ competitorId: string; backNumber: number }>>('getEntryRows', [eventId], secretariat)
    expect(rows.map((r) => r.backNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    byNumber = rows.map((r) => r.competitorId)
  })

  it('the scrutineer plans the rounds: a semi-final and a final', async () => {
    expect(await app.ok<number>('planRounds', [competitionId], scrutineer)).toBe(1)
    // Planning again changes nothing
    expect(await app.ok<number>('planRounds', [competitionId], scrutineer)).toBe(0)
    const rounds = await app.ok<RoundRow[]>('getCompetitionRounds', [competitionId], scrutineer)
    expect(rounds.map((r) => [r.type, r.recallNumber, r.status])).toEqual([
      ['semi_final', 6, 'pending'],
      ['final', null, 'pending'],
    ])
    semiId = rounds[0]!.roundId
    finalId = rounds[1]!.roundId
  })
})

describe('the semi-final', () => {
  it('cannot start the final first, and starting needs a panel and a clear floor', async () => {
    expect((await app.call('startRound', [finalId], scrutineer)).error).toMatch(/previous round/)
    expect((await app.call('startRound', [semiId], secretariat)).status).toBe(403)
  })

  it('goes on the floor and the phones see it', async () => {
    await app.ok('startRound', [semiId], scrutineer)
    expect(app.hub.sent.some((m) => m.event === 'floor' && m.payload === semiId)).toBe(true)
    expect(await app.ok<string>('getCurrentRoundId', [], scrutineer)).toBe(semiId)
    for (const pin of pins) phones.push(await app.signIn.adjudicator(pin))
    const state = await app.ok<{ status: string; task: { competitors: Array<{ id: string; heat: number }>; recallNumber: number } }>('getAdjudicatorState', [], phones[0])
    expect(state.status).toBe('marking')
    expect(state.task.recallNumber).toBe(6)
    expect(state.task.competitors).toHaveLength(10)
    expect(new Set(state.task.competitors.map((c) => c.heat))).toEqual(new Set([1]))
    // Another round cannot be put on the floor over it
    expect((await app.call('startRound', [finalId], scrutineer)).status).toBe(409)
  })

  it('shows only a round that is open, and the newest when two are', async () => {
    const shown = async () => (await app.ok<{ status: string; task: { round: { id: string } } }>('getAdjudicatorState', [], phones[0])).task.round.id
    // A round that is not on the floor is not shown, even when it is marking
    app.sqlite.prepare("update rounds set status = 'marking' where id = ?").run(finalId)
    expect(await shown()).toBe(semiId)
    // Both on the floor: the one started last wins
    app.sqlite.prepare("update rounds set on_floor_at = '2020-01-01T00:00:00.000Z' where id = ?").run(finalId)
    expect(await shown()).toBe(semiId)
    app.sqlite.prepare("update rounds set on_floor_at = '2999-01-01T00:00:00.000Z' where id = ?").run(finalId)
    expect(await shown()).toBe(finalId)
    app.sqlite.prepare("update rounds set status = 'pending', on_floor_at = null where id = ?").run(finalId)
  })

  it('refuses marks that break the rules', async () => {
    const c = byNumber
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(c[0]!, c[1]!)], phones[0])).error).toMatch(/exactly 6/)
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(c[0]!, c[0]!, c[1]!, c[2]!, c[3]!, c[4]!)], phones[0])).error).toMatch(/once/)
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(c[0]!, c[1]!, c[2]!, c[3]!, c[4]!, 'nobody')], phones[0])).error).toMatch(/only those/)
    expect((await app.call('submitAdjudicatorMarks', [semiId, []], phones[0])).error).toMatch(/every dance/)
    // Marks cannot be placed from the wrong account
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(...byNumber.slice(0, 6))], secretariat)).status).toBe(403)
    // A signature has to be a PNG
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(...byNumber.slice(0, 6)), 'not a picture'], phones[0])).error).toMatch(/signature/)
  })

  it('collects every adjudicator\'s marks, storing a resent submission once', async () => {
    const c = byNumber
    // Counts: dancers 1-3 get 5, dancer 4 gets 4, dancers 5-7 get 3 (a tie for the cutoff), 8 and 9 get 1, 10 gets 0
    const sets = [
      [c[0], c[1], c[2], c[3], c[4], c[5]],
      [c[0], c[1], c[2], c[3], c[4], c[6]],
      [c[0], c[1], c[2], c[3], c[5], c[6]],
      [c[0], c[1], c[2], c[3], c[4], c[5]],
      [c[0], c[1], c[2], c[6], c[7], c[8]],
    ] as string[][]
    const signature = 'data:image/png;base64,iVBORw0KGgo='
    const first = await Promise.all(sets.slice(0, 3).map((ids, i) => app.call('submitAdjudicatorMarks', [semiId, x(...ids), i === 0 ? signature : undefined], phones[i])))
    expect(first.map((r) => r.status)).toEqual([200, 200, 200])
    // The scrutineer's and the chairperson's screens are told as each one comes in
    const told = app.hub.sent.filter((e) => e.event === 'alert').map((e) => e.payload as { roles: string[]; note: { title: string; detail: string } })
    expect(told.at(-1)).toMatchObject({ roles: ['scrutineer', 'chairperson'], note: { detail: expect.stringContaining('3 of') } })
    // Only the signed submission has a signature to print
    const signed = await app.ok<Array<{ signature: string }>>('getSignatures', [semiId], scrutineer)
    expect(signed.map((r) => r.signature)).toEqual([signature])

    // The same marks again (a Wi-Fi drop and a resend) change nothing; different marks are refused
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(...sets[0]!)], phones[0])).status).toBe(200)
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(...sets[0]!.slice().reverse())], phones[0])).status).toBe(200)
    expect((await app.call('submitAdjudicatorMarks', [semiId, x(c[9]!, c[8]!, c[7]!, c[6]!, c[5]!, c[4]!)], phones[0])).status).toBe(409)
    expect(app.sqlite.prepare('select count(*) as n from marks where round_id = ?').get(semiId)).toEqual({ n: 18 })

    // The board shows three in, and the round is not ready to approve
    const board = await app.ok<Array<{ status: string }>>('getSubmissions', [semiId], scrutineer)
    expect(board.filter((b) => b.status === 'submitted')).toHaveLength(3)
    expect((await app.call('approveRound', [semiId], chairperson)).error).toMatch(/Every adjudicator must submit/)

    await Promise.all(sets.slice(3).map((ids, i) => app.ok('submitAdjudicatorMarks', [semiId, x(...ids)], phones[i + 3])))
    const rounds = await app.ok<RoundRow[]>('getCompetitionRounds', [competitionId], scrutineer)
    expect(rounds[0]!.status).toBe('review')
    expect(app.sqlite.prepare('select count(*) as n from marks where round_id = ?').get(semiId)).toEqual({ n: 30 })

    // A phone whose round is in review shows it as submitted
    expect((await app.ok<{ status: string }>('getAdjudicatorState', [], phones[0])).status).toBe('submitted')
  })

  it('recalls everyone level with the cutoff, so seven go through when six were requested', async () => {
    const table = await app.ok<RecallTable>('getRecallTable', [semiId], scrutineer)
    expect(table.submittedCount).toBe(5)
    expect(table.tie).toBeNull()
    expect(table.rows.map((r) => r.xCount)).toEqual([5, 5, 5, 4, 3, 3, 3, 1, 1, 0])
    expect(table.rows.filter((r) => r.outcome === 'recalled')).toHaveLength(7)
    expect(table.recalled).toBe(7)
    expect((await app.call('proposeTieDecision', [semiId, 'fewer'], scrutineer)).status).toBe(409)
  })

  it('approving recalls seven dancers, takes the round off the floor and makes the final\'s field', async () => {
    await app.ok('requestRoundApproval', [semiId], scrutineer)
    await app.ok('approveRound', [semiId], chairperson)
    // Every approval copies the database to the backup folders
    expect(backupRuns).toHaveBeenCalledTimes(1)
    expect(await app.ok<string>('getCurrentRoundId', [], scrutineer)).toBe('')
    const field = await app.ok<Array<{ competitorId: string }>>('getHeatAssignments', [finalId], scrutineer)
    expect(field.map((f) => f.competitorId).sort()).toEqual(byNumber.slice(0, 7).sort())
    // Approved is final: heats and ties cannot change
    expect((await app.call('saveHeats', [semiId, []], scrutineer)).status).toBe(409)
    expect((await app.call('proposeTieDecision', [semiId, 'more'], scrutineer)).status).toBe(409)
    expect((await app.call('approveRound', [semiId], chairperson)).status).toBe(409)
    // The phones are back to waiting
    expect((await app.ok<{ status: string }>('getAdjudicatorState', [], phones[0])).status).toBe('waiting')
    // The compere hears who goes through as soon as the round is approved, before the admin publishes it
    const calls = await app.ok<Announcement[]>('getAnnouncements', [], scrutineer)
    expect(calls.find((a) => a.kind === 'recall')?.numbers).toHaveLength(7)
    expect((await app.call('getRecallTable', [semiId])).status).toBe(403)
    expect((await app.call('publishRound', [semiId], scrutineer)).status).toBe(403)
    await app.ok('publishRound', [semiId], admin)
    expect(app.hub.sent.some((m) => m.event === 'published')).toBe(true)
  })
})

describe('the final', () => {
  it('starts with only the recalled dancers', async () => {
    await app.ok('startRound', [finalId], scrutineer)
    const state = await app.ok<{ status: string; task: { competitors: Array<{ id: string; heat: number | null }> } }>('getAdjudicatorState', [], phones[0])
    expect(state.task.competitors).toHaveLength(7)
    expect(state.task.competitors.every((c) => c.heat === null)).toBe(true)
  })

  it('needs every finalist placed once', async () => {
    const c = byNumber
    expect((await app.call('submitAdjudicatorMarks', [finalId, x(c[0]!, c[1]!)], phones[0])).error).toMatch(/every finalist/i)
  })

  it('places the finalists; the scrutineer can type in a phone that failed', async () => {
    const c = byNumber
    const order = c.slice(0, 7) as string[]
    const swapped = [c[0]!, c[1]!, c[3]!, c[2]!, c[4]!, c[5]!, c[6]!] as string[]
    for (let i = 0; i < 3; i++) await app.ok('submitAdjudicatorMarks', [finalId, x(...order)], phones[i])
    // Adjudicator D's phone died: the scrutineer enters their paper sheet
    expect((await app.call('enterAdjudicatorMarks', [adjudicatorIds[3], finalId, x(...order)], secretariat)).status).toBe(403)
    await app.ok('enterAdjudicatorMarks', [adjudicatorIds[3], finalId, x(...order)], scrutineer)
    const paper = app.sqlite.prepare('select entered_by as by from submissions where round_id = ? and adjudicator_id = ?').get(finalId, adjudicatorIds[3])
    expect(paper).toEqual({ by: 'staff-scr' })
    await app.ok('submitAdjudicatorMarks', [finalId, x(...swapped)], phones[4])

    const table = await app.ok<SkatingTable>('getSkatingTable', [finalId], scrutineer)
    expect(table.complete).toBe(true)
    expect(table.rows.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(table.rows.map((r) => r.backNumber)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('approving stores results and ranking points', async () => {
    await app.ok('requestRoundApproval', [finalId], scrutineer)
    await app.ok('approveRound', [finalId], chairperson)
    expect(backupRuns).toHaveBeenCalledTimes(1)
    const results = await app.ok<Array<{ competitorId: string; place: number; placeFrom: number; placeTo: number }>>('getResults', [eventId], scrutineer)
    const place = Object.fromEntries(results.map((r) => [r.competitorId, [r.place, r.placeFrom, r.placeTo]]))
    expect(place[byNumber[0]!]).toEqual([1, 1, 1])
    expect(place[byNumber[3]!]).toEqual([4, 4, 4])
    // Dancers 8 to 10 were cut in the semi-final: best X count first, and a range only between equal counts
    const xs = app.sqlite.prepare('select competitor_id as id, count(*) as n from marks where round_id = ? group by competitor_id').all(semiId) as Array<{ id: string; n: number }>
    const xOf = (id: string) => xs.find((r) => r.id === id)?.n ?? 0
    const cut = byNumber.slice(7)
    for (const id of cut) {
      expect(place[id]![1]).toBeGreaterThanOrEqual(8)
      expect(place[id]![2]).toBeLessThanOrEqual(10)
      expect(place[id]![2]! - place[id]![1]! + 1).toBe(cut.filter((o) => xOf(o) === xOf(id)).length)
      for (const other of cut) {
        if (xOf(id) > xOf(other)) expect(place[id]![2]!).toBeLessThan(place[other]![1]!)
        if (xOf(id) === xOf(other)) expect(place[id]).toEqual(place[other])
      }
    }

    const points = await app.ok<Array<{ competitorId: string; points: number }>>('getRankingPoints', [{ ageGroup: 'juvenile_1', class: 'E1', discipline: 'latin' }], scrutineer)
    const earned = Object.fromEntries(points.map((p) => [p.competitorId, p.points]))
    expect([earned[byNumber[0]!], earned[byNumber[1]!], earned[byNumber[2]!], earned[byNumber[3]!]]).toEqual([200, 180, 160, 140])
    expect(byNumber.slice(7).every((id) => earned[id] === 70)).toBe(true)
  })

  it('shows guests nothing until it is published, then the results and a compere list', async () => {
    expect(await app.ok<unknown[]>('getResults', [eventId])).toEqual([])
    expect((await app.call('getSkatingTable', [finalId])).status).toBe(403)
    // The semi-final is published, so its sheet shows on its own: no places and nothing of the final
    const early = await app.ok<EventReport>('getEventReport', [eventId])
    expect(early.rounds.map((r) => [r.roundType, r.rows.filter((x) => x.recalled).length])).toEqual([['semi_final', 7]])
    expect([early.listing, early.ranking]).toEqual([[], []])
    expect(await app.ok<string[]>('getResultEventIds', [competitionId])).toEqual([eventId])

    await app.ok('publishRound', [finalId], admin)
    const guest = await app.ok<Array<{ place: number }>>('getResults', [eventId])
    expect(guest).toHaveLength(10)
    expect(await app.ok<string[]>('getResultEventIds', [competitionId])).toEqual([eventId])
    expect((await app.call('getSkatingTable', [finalId])).status).toBe(200)
    expect(app.hub.sent.some((m) => m.event === 'rankings')).toBe(true)

    const history = await app.ok<Array<{ place: number; points: number }>>('getCompetitorHistory', [byNumber[0]!])
    expect(history).toEqual([expect.objectContaining({ place: 1, points: 200 })])

    // The compere calls every round whether or not the scrutineer started it, then reads the recall, then the finalists,
    // then a slide that says it is time for the results, then them from last place up
    const all = await app.ok<Announcement[]>('getAnnouncements', [], scrutineer)
    expect(all.filter((a) => a.kind === 'call').map((a) => a.roundType)).toEqual(['semi_final', 'final'])
    const list = all.filter((a) => a.kind !== 'call')
    expect(list.map((a) => a.kind)).toEqual(['recall', 'finalists', 'results', ...Array(7).fill('result')])
    expect(list.filter((a) => a.kind === 'result').map((a) => a.result!.place)).toEqual([7, 6, 5, 4, 3, 2, 1])
    expect(list[0]!.numbers).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('gives guests the event report: who marked, the placings and every adjudicator marks', async () => {
    const report = await app.ok<EventReport>('getEventReport', [eventId])
    expect(report.competition.name).toBeTruthy()
    expect(report.adjudicators.map((a) => a.letter)).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(report.scrutineer).toBe('Scrutineer One')
    expect(report.chiefOfAdjudicator).toBe('')
    // Picked on the competition: every event report of it shows the same two names, kept as text
    const choices = await app.ok<{ scrutineers: string[]; chiefsOfAdjudicator: string[] }>('getOfficialChoices', [], admin)
    expect(choices.scrutineers).toContain('Scrutineer One')
    expect(choices.chiefsOfAdjudicator).toContain('Chair One')
    expect((await app.call('getOfficialChoices', [], secretariat)).status).toBe(403)
    const base = { name: 'Test Open', date: today, venue: 'Gym', organizer: 'Org' }
    await app.ok('saveCompetition', [{ ...base, scrutineer: 'Ana Reyes', chiefOfAdjudicator: '  Ben Cruz ' }, competitionId], admin)
    const picked = await app.ok<EventReport>('getEventReport', [eventId])
    expect([picked.scrutineer, picked.chiefOfAdjudicator]).toEqual(['Ana Reyes', 'Ben Cruz'])
    // Saving the competition again without the names keeps them
    await app.ok('saveCompetition', [base, competitionId], admin)
    expect((await app.ok<EventReport>('getEventReport', [eventId])).chiefOfAdjudicator).toBe('Ben Cruz')
    // Cleared, the report works the Scrutineer out from the accounts, never a chairperson who sent a round, and shows no chief
    await app.ok('saveCompetition', [{ ...base, scrutineer: '', chiefOfAdjudicator: '' }, competitionId], admin)
    app.sqlite.prepare('UPDATE rounds SET approval_requested_by = ? WHERE event_id = ?').run('staff-chair', eventId)
    const fallback = await app.ok<EventReport>('getEventReport', [eventId])
    expect([fallback.scrutineer, fallback.chiefOfAdjudicator]).toEqual(['Scrutineer One', ''])
    expect(report.rounds.map((r) => [r.roundType, r.isFinal, r.rows.length])).toEqual([['final', true, 7], ['semi_final', false, 10]])
    expect(report.rounds[0]!.rows.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(report.rounds[0]!.rows[0]!.perDance[0]!.marks).toHaveLength(5)
    expect(report.listing.map((l) => [l.roundType, l.rows.length])).toEqual([['final', 7], ['semi_final', 3]])
    expect(report.ranking).toHaveLength(10)
    expect(report.ranking[0]!.rounds.map((r) => r.roundType)).toEqual(['final', 'semi_final'])
  })

  it('keeps the compere and disc jockey on the competition when the compere account is deleted', async () => {
    const created = await app.ok<{ user: { id: string } }>('createStaffUser', [{ name: 'Temp Compere', username: 'tempcompere@sample.example', role: 'compere', photo: TEST_PHOTO }], admin)
    expect((await app.ok<{ comperes: string[] }>('getOfficialChoices', [], admin)).comperes).toContain('Temp Compere')
    const base = { name: 'Test Open', date: today, venue: 'Gym', organizer: 'Org' }
    await app.ok('saveCompetition', [{ ...base, compere: 'Temp Compere', discJockey: ' DJ Beat ' }, competitionId], admin)
    await app.ok('deleteStaffUser', [created.user.id], admin)
    const report = await app.ok<EventReport>('getEventReport', [eventId])
    expect([report.compere, report.discJockey]).toEqual(['Temp Compere', 'DJ Beat'])
    expect((await app.ok<{ comperes: string[] }>('getOfficialChoices', [], admin)).comperes).not.toContain('Temp Compere')
  })

  it('records who did every step in the audit log', async () => {
    const log = await app.ok<Array<{ actorId: string; action: string }>>('getAuditLog', [], admin)
    const by = (action: string) => log.filter((l) => l.action === action).map((l) => l.actorId)
    expect(by('Started round')).toEqual(['staff-scr', 'staff-scr'])
    expect(by('Approved round')).toEqual(['staff-chair', 'staff-chair'])
    expect(by('Registered entries')).toHaveLength(9)
    expect(by('Entered marks from paper')).toEqual(['staff-scr'])
    expect(log.filter((l) => l.action === 'Submitted marks')).toHaveLength(9)
  })
})
