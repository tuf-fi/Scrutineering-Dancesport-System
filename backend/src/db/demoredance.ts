import { PIN_LENGTH, ProgramKind, samplePhoto, ageGroupForBirthYears, type Dance } from '@bis/shared'
import { and, eq } from 'drizzle-orm'
import { randomBytes, randomInt } from 'node:crypto'
import { hashPassword } from '../auth/password.ts'
import type { Db } from './client.ts'
import { priceSampleEvents } from './sample-fees.ts'
import { sampleCompetitionImage } from './seed.ts'
import * as t from './schema.ts'
import { numberSamples, usedBackNumbers } from './seedNumbers.ts'

// A small competition for trying redances. Every id starts with "td-", so db:testdata:clear removes it.
// E1: round on the floor, every adjudicator has sent their marks: press the redance icon to try one.
// E2: round on the floor with a redance already waiting (two couples of heat 2). It has a line in the program.
// E3: a final still to start. The program: E1, E2, its redance, a break, E3 and the awarding.

const NAMES = ['Bianca Alcantara', 'Rafael Briones', 'Camille Dominguez', 'Enzo Fernandez', 'Gabriela Hizon', 'Ivan Jacinto', 'Kaya Lopez', 'Miguel Navarro']
const DANCES: Dance[] = ['samba', 'rumba']
const PANEL = 'ABC'
// Who each adjudicator gave an X, per heat of four: competitors 1 to 4 are heat 1, 5 to 8 are heat 2 (two X per heat and dance)
const GIVEN: Record<string, number[]> = { A: [1, 2, 5, 6], B: [2, 3, 6, 7], C: [1, 3, 5, 7] }

