import type { Announcement, CompetitorHistoryLine, EventReport, HeatAssignment, Incident, MarkSubmission, Program, RecallTable, RemovalPreview, RoundHeats, RoundRow, SkatingTable } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './testing.ts'

// An event of three rounds. A couple who did not dance is recalled from the first round, cut in the semi-final, and then
// removed: everyone below them moves up, and no mark changes.

const COMP = 'comp-sorsogon-2026'
let app: TestApp
let scrutineer = ''
let chairperson = ''
let secretariat = ''
let admin = ''
let eventId = ''
let rounds: RoundRow[] = []
// The first round's field in back number order, and how many it recalls
let field: Array<{ id: string; backNumber: number }> = []
let recalled = 0
let ghost = { id: '', backNumber: 0 }

type Stored = { competitor: string; place: number; pf: number; pt: number; stage: string; by: string; at: string }
const results = () =>
  app.sqlite
    .prepare('SELECT competitor_id AS competitor, place, place_from AS pf, place_to AS pt, stage, approved_by AS "by", approved_at AS at FROM results WHERE event_id = ? ORDER BY place, competitor_id')
    .all(eventId) as Stored[]
const points = () => app.sqlite.prepare('SELECT competitor_id AS competitor, points FROM ranking_points WHERE event_id = ? ORDER BY competitor_id').all(eventId)
const allMarks = () => app.sqlite.prepare('SELECT * FROM marks ORDER BY id').all()
const incident = async () => (await app.ok<Incident[]>('getIncidents', [], scrutineer))[0]!
const roundOf = (type: string) => rounds.find((r) => r.type === type)!

let original: Stored[] = []
let originalPoints: unknown[] = []
let originalMarks: unknown[] = []

beforeAll(async () => {
  app = await startTestApp()
  scrutineer = await app.signIn.staff('scrutineer')
  chairperson = await app.signIn.staff('chairperson')
  secretariat = await app.signIn.staff('secretariat')
  admin = await app.signIn.staff('admin')
  app.sqlite.exec(`
    DELETE FROM tie_decisions; DELETE FROM marks; DELETE FROM submissions; DELETE FROM heat_competitors; DELETE FROM heats;
    DELETE FROM results; DELETE FROM ranking_points; DELETE FROM rounds; UPDATE rounds SET on_floor_at = NULL;
    UPDATE payments SET status = 'paid_at_venue' WHERE status IN ('unpaid', 'for_checking', 'rejected');
  `)
  await app.ok('generatePins', [COMP], admin)
  const biggest = app.sqlite
    .prepare('SELECT e.event_id AS id, count(*) AS n FROM entries e JOIN events ev ON ev.id = e.event_id JOIN competition_competitors c ON c.competitor_id = e.competitor_id AND c.competition_id = ev.competition_id WHERE ev.competition_id = ? AND e.scratched = 0 AND c.back_number IS NOT NULL AND json_array_length(ev.dances) = 1 GROUP BY e.event_id ORDER BY n DESC LIMIT 1')
    .get(COMP) as { id: string; n: number }
  eventId = biggest.id
  expect(biggest.n, 'enough couples for two cuts').toBeGreaterThanOrEqual(8)
  recalled = biggest.n - 3
  app.sqlite.prepare('UPDATE events SET uses_points = 1 WHERE id = ?').run(eventId)
  await app.ok('setEventRounds', [eventId, [{ type: 'quarter_final', recall: recalled }, { type: 'semi_final', recall: 3 }, { type: 'final', recall: null }]], scrutineer)
  rounds = (await app.ok<RoundRow[]>('getCompetitionRounds', [COMP], scrutineer)).filter((r) => r.eventId === eventId)
  const adjudicators = (app.sqlite.prepare('SELECT id FROM adjudicators ORDER BY letter LIMIT 5').all() as Array<{ id: string }>).map((a) => a.id)
  await app.ok('setPanel', [eventId, adjudicators], admin)
  const phones: string[] = []
  for (const id of adjudicators) {
    const pin = (app.sqlite.prepare('SELECT pin FROM adjudicator_pins WHERE competition_id = ? AND adjudicator_id = ?').get(COMP, id) as { pin: string }).pin
    phones.push(await app.signIn.adjudicator(pin))
  }

  for (const type of ['quarter_final', 'semi_final', 'final']) {
    const round = roundOf(type)
    await app.ok('startRound', [round.roundId], scrutineer)
    for (const phone of phones) {
      const state = await app.ok<{ task: { dances: string[]; recallNumber: number | null; competitors: Array<{ id: string; backNumber: number }> } }>('getAdjudicatorState', [], phone)
      const ordered = [...state.task.competitors].sort((a, b) => a.backNumber - b.backNumber)
      if (type === 'quarter_final') {
        field = ordered
        ghost = ordered[recalled - 1]!
      }
      const chosen = ordered.slice(0, state.task.recallNumber ?? ordered.length).map((c) => c.id)
      const marks: MarkSubmission[] = state.task.dances.map((dance) => ({ dance: dance as MarkSubmission['dance'], competitorIds: chosen }))
      await app.ok('submitAdjudicatorMarks', [round.roundId, marks], phone)
    }
    await app.ok('approveRound', [round.roundId], chairperson)
    await app.ok('publishRound', [round.roundId], admin)
  }
  original = results()
  originalPoints = points()
  originalMarks = allMarks()
})
afterAll(() => app.close())

