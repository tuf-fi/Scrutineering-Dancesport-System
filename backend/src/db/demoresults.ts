import { byLetter } from '../services/shared.ts'
import { ageGroupForBirthYears, pickCurrentCompetition } from '@bis/shared'
import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Ctx } from '../core/context.ts'
import { writeResults } from '../services/scrutiny.ts'
import type { Db, Sqlite } from './client.ts'
import * as t from './schema.ts'
import { numberSamples, usedBackNumbers } from './seedNumbers.ts'

// Published finals with real marks, so the compere's finalists and results slides, and the results pages, have
// something to show. Two couple events and two solo events of the current competition, each with six finalists.
// Every row it adds has an id starting with "td-", so db:testdata:clear removes it.

const COUPLES: Array<[string, string]> = [
  ['Bianca Alcantara', 'Rafael Briones'],
  ['Camille Dominguez', 'Enzo Fernandez'],
  ['Gabriela Hizon', 'Ivan Jacinto'],
  ['Kaya Lopez', 'Miguel Navarro'],
  ['Olivia Panganiban', 'Quentin Reyes'],
  ['Sofia Tolentino', 'Ulysses Valdez'],
  ['Wendy Zamora', 'Xavier Abad'],
  ['Yna Bautista', 'Zander Cruz'],
  ['Alyssa Dizon', 'Bryan Estrada'],
  ['Carla Fabian', 'Dennis Garcia'],
  ['Kristine Lagman', 'Paolo Quintela'],
  ['Raissa Salvador', 'Tomas Umali'],
]
const SOLOS = [
  'Nicole Ocampo', 'Ysabel Valdez', 'Chloe Delos Santos', 'Elaine Fajardo', 'Andrea Ilagan', 'Bea Manalo',
  'Clarisse Nepomuceno', 'Dana Ortiz', 'Ella Pacheco', 'Faith Quiambao', 'Gwen Ramirez', 'Hannah Sison',
]
const FIELD = 6
const TEAMS = ['Naga Rhythm Studio', 'Legazpi Dance Collective', 'Sorsogon Star Dancers']
// Used only for an event that has no panel yet
const PANEL_SIZE = 5
const PER_KIND = 2

// A fixed sequence, so running it on a copy of the same database gives the same results
function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x)
    return ((x ^ (x >>> 14)) >>> 0) / 4_294_967_296
  }
}

function birthYearFor(ageGroup: string): number | null {
  for (let year = 2022; year >= 1940; year--) if (ageGroupForBirthYears([year]) === ageGroup) return year
  return null
}