export function addRedanceDemo(db: Db): { competitionId: string; missing: string[] } {
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
  const competitionId = 'td-redance-demo'
  const adjudicators = db.select().from(t.adjudicators).all()
  const byLetter = new Map(adjudicators.map((a) => [a.letter, a.id]))
  const missing = [...PANEL].filter((l) => !byLetter.has(l))
  if (missing.length > 0) return { competitionId, missing }

  const ageGroup = ageGroupForBirthYears([2017])!
  const at = new Date().toISOString()
  db.insert(t.competitions)
    .values({ id: competitionId, name: 'Redance demo (test data)', date: today, venue: 'Demo Gym, Naga City', organizer: 'BIS test data', image: sampleCompetitionImage() })
    .onConflictDoNothing()
    .run()
  db.insert(t.teams)
    .values({ id: 'td-redance-team', name: 'Redance Demo Team', contactName: 'Demo Coach', contactEmail: 'redance-demo@testdata.example', contactPhone: '0917 555 0000' })
    .onConflictDoNothing()
    .run()

  const used = usedBackNumbers(db)
  const numbers: Array<{ id: string; backNumber: number }> = []
  let back = 1
  const noPassword = hashPassword(randomBytes(24).toString('hex'))
  const competitorIds = NAMES.map((name, i) => {
    const id = `td-redance-competitor-${i + 1}`
    while (used.has(back)) back++
    used.add(back)
    numbers.push({ id, backNumber: back })
    const birthDate = `2017-0${1 + (i % 8)}-1${i % 9}`
    const email = `redance-${i + 1}@testdata.example`
    db.insert(t.athletes)
      .values({ id: `td-redance-athlete-${i + 1}`, name, email, passwordHash: noPassword, birthDate, phone: '0920 555 0000', address: 'Rizal Street, Naga City', province: 'Camarines Sur', teamId: 'td-redance-team', memberYear: 2026, photo: samplePhoto(name) })
      .onConflictDoNothing()
      .run()
    db.insert(t.competitors)
      .values({ id, names: [name], ageGroup, birthDate, teamId: 'td-redance-team', details: { province: 'Camarines Sur', coachId: null, dancers: [{ birthDate, address: 'Rizal Street, Naga City', email, phone: '0920 555 0000' }], memberYear: 2026 } })
      .onConflictDoNothing()
      .run()
    return id
  })
  const due = 500 * 3 * NAMES.length
  db.insert(t.payments)
    .values({ id: 'td-redance-pay', teamId: 'td-redance-team', competitionId, amountDue: due, amountPaid: due, referenceNumber: 'TDREDANCE', method: 'gcash', status: 'approved', checkedBy: 'td-seed', checkedAt: at })
    .onConflictDoNothing()
    .run()

  const events = [1, 2, 3].map((n) => ({ n, id: `${competitionId}-e${n}`, roundId: `${competitionId}-e${n}-${n === 3 ? 'final' : 'round'}` }))
  for (const { n, id: eventId, roundId } of events) {
    db.insert(t.events)
      .values({ id: eventId, competitionId, number: n, position: n, ageGroup, class: 'D', discipline: 'latin', dances: DANCES, isSolo: true, kind: 'standard', province: '' })
      .onConflictDoNothing()
      .run()
    db.insert(t.panels).values({ id: `${eventId}-panel`, eventId }).onConflictDoNothing().run()
    db.insert(t.panelMembers).values([...PANEL].map((l) => ({ panelId: `${eventId}-panel`, adjudicatorId: byLetter.get(l)! }))).onConflictDoNothing().run()
    for (const competitorId of competitorIds) db.insert(t.entries).values({ id: `${eventId}-${competitorId}`, eventId, competitorId, paymentId: 'td-redance-pay' }).onConflictDoNothing().run()
    db.insert(t.rounds)
      .values(
        n === 3
          ? { id: roundId, eventId, type: 'final', position: 1, recallNumber: null, status: 'pending' }
          : { id: roundId, eventId, type: 'round_1', position: 1, recallNumber: 4, status: 'marking', onFloorAt: at },
      )
      .onConflictDoNothing()
      .run()
  }

  // E1 and E2: two heats of four, and everyone's marks sent. In E2 two couples of heat 2 are then danced again.
  const chosen = [competitorIds[4]!, competitorIds[5]!]
  for (const { n, roundId } of events.slice(0, 2)) {
    const heats = [1, 2].map((number) => ({ id: `${roundId}-heat${number}`, roundId, number }))
    db.insert(t.heats).values(heats).onConflictDoNothing().run()
    db.insert(t.heatCompetitors)
      .values(competitorIds.map((competitorId, i) => ({ heatId: heats[i < 4 ? 0 : 1]!.id, competitorId })))
      .onConflictDoNothing()
      .run()
    const redo = n === 2
    const required: Record<string, Record<string, number>> = {}
    for (const letter of PANEL) {
      const adjudicatorId = byLetter.get(letter)!
      const picks = GIVEN[letter]!.map((c) => competitorIds[c - 1]!)
      const owes = picks.filter((id) => redo && chosen.includes(id)).length
      if (redo && owes > 0) required[adjudicatorId] = Object.fromEntries(DANCES.map((d) => [d, owes]))
      else db.insert(t.submissions).values({ roundId, adjudicatorId, submittedAt: at }).onConflictDoNothing().run()
      for (const dance of DANCES) {
        for (const competitorId of picks.filter((id) => !(redo && chosen.includes(id)))) {
          db.insert(t.marks).values({ id: `${roundId}-${letter}-${dance}-${competitorId}`, roundId, adjudicatorId, competitorId, dance, kind: 'x', placing: null, submittedAt: at }).onConflictDoNothing().run()
        }
      }
    }
    if (redo) {
      db.insert(t.redances)
        .values({ id: `${roundId}-redance1`, roundId, seq: 1, heat: 2, reason: 'Two couples collided on the floor', startedBy: 'td-seed', startedAt: at, doneAt: null, required, redone: [], competitorIds: chosen })
        .onConflictDoNothing()
        .run()
    }
  }

  // The program, with the redance line where it will be danced: after E2, before the break
  db.insert(t.programStarts).values({ competitionId, start: '09:00' }).onConflictDoNothing().run()
  const line = (sequence: number, row: Partial<typeof t.programSlots.$inferInsert> & { kind: ProgramKind; minutes: number }) =>
    db.insert(t.programSlots).values({ id: `${competitionId}-line${sequence}`, competitionId, sequence, ...row }).onConflictDoNothing().run()
  line(1, { kind: ProgramKind.Round, eventId: events[0]!.id, roundType: 'round_1', minutes: 10 })
  line(2, { kind: ProgramKind.Round, eventId: events[1]!.id, roundType: 'round_1', minutes: 10 })
  line(3, { kind: ProgramKind.Redance, eventId: events[1]!.id, roundType: 'round_1', redanceId: `${events[1]!.roundId}-redance1`, minutes: 5 })
  line(4, { kind: ProgramKind.Break, label: 'Snack break', minutes: 10 })
  line(5, { kind: ProgramKind.Round, eventId: events[2]!.id, roundType: 'final', minutes: 10 })
  line(6, { kind: ProgramKind.Awarding, label: 'Awarding', minutes: 15 })

  const pins = new Set(db.select().from(t.adjudicatorPins).where(eq(t.adjudicatorPins.competitionId, competitionId)).all().map((p) => p.pin))
  for (const a of adjudicators) {
    if (db.select().from(t.adjudicatorPins).where(and(eq(t.adjudicatorPins.competitionId, competitionId), eq(t.adjudicatorPins.adjudicatorId, a.id))).get()) continue
    let pin = ''
    do pin = String(randomInt(10 ** (PIN_LENGTH - 1), 10 ** PIN_LENGTH))
    while (pins.has(pin))
    pins.add(pin)
    db.insert(t.adjudicatorPins).values({ competitionId, adjudicatorId: a.id, pin }).run()
  }
  numberSamples(db, numbers)
  priceSampleEvents(db, (e) => e.competitionId === competitionId)
  return { competitionId, missing: [] }
}