const range = (rows: Stored[], id: string) => {
  const r = rows.find((x) => x.competitor === id)
  return r ? [r.pf, r.pt] : null
}

describe('removing a couple who did not dance', () => {
  it('previews the new places without changing anything', async () => {
    const preview = await app.ok<RemovalPreview>('getRemovalPreview', [eventId, ghost.id], scrutineer)
    // Recalled by all five, then given nothing in the semi-final
    expect(preview.marks).toHaveLength(5)
    expect(preview.marks.every((m) => m.roundType === 'quarter_final')).toBe(true)
    expect(preview.changes.find((c) => c.competitorId === ghost.id)).toMatchObject({ before: { from: 4, to: recalled }, after: null })
    expect(preview.changes.find((c) => c.competitorId === field[3]!.id)).toMatchObject({ before: { from: 4, to: recalled }, after: { from: 4, to: recalled - 1 } })
    expect(preview.changes.find((c) => c.competitorId === field.at(-1)!.id)).toMatchObject({ before: { from: recalled + 1, to: field.length }, after: { from: recalled, to: field.length - 1 } })
    expect(preview.changes.some((c) => c.competitorId === field[0]!.id)).toBe(false)
    expect(results()).toEqual(original)
  })

  it('refuses a finalist, and anything missing a reason or a note', async () => {
    const finalist = await app.call('getRemovalPreview', [eventId, field[0]!.id], scrutineer)
    expect(finalist.status).toBe(409)
    expect(finalist.error).toMatch(/finalist/)
    expect((await app.call('requestRemoval', [eventId, ghost.id, 'other', 'Did not dance'], scrutineer)).status).toBe(400)
    expect((await app.call('requestRemoval', [eventId, ghost.id, 'absent', ' '], scrutineer)).status).toBe(400)
  })

  it('takes two people: the scrutineer asks and the chairperson confirms; the admin can do either', async () => {
    for (const who of [chairperson, secretariat]) expect((await app.call('requestRemoval', [eventId, ghost.id, 'absent', 'Did not dance'], who)).status).toBe(403)
    await app.ok('requestRemoval', [eventId, ghost.id, 'absent', 'Did not dance, marked by mistake'], scrutineer)
    expect((await app.call('requestRemoval', [eventId, ghost.id, 'absent', 'Again'], scrutineer)).status).toBe(409)
    const waiting = await incident()
    expect(waiting).toMatchObject({ status: 'pending', reason: 'absent', backNumber: ghost.backNumber, blocked: null })
    for (const who of [scrutineer, secretariat]) expect((await app.call('confirmIncident', [waiting.id], who)).status).toBe(403)
    expect(results()).toEqual(original)
    // Nothing is hidden while it waits
    const report = await app.ok<EventReport>('getEventReport', [eventId])
    expect(report.ranking.some((r) => r.competitorId === ghost.id)).toBe(true)
  })

  it('moves everyone below up, recalculates points and leaves every mark alone', async () => {
    await app.ok('confirmIncident', [(await incident()).id], chairperson)
    const now = results()
    expect(now).toHaveLength(original.length - 1)
    expect(range(now, ghost.id)).toBeNull()
    for (const c of field.slice(0, 3)) expect(range(now, c.id)).toEqual(range(original, c.id))
    expect(range(now, field[3]!.id)).toEqual([4, recalled - 1])
    expect(range(now, field.at(-1)!.id)).toEqual([recalled, field.length - 1])
    // Who approved the results, and when, is kept
    expect(new Set(now.map((r) => `${r.by}|${r.at}`))).toEqual(new Set(original.map((r) => `${r.by}|${r.at}`)))
    expect((points() as Array<{ competitor: string }>).some((p) => p.competitor === ghost.id)).toBe(false)
    expect(allMarks()).toEqual(originalMarks)
    expect((await incident()).status).toBe('applied')
    expect((await incident()).history.map((h) => h.action)).toEqual(['requested', 'confirmed'])
  })

  it('hides the couple everywhere the public looks', async () => {
    const report = await app.ok<EventReport>('getEventReport', [eventId])
    expect(JSON.stringify(report)).not.toContain(ghost.id)
    expect(report.rounds.find((r) => r.roundType === 'quarter_final')!.rows).toHaveLength(field.length - 1)

    const quarter = roundOf('quarter_final').roundId
    const recall = await app.ok<RecallTable>('getRecallTable', [quarter])
    expect(JSON.stringify(recall)).not.toContain(ghost.id)
    expect(recall.recalled).toBe(recalled - 1)
    expect(recall.rows.map((r) => r.rank)).toEqual(recall.rows.map((_, i) => i + 1))
    const table = await app.ok<SkatingTable>('getSkatingTable', [quarter])
    expect(table.rows).toHaveLength(field.length - 1)
    expect(JSON.stringify(table)).not.toContain(ghost.id)

    const heats = (await app.ok<RoundHeats[]>('getRoundHeats', [COMP])).filter((h) => h.eventId === eventId)
    expect(heats.flatMap((h) => h.heats.flat())).not.toContain(ghost.backNumber)
    // A finished competition's program is read only
    app.sqlite.exec("UPDATE competitions SET date = date('now', '+8 hours')")
    await app.ok('generateProgram', [COMP], scrutineer)
    await app.ok('setProgramPosted', [COMP, true], scrutineer)
    const program = await app.ok<Program>('getProgram', [COMP])
    const lines = program.rows.filter((r) => r.eventId === eventId && r.roundType === 'quarter_final')
    expect(lines).toHaveLength(1)
    for (const row of lines) {
      expect(row.heats.reduce((a, b) => a + b, 0)).toBe(field.length - 1)
      expect(row.entryCount).toBe(field.length - 1)
    }
    expect(await app.ok<string[]>('getEntriesByBackNumber', [COMP, ghost.backNumber])).not.toContain(eventId)
    expect((await app.ok<CompetitorHistoryLine[]>('getCompetitorHistory', [ghost.id])).some((h) => h.eventId === eventId)).toBe(false)
    const calls = await app.ok<Announcement[]>('getAnnouncements', [], secretariat)
    const ids = new Set(rounds.map((r) => r.roundId))
    const called = calls.filter((a) => ids.has(a.roundId)).flatMap((a) => a.numbers)
    expect(called).toContain(field[0]!.backNumber)
    expect(called).not.toContain(ghost.backNumber)
  })

  it('updates the staff pages: results change, and the round tables keep the couple labelled', async () => {
    // The places the staff, athlete and print pages read
    const staffResults = await app.ok<Array<{ competitorId: string; placeTo: number }>>('getResults', [eventId], scrutineer)
    expect(staffResults.some((r) => r.competitorId === ghost.id)).toBe(false)
    expect(Math.max(...staffResults.map((r) => r.placeTo))).toBe(field.length - 1)

    const quarter = roundOf('quarter_final').roundId
    const recall = await app.ok<RecallTable>('getRecallTable', [quarter], scrutineer)
    expect(recall.rows).toHaveLength(field.length)
    expect(recall.recalled).toBe(recalled)
    expect(recall.rows.filter((r) => r.didNotDance).map((r) => r.competitorId)).toEqual([ghost.id])
    const table = await app.ok<SkatingTable>('getSkatingTable', [quarter], chairperson)
    expect(table.rows.find((r) => r.competitorId === ghost.id)).toMatchObject({ didNotDance: true, total: 5 })
    const heats = await app.ok<HeatAssignment[]>('getHeatAssignments', [quarter], scrutineer)
    expect(heats.filter((h) => h.didNotDance).map((h) => h.competitorId)).toEqual([ghost.id])
  })

  it('is readable by the admin, scrutineer and chairperson only', async () => {
    for (const who of [admin, scrutineer, chairperson]) await app.ok('getIncidents', [], who)
    expect((await app.call('getIncidents', [], secretariat)).status).toBe(403)
    expect((await app.call('getIncidents', [])).status).toBe(401)
  })

  it('can be undone the same way, putting every place and point back', async () => {
    const { id } = await incident()
    expect((await app.call('requestRemovalUndo', [id, 'They did dance'], chairperson)).status).toBe(403)
    await app.ok('requestRemovalUndo', [id, 'They did dance'], scrutineer)
    // Still hidden until the chairperson confirms
    expect(JSON.stringify(await app.ok('getEventReport', [eventId]))).not.toContain(ghost.id)
    expect((await incident()).changes.find((c) => c.competitorId === ghost.id)).toMatchObject({ before: null, after: { from: 4, to: recalled } })
    await app.ok('cancelIncident', [id], scrutineer)
    expect((await incident()).status).toBe('applied')
    await app.ok('requestRemovalUndo', [id, 'They did dance'], scrutineer)
    await app.ok('confirmIncident', [id], chairperson)
    expect(results()).toEqual(original)
    expect(points()).toEqual(originalPoints)
    expect((await incident()).status).toBe('undone')
    expect(JSON.stringify(await app.ok('getEventReport', [eventId]))).toContain(ghost.id)
    const actions = app.sqlite.prepare("SELECT action FROM audit_log WHERE action LIKE '%removal%' ORDER BY rowid").all() as Array<{ action: string }>
    expect(actions.map((a) => a.action)).toEqual([
      'Requested did-not-dance removal',
      'Confirmed did-not-dance removal',
      'Requested removal undo',
      'Cancelled removal undo request',
      'Requested removal undo',
      'Confirmed removal undo',
    ])
  })

  it('keeps a cancelled request and lets a new one be made', async () => {
    await app.ok('requestRemoval', [eventId, ghost.id, 'withdrew', 'Left before the round'], scrutineer)
    const { id } = await incident()
    await app.ok('cancelIncident', [id], chairperson)
    expect((await incident()).status).toBe('cancelled')
    expect((await app.call('confirmIncident', [id], chairperson)).status).toBe(409)
    expect(results()).toEqual(original)
  })

  it('removes two couples of an event one after the other', async () => {
    for (const c of [ghost, field.at(-1)!]) {
      await app.ok('requestRemoval', [eventId, c.id, 'absent', 'Did not dance'], scrutineer)
      await app.ok('confirmIncident', [(await incident()).id], chairperson)
    }
    expect(results()).toHaveLength(original.length - 2)
    expect(Math.max(...results().map((r) => r.pt))).toBe(field.length - 2)
  })

  it('changes nothing when the published places cannot be reproduced', async () => {
    app.sqlite.prepare('UPDATE results SET place_to = place_to + 1 WHERE event_id = ? AND competitor_id = ?').run(eventId, field[3]!.id)
    const before = results()
    const reply = await app.call('requestRemoval', [eventId, field[4]!.id, 'absent', 'Did not dance'], scrutineer)
    expect(reply.status).toBe(409)
    expect(reply.error).toMatch(/nothing was changed/)
    expect(results()).toEqual(before)
  })

  it('works only once the final is published', async () => {
    app.sqlite.prepare("UPDATE rounds SET status = 'approved' WHERE id = ?").run(roundOf('final').roundId)
    const reply = await app.call('getRemovalPreview', [eventId, field[4]!.id], scrutineer)
    expect(reply.error).toMatch(/final of the event is published/)
  })
})