export function addResultsDemo(db: Db, sqlite: Sqlite, competitionId?: string): { competitionId: string | null; events: number[]; problem: string | null } {
  const competition = competitionId
    ? db.select().from(t.competitions).where(eq(t.competitions.id, competitionId)).get()
    : pickCurrentCompetition(db.select().from(t.competitions).all())
  if (!competition) return { competitionId: null, events: [], problem: 'No competition found.' }

  const seen = new Set<string>()
  const fallback = db.select().from(t.adjudicators).orderBy(...byLetter(t.adjudicators.letter)).all().filter((a) => !seen.has(a.letter) && seen.add(a.letter)).slice(0, PANEL_SIZE)
  if (fallback.length < 3) return { competitionId: competition.id, events: [], problem: 'Add at least three adjudicators first.' }

  // Events nobody has entered and no round has started, so nothing real is touched
  const events = db.select().from(t.events).where(eq(t.events.competitionId, competition.id)).orderBy(asc(t.events.number)).all()
  const ids = events.map((e) => e.id)
  const busy = new Set([
    ...db.select({ id: t.entries.eventId }).from(t.entries).where(inArray(t.entries.eventId, ids)).all().map((r) => r.id),
    ...db.select({ id: t.rounds.eventId }).from(t.rounds).where(inArray(t.rounds.eventId, ids)).all().map((r) => r.id),
  ])
  const free = events.filter((e) => !busy.has(e.id) && birthYearFor(e.ageGroup) !== null)
  const chosen = [...free.filter((e) => !e.isSolo).slice(0, PER_KIND), ...free.filter((e) => e.isSolo).slice(0, PER_KIND)]
  if (chosen.length === 0) return { competitionId: competition.id, events: [], problem: 'Every event already has entries or rounds.' }

  const ctx = { db, sqlite, user: null, defer: (task: () => void) => task() } as unknown as Ctx
  const at = new Date().toISOString()
  const used = usedBackNumbers(db)
  let back = 300
  const numbers: Array<{ id: string; backNumber: number }> = []
  const tag = `td-results-${competition.id}`

  db.transaction(() => {
    TEAMS.forEach((name, i) => {
      db.insert(t.teams)
        .values({ id: `td-results-team-${i + 1}`, name, contactName: 'Demo Coach', contactEmail: `results-demo-${i + 1}@testdata.example`, contactPhone: '0917 555 0000' })
        .onConflictDoNothing()
        .run()
    })

    chosen.forEach((event, n) => {
      const nth = chosen.filter((e) => e.isSolo === event.isSolo).indexOf(event)
      const year = birthYearFor(event.ageGroup)!
      const birthDate = `${year}-06-15`
      const pool = event.isSolo ? SOLOS.map((name) => [name]) : COUPLES.map((c) => [...c])
      const people = pool.slice(nth * FIELD, nth * FIELD + FIELD)
      const competitorIds = people.map((names, i) => {
        const id = `${tag}-e${event.number}-c${i + 1}`
        db.insert(t.competitors)
          .values({
            id,
            names,
            ageGroup: event.ageGroup as never,
            birthDate,
            teamId: `td-results-team-${(i % TEAMS.length) + 1}`,
            details: { province: 'Camarines Sur', coachId: null, dancers: names.map(() => ({ birthDate, address: 'Rizal Street, Naga City', email: '', phone: '' })), memberYear: 2026 },
          })
          .onConflictDoNothing()
          .run()
        db.insert(t.entries).values({ id: `${id}-entry`, eventId: event.id, competitorId: id }).onConflictDoNothing().run()
        while (used.has(back)) back++
        used.add(back)
        numbers.push({ id, backNumber: back })
        return id
      })

      // The event's own panel marks it; one is made only when the event has none
      const own = db.select().from(t.panels).where(eq(t.panels.eventId, event.id)).get()
      const members = own ? db.select({ id: t.panelMembers.adjudicatorId }).from(t.panelMembers).where(eq(t.panelMembers.panelId, own.id)).all().map((m) => m.id) : []
      if (!own) {
        const panelId = `${tag}-e${event.number}-panel`
        db.insert(t.panels).values({ id: panelId, eventId: event.id }).run()
        db.insert(t.panelMembers).values(fallback.map((a) => ({ panelId, adjudicatorId: a.id }))).run()
      }
      const panel = members.length > 0 ? members : fallback.map((a) => a.id)

      const roundId = `${tag}-e${event.number}-final`
      db.insert(t.rounds).values({ id: roundId, eventId: event.id, type: 'final', position: 1, recallNumber: null, status: 'published', publishedAt: at }).run()
      const heatId = `${roundId}-h1`
      db.insert(t.heats).values({ id: heatId, roundId, number: 1 }).run()
      db.insert(t.heatCompetitors).values(competitorIds.map((competitorId) => ({ heatId, competitorId }))).run()

      // Each adjudicator ranks the field by a shared strength plus their own opinion, so places are close but not unanimous
      const next = random(event.number * 7919 + n)
      const strength = competitorIds.map(() => next() * FIELD)
      for (const dance of event.dances) {
        for (const a of panel) {
          const ranked = [...competitorIds].map((id, i) => ({ id, score: strength[i]! + next() * 2.6 })).sort((x, y) => x.score - y.score)
          ranked.forEach((r, p) => {
            db.insert(t.marks).values({ id: `${roundId}-${a}-${dance}-${r.id}`, roundId, adjudicatorId: a, competitorId: r.id, dance, kind: 'placing', placing: p + 1, submittedAt: at }).run()
          })
        }
      }
      db.insert(t.submissions).values(panel.map((a) => ({ roundId, adjudicatorId: a, submittedAt: at }))).run()

      const round = db.select().from(t.rounds).where(and(eq(t.rounds.id, roundId))).get()!
      writeResults(ctx, round, event, 'td-seed')
    })
    numberSamples(db, numbers)
  })

  return { competitionId: competition.id, events: chosen.map((e) => e.number), problem: null }
}
