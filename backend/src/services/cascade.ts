import { Role, type DeleteImpact, type DeleteImpactItem, type DeleteKind } from '@bis/shared'
import { actor, fail, type Ctx } from '../core/context.ts'

// Deleting something that other rows depend on: what would go with it, and doing it. The delete functions refuse
// when there is related data unless they are told to cascade; the screens show this list first and then say so.
// People (dancers, adjudicators, athletes) and competitions are never deleted as a side effect:
// they are only taken off the event or competition that goes.

const ADMIN_ONLY: DeleteKind[] = ['competition', 'ageGroup', 'eventKind', 'class', 'adjudicator', 'staff']
const MAX_LINES = 300

const inList = (ids: string[]) => ids.map(() => '?').join(', ')

// ---- Reading

type Row = Record<string, unknown>
const rows = (ctx: Ctx, sql: string, ...args: unknown[]): Row[] => ctx.sqlite.prepare(sql).all(...(args as never[])) as Row[]
const count = (ctx: Ctx, sql: string, ...args: unknown[]): number => (ctx.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...(args as never[])) as { n: number }).n
const column = (ctx: Ctx, sql: string, ...args: unknown[]): string[] => rows(ctx, sql, ...args).map((r) => String(Object.values(r)[0]))
const namesOf = (json: unknown): string => {
  try {
    return (JSON.parse(String(json)) as string[]).join(' & ')
  } catch {
    return String(json)
  }
}

// An item with one line for each record that goes; a very long list is cut with a note
function listed(label: string, lines: string[], effect: 'delete' | 'change' = 'delete', hint?: string): DeleteImpactItem[] {
  if (lines.length === 0) return []
  const shown = lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `and ${lines.length - MAX_LINES} more`] : lines
  return [{ label, count: lines.length, lines: shown, effect, ...(hint ? { hint } : {}) }]
}
// An item that is only a number: marks, heat places and the like have nothing to read on their own
function counted(label: string, n: number): DeleteImpactItem[] {
  return n > 0 ? [{ label, count: n, lines: [], effect: 'delete' }] : []
}

function eventIdsOf(ctx: Ctx, kind: DeleteKind, id: string): string[] {
  if (kind === 'event') return [id]
  if (kind === 'competition') return column(ctx, 'SELECT id FROM events WHERE competition_id = ? ORDER BY number', id)
  if (kind === 'ageGroup') return column(ctx, 'SELECT id FROM events WHERE age_group = ? ORDER BY number', id)
  if (kind === 'eventKind') return column(ctx, 'SELECT id FROM events WHERE kind = ? ORDER BY number', id)
  if (kind === 'class') return column(ctx, 'SELECT id FROM events WHERE class = ? ORDER BY number', id)
  return []
}

const CATALOG = {
  ageGroup: ['age_groups', 'id', 'Age group'],
  eventKind: ['event_kinds', 'id', 'Kind'],
  class: ['event_classes', 'name', 'Class'],
} as const

function catalogInUse(ctx: Ctx, kind: keyof typeof CATALOG, id: string): boolean {
  if (eventIdsOf(ctx, kind, id).length > 0) return true
  if (kind === 'eventKind') return false
  if (kind === 'class') return count(ctx, 'ranking_points WHERE class = ?', id) > 0
  return count(ctx, 'ranking_points WHERE age_group = ?', id) > 0 || count(ctx, 'competitors WHERE age_group = ?', id) > 0
}

// "E12  Waltz, Juvenile 1, class E1, solo" for each event, and a short "E12" to point at it
function eventNames(ctx: Ctx, ids: string[]) {
  const groups = new Map(rows(ctx, 'SELECT id, name FROM age_groups').map((g) => [String(g.id), String(g.name)]))
  const full = new Map<string, string>()
  const short = new Map<string, string>()
  if (ids.length > 0) {
    for (const e of rows(ctx, `SELECT id, number, age_group, class, dances, is_solo FROM events WHERE id IN (${inList(ids)}) ORDER BY number`, ...ids)) {
      const dances = (JSON.parse(String(e.dances)) as string[]).map((d) => d.replace(/_/g, ' ')).join(', ')
      short.set(String(e.id), `E${e.number}`)
      full.set(String(e.id), `E${e.number}  ${dances}, ${groups.get(String(e.age_group)) ?? e.age_group}, class ${e.class}, ${e.is_solo ? 'solo' : 'couples'}`)
    }
  }
  return { full, short, of: (id: unknown) => short.get(String(id)) ?? '' }
}

// Events under the competition they belong to, newest competition first: event numbers repeat from one competition to the next.
// One line per competition, with its events beneath; the count is of events.
function byCompetition(ctx: Ctx, ids: string[], line: (eventId: string) => string, label: string, hint: string): DeleteImpactItem[] {
  if (ids.length === 0) return []
  const found = rows(ctx, `SELECT e.id, e.number, c.name AS competition, c.date FROM events e JOIN competitions c ON c.id = e.competition_id WHERE e.id IN (${inList(ids)})`, ...ids)
  const groups = new Map<string, { date: string; events: Row[] }>()
  for (const e of found) {
    const group = groups.get(String(e.competition)) ?? { date: String(e.date), events: [] }
    group.events.push(e)
    groups.set(String(e.competition), group)
  }
  const grouped = [...groups]
    .sort(([, a], [, b]) => b.date.localeCompare(a.date))
    .map(([title, g]) => ({ title, lines: g.events.sort((a, b) => Number(a.number) - Number(b.number)).map((e) => line(String(e.id))) }))
  return [{ label, count: ids.length, lines: [], effect: 'change', hint, groups: grouped }]
}

const ADJUDICATOR_LABEL = "a.letter || ' ' || a.name"

// What the events in the list carry. The entries go, the dancers stay; the panels' adjudicators are taken off, not deleted
function underEvents(ctx: Ctx, events: string[], withEvents = false): DeleteImpactItem[] {
  if (events.length === 0) return []
  const q = inList(events)
  const names = eventNames(ctx, events)
  const rounds = `SELECT id FROM rounds WHERE event_id IN (${q})`
  const entryRows = rows(ctx, `SELECT e.event_id, e.scratched, c.names FROM entries e JOIN competitors c ON c.id = e.competitor_id WHERE e.event_id IN (${q}) ORDER BY e.event_id, c.names`, ...events)
  const scratched = entryRows.filter((r) => r.scratched).length
  const panelRows = rows(ctx, `SELECT id, event_id FROM panels WHERE event_id IN (${q})`, ...events)
  return [
    ...(withEvents ? listed('Events', events.map((id) => names.full.get(id) ?? id)) : []),
    ...listed(
      scratched > 0 ? `Entries (${scratched} scratched)` : 'Entries',
      entryRows.map((r) => `${namesOf(r.names)}, ${names.of(r.event_id)}${r.scratched ? ' (scratched)' : ''}`),
    ),
    ...listed('Rounds', rows(ctx, `SELECT event_id, type, status FROM rounds WHERE event_id IN (${q}) ORDER BY event_id, position`, ...events).map((r) => `${names.of(r.event_id)}, ${r.type} (${r.status})`)),
    ...counted('Adjudicator marks', count(ctx, `marks WHERE round_id IN (${rounds})`, ...events)),
    ...counted('Submitted sheets', count(ctx, `submissions WHERE round_id IN (${rounds})`, ...events)),
    ...listed(
      'Results',
      rows(ctx, `SELECT r.event_id, r.place, c.names FROM results r JOIN competitors c ON c.id = r.competitor_id WHERE r.event_id IN (${q}) ORDER BY r.event_id, r.place`, ...events).map((r) => `${names.of(r.event_id)}, place ${r.place}: ${namesOf(r.names)}`),
    ),
    ...counted('Ranking points', count(ctx, `ranking_points WHERE event_id IN (${q})`, ...events)),
    ...listed(
      'Program lines',
      rows(ctx, `SELECT sequence, kind, event_id, round_type FROM program_slots WHERE event_id IN (${q}) ORDER BY sequence`, ...events).map((r) => `Line ${r.sequence}, ${r.kind} ${names.of(r.event_id)}${r.round_type ? ` ${r.round_type}` : ''}`),
    ),
    ...listed(
      'Adjudicators taken off the panel (they stay)',
      panelRows.flatMap((p) => column(ctx, `SELECT ${ADJUDICATOR_LABEL} FROM panel_members m JOIN adjudicators a ON a.id = m.adjudicator_id WHERE m.panel_id = ? ORDER BY length(a.letter), a.letter`, String(p.id)).map((who) => `${who}, ${names.of(p.event_id)}`)),
      'change',
    ),
  ]
}

// What a dancer's removal takes: their entries and results. Their marks and places go with them
function underCompetitors(ctx: Ctx, competitors: string[]): DeleteImpactItem[] {
  if (competitors.length === 0) return []
  const q = inList(competitors)
  const eventOf = eventNames(ctx, column(ctx, `SELECT DISTINCT event_id FROM entries WHERE competitor_id IN (${q})`, ...competitors))
  return [
    ...listed(
      'Entries',
      rows(ctx, `SELECT e.event_id, e.scratched, c.names FROM entries e JOIN competitors c ON c.id = e.competitor_id WHERE e.competitor_id IN (${q}) ORDER BY c.names`, ...competitors).map(
        (r) => `${namesOf(r.names)}, ${eventOf.of(r.event_id)}${r.scratched ? ' (scratched)' : ''}`,
      ),
    ),
    ...counted('Adjudicator marks', count(ctx, `marks WHERE competitor_id IN (${q})`, ...competitors)),
    ...counted('Results', count(ctx, `results WHERE competitor_id IN (${q})`, ...competitors)),
    ...counted('Ranking points', count(ctx, `ranking_points WHERE competitor_id IN (${q})`, ...competitors)),
    ...counted('Places in heats', count(ctx, `heat_competitors WHERE competitor_id IN (${q})`, ...competitors)),
    ...listed('Entry requests', rows(ctx, `SELECT requester_name FROM entry_requests WHERE competitor_id IN (${q})`, ...competitors).map((r) => String(r.requester_name))),
  ]
}

const paymentLines = (ctx: Ctx, where: string, id: string) =>
  rows(ctx, `SELECT p.late, p.reference_number, t.name AS team FROM payments p LEFT JOIN teams t ON t.id = p.team_id WHERE ${where}`, id).map(
    (r) => `${r.team ?? 'Payment'}${r.late ? ', late' : ''}${r.reference_number ? `, ref ${r.reference_number}` : ''}`,
  )

const coachedBy = (ctx: Ctx, coachId: string): Array<{ id: string; names: string }> =>
  rows(ctx, 'SELECT id, names, details FROM competitors WHERE details IS NOT NULL AND retired_at IS NULL')
    .filter((c) => {
      try {
        return (JSON.parse(String(c.details)) as { coachId?: string | null }).coachId === coachId
      } catch {
        return false
      }
    })
    .map((c) => ({ id: String(c.id), names: namesOf(c.names) }))

// ---- History: anything on record means the row is retired, not deleted

// An event counts as past once a round has started or its competition's day (Philippine time) is over
const STARTED_EVENTS =
  "SELECT event_id FROM rounds WHERE status <> 'pending' UNION SELECT e.id FROM events e JOIN competitions c ON c.id = e.competition_id WHERE c.date < date('now', '+8 hours')"
const STARTED_COMPETITIONS = `SELECT competition_id FROM events WHERE id IN (${STARTED_EVENTS})`

// Whether any of these events holds a record of what happened: it can then no longer be deleted
function hasPastRecords(ctx: Ctx, events: string[]): boolean {
  if (events.length === 0) return false
  const q = inList(events)
  return (
    count(ctx, `results WHERE event_id IN (${q})`, ...events) > 0 ||
    count(ctx, `ranking_points WHERE event_id IN (${q})`, ...events) > 0 ||
    count(ctx, `entries WHERE event_id IN (${q}) AND event_id IN (${STARTED_EVENTS})`, ...events) > 0 ||
    count(ctx, `rounds WHERE event_id IN (${q}) AND status <> 'pending'`, ...events) > 0
  )
}

function competitorHasHistory(ctx: Ctx, id: string): boolean {
  return (
    count(ctx, 'marks WHERE competitor_id = ?', id) > 0 ||
    count(ctx, 'results WHERE competitor_id = ?', id) > 0 ||
    count(ctx, 'ranking_points WHERE competitor_id = ?', id) > 0 ||
    count(ctx, `entries WHERE competitor_id = ? AND (payment_id IS NOT NULL OR event_id IN (${STARTED_EVENTS}))`, id) > 0
  )
}

const teamHasHistory = (ctx: Ctx, id: string): boolean =>
  count(ctx, 'payments WHERE team_id = ?', id) > 0 ||
  count(ctx, 'competitors WHERE team_id = ?', id) > 0 ||
  count(ctx, `competition_competitors WHERE team_id = ? AND competition_id IN (${STARTED_COMPETITIONS})`, id) > 0

const coachHasHistory = (ctx: Ctx, id: string): boolean =>
  count(ctx, 'coaches WHERE id = ? AND (membership_id IS NOT NULL OR member_year IS NOT NULL OR summit_year IS NOT NULL)', id) > 0 ||
  count(ctx, `competition_competitors WHERE coach_id = ? AND competition_id IN (${STARTED_COMPETITIONS})`, id) > 0

const plain = (name: string) => name.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()

// The dancers and couples carrying an athlete's name, and birth date when both are known. None when another account or
// record has the same name: then this one is a duplicate and the dancers belong to the other.
function dancersOfAthlete(ctx: Ctx, athleteId: string): string[] {
  const athlete = rows(ctx, 'SELECT name, birth_date FROM athletes WHERE id = ?', athleteId)[0]!
  const name = plain(String(athlete.name))
  const others = column(ctx, 'SELECT name FROM athletes WHERE id <> ? AND retired_at IS NULL UNION ALL SELECT name FROM athlete_records', athleteId)
  if (others.some((o) => plain(o) === name)) return []
  return rows(ctx, 'SELECT id, names, details FROM competitors WHERE retired_at IS NULL')
    .filter((c) => {
      const i = (JSON.parse(String(c.names)) as string[]).findIndex((n) => plain(n) === name)
      if (i < 0) return false
      const born = c.details ? (JSON.parse(String(c.details)) as { dancers?: Array<{ birthDate?: string }> }).dancers?.[i]?.birthDate : ''
      return !born || !athlete.birth_date || born === athlete.birth_date
    })
    .map((c) => String(c.id))
}

const athleteHasHistory = (ctx: Ctx, id: string): boolean =>
  count(ctx, "athletes WHERE id = ? AND (membership_id IS NOT NULL OR member_year IS NOT NULL OR membership_history <> '[]')", id) > 0 ||
  dancersOfAthlete(ctx, id).some((c) => competitorHasHistory(ctx, c))

const dancersOfTeam = (ctx: Ctx, id: string): string[] => rows(ctx, 'SELECT names FROM competitors WHERE team_id = ? AND retired_at IS NULL ORDER BY names', id).map((d) => namesOf(d.names))

// Events already started that a dancer registered this way entered
const danced = (ctx: Ctx, where: string, id: string): string[] =>
  column(
    ctx,
    `SELECT DISTINCT n.event_id FROM competition_competitors x JOIN events e ON e.competition_id = x.competition_id
     JOIN entries n ON n.event_id = e.id AND n.competitor_id = x.competitor_id WHERE ${where} AND e.id IN (${STARTED_EVENTS})`,
    id,
  )

function staysIn(ctx: Ctx, events: string[], hint: string): DeleteImpactItem[] {
  const names = eventNames(ctx, events)
  return byCompetition(ctx, events, (e) => names.full.get(e) ?? names.of(e), 'Stays in past results', hint)
}

function underRetired(ctx: Ctx, competitors: string[]): DeleteImpactItem[] {
  if (competitors.length === 0) return []
  const q = inList(competitors)
  const entered = (started: boolean) => column(ctx, `SELECT DISTINCT event_id FROM entries WHERE competitor_id IN (${q}) AND event_id ${started ? '' : 'NOT '}IN (${STARTED_EVENTS})`, ...competitors)
  const open = entered(false)
  const names = eventNames(ctx, open)
  return [
    ...listed('Dancers and couples', rows(ctx, `SELECT names FROM competitors WHERE id IN (${q})`, ...competitors).map((r) => namesOf(r.names)), 'change'),
    ...staysIn(ctx, entered(true), 'Their marks, places, points and printed sheets do not change.'),
    ...byCompetition(ctx, open, (e) => names.full.get(e) ?? names.of(e), 'Taken off these events', 'No round has started in these events, so the entry is removed.'),
  ]
}

export function deleteImpact(ctx: Ctx, kind: DeleteKind, id: string): DeleteImpact {
  const user = actor(ctx)
  if (ADMIN_ONLY.includes(kind) && user.role !== Role.Admin) return fail('Your account cannot do this.', 403)
  const one = (sql: string): Row | undefined => ctx.sqlite.prepare(sql).get(id) as Row | undefined
  const base = { kind, id, blocked: null as string | null }

  if (kind === 'event') {
    const row = one('SELECT number FROM events WHERE id = ?')
    if (!row) return fail('Event not found.', 404)
    if (hasPastRecords(ctx, [id])) return { ...base, name: `E${row.number}`, items: [], blocked: `E${row.number} has already been danced or its day has passed, so it is kept with its entries and results.` }
    return { ...base, name: `E${row.number}`, items: underEvents(ctx, [id]) }
  }
  if (kind === 'competition') {
    const row = one('SELECT name FROM competitions WHERE id = ?')
    if (!row) return fail('Competition not found.', 404)
    if (hasPastRecords(ctx, eventIdsOf(ctx, kind, id))) return { ...base, name: String(row.name), items: [], blocked: `${String(row.name)} is kept as a record: it has already been danced or its day has passed.` }
    return {
      ...base,
      name: String(row.name),
      items: [
        ...underEvents(ctx, eventIdsOf(ctx, kind, id), true),
        ...listed('Payments', paymentLines(ctx, 'p.competition_id = ?', id)),
        ...listed('Adjudicator PINs for this competition (the adjudicators stay)', column(ctx, `SELECT ${ADJUDICATOR_LABEL} FROM adjudicator_pins p JOIN adjudicators a ON a.id = p.adjudicator_id WHERE p.competition_id = ? ORDER BY length(a.letter), a.letter`, id), 'change'),
        ...listed('Entry requests', column(ctx, 'SELECT requester_name FROM entry_requests WHERE competition_id = ?', id)),
      ],
    }
  }
  // Deleting a kind, class or age group never takes records with it: one in use is only taken out of the choices
  if (kind === 'ageGroup' || kind === 'eventKind' || kind === 'class') {
    const [table, key, label] = CATALOG[kind]
    const row = one(`SELECT name FROM ${table} WHERE ${key} = ?`)
    if (!row) return fail(`${label} not found.`, 404)
    return {
      ...base,
      name: String(row.name),
      items: [],
      ...(catalogInUse(ctx, kind, id) ? { note: 'Events and results that use it stay as they are. It is only removed from the choices for new events.' } : {}),
    }
  }
  if (kind === 'team') {
    const row = one('SELECT name FROM teams WHERE id = ? AND retired_at IS NULL')
    if (!row) return fail('Team not found.', 404)
    const kept = teamHasHistory(ctx, id)
    return {
      ...base,
      name: String(row.name),
      ...(kept ? { note: 'Past results and payments keep this team’s name. The name can be used again.' } : {}),
      items: [
        ...staysIn(ctx, danced(ctx, 'x.team_id = ?', id), 'These results keep the team the dancers danced for.'),
        ...listed('Dancers left without a team (they stay)', dancersOfTeam(ctx, id), 'change', 'They cannot be entered again until moved to another team. Entries already made stay.'),
        ...listed('Payments (kept)', paymentLines(ctx, 'p.team_id = ?', id), 'change'),
        ...listed('Athletes left without a team (they stay)', column(ctx, 'SELECT name FROM athletes WHERE team_id = ? AND retired_at IS NULL ORDER BY name', id), 'change'),
        ...listed('Accounts left unlinked (they stay)', column(ctx, "SELECT name || ' (' || email || ')' FROM member_accounts WHERE role = 'team' AND (linked_id = ? OR claim_id = ?)", id, id), 'change'),
      ],
    }
  }
  if (kind === 'coach') {
    const row = one('SELECT name FROM coaches WHERE id = ? AND retired_at IS NULL')
    if (!row) return fail('Coach not found.', 404)
    return {
      ...base,
      name: String(row.name),
      ...(coachHasHistory(ctx, id) ? { note: 'Past competitions keep this coach on record. The name can be used again.' } : {}),
      items: [
        ...staysIn(ctx, danced(ctx, 'x.coach_id = ?', id), 'These competitions keep the coach on record.'),
        ...listed('Dancers left without a coach (they stay)', coachedBy(ctx, id).map((c) => c.names), 'change'),
        ...listed('Athletes left without a coach (they stay)', column(ctx, 'SELECT name FROM athletes WHERE coach_id = ? AND retired_at IS NULL ORDER BY name', id), 'change'),
        ...listed('Accounts left unlinked (they stay)', column(ctx, "SELECT name || ' (' || email || ')' FROM member_accounts WHERE role = 'coach' AND (linked_id = ? OR claim_id = ?)", id, id), 'change'),
      ],
    }
  }
  if (kind === 'competitor') {
    const row = one('SELECT names FROM competitors WHERE id = ? AND retired_at IS NULL')
    if (!row) return fail('Competitor not found.', 404)
    const kept = competitorHasHistory(ctx, id)
    return {
      ...base,
      name: namesOf(row.names),
      ...(kept ? { note: 'Results already on the board stay as they were. They come off events that have not started.' } : {}),
      items: kept ? underRetired(ctx, [id]) : underCompetitors(ctx, [id]),
    }
  }
  if (kind === 'staff') {
    const row = one('SELECT name, role, disabled FROM staff_users WHERE id = ? AND hidden = 0')
    if (!row) return fail('Staff account not found.', 404)
    if (count(ctx, 'results WHERE approved_by = ?', id) > 0) {
      const name = String((one('SELECT name FROM staff_users WHERE id = ?') as Row).name)
      return { ...base, name, items: [], blocked: `${name} approved results, and their name is printed on those sheets. Disable the account instead.` }
    }
    const admins = count(ctx, "staff_users WHERE role = 'admin' AND disabled = 0 AND hidden = 0")
    const blocked = id === user.id ? "You can't delete your own account." : row.role === Role.Admin && admins === 1 ? 'There must be at least one admin.' : null
    return { ...base, name: String(row.name), blocked, items: [] }
  }
  if (kind === 'athlete') {
    const row = one('SELECT name FROM athletes WHERE id = ? AND retired_at IS NULL')
    if (!row) return fail('Athlete not found.', 404)
    const dancers = dancersOfAthlete(ctx, id)
    const kept = athleteHasHistory(ctx, id)
    return {
      ...base,
      name: String(row.name),
      ...(kept ? { note: 'They can no longer sign in. Past results and membership payments stay, and the email can be used again.' } : {}),
      items: [...underRetired(ctx, dancers), ...(kept ? [] : counted('Notifications', count(ctx, 'notifications WHERE athlete_id = ?', id)))],
    }
  }
  const row = one('SELECT letter, name FROM adjudicators WHERE id = ?')
  if (!row) return fail('Adjudicator not found.', 404)
  const places = rows(ctx, 'SELECT p.event_id FROM panel_members m JOIN panels p ON p.id = m.panel_id WHERE m.adjudicator_id = ?', id)
  const open = places.filter((p) => !adjudicatorKept(ctx, String(p.event_id)))
  // Every started event they sit on, with the rounds they marked there
  const markedRounds = rows(
    ctx,
    `SELECT r.event_id, r.type, r.position FROM rounds r WHERE r.status <> 'pending' AND (
       r.id IN (SELECT round_id FROM round_adjudicators WHERE adjudicator_id = ?)
       OR r.id IN (SELECT round_id FROM submissions WHERE adjudicator_id = ?)
       OR r.id IN (SELECT round_id FROM marks WHERE adjudicator_id = ?)) ORDER BY r.position`,
    id, id, id,
  )
  const pastEvents = [...new Set([...places.filter((p) => adjudicatorKept(ctx, String(p.event_id))).map((p) => String(p.event_id)), ...markedRounds.map((r) => String(r.event_id))])]
  const names = eventNames(ctx, [...places.map((p) => String(p.event_id)), ...pastEvents])
  const kept = hasAdjudicatorHistory(ctx, id)
  const marks = count(ctx, 'marks WHERE adjudicator_id = ?', id)
  return {
    ...base,
    name: String(row.name),
    ...(kept ? { note: 'They come off panels that have not started. Results already on the board keep their letter, name and marks, and the letter can be given to someone new.' } : {}),
    items: [
      // First, so it is clear nothing already on the board changes
      ...byCompetition(
        ctx,
        pastEvents,
        (e) => {
          const played = markedRounds.filter((r) => String(r.event_id) === e).map((r) => String(r.type).replace(/_/g, ' '))
          return `${names.full.get(e) ?? names.of(e)}\n${played.length > 0 ? played.join(', ') : 'On the panel, no marks'}`
        },
        'Stays in past results',
        `${row.letter}, ${row.name} stays on ${pastEvents.length === 1 ? 'this event' : `these ${pastEvents.length} events`} as they were: the letter, the name and ${marks} ${marks === 1 ? 'mark' : 'marks'} given. Their results and printed sheets do not change.`,
      ),
      ...byCompetition(
        ctx,
        open.map((p) => String(p.event_id)),
        (e) => names.full.get(e) ?? names.of(e),
        'Taken off these panels',
        'Events where this adjudicator is on the panel and no round has started. They are removed from these panels; other adjudicators stay.',
      ),
      ...listed('PINs', column(ctx, 'SELECT c.name FROM adjudicator_pins p JOIN competitions c ON c.id = p.competition_id WHERE p.adjudicator_id = ?', id)),
    ],
  }
}

// ---- Doing it

const removeEvents = (ctx: Ctx, events: string[]) => {
  // The rounds, entries, marks, results, ranking points, panels and program lines follow by the database's own rules.
  // The dancers and adjudicators are not touched.
  for (const id of events) ctx.sqlite.prepare('DELETE FROM events WHERE id = ?').run(id)
}

export function removeCompetitors(ctx: Ctx, ids: string[]) {
  for (const id of ids) {
    for (const table of ['marks', 'heat_competitors', 'results', 'ranking_points']) ctx.sqlite.prepare(`DELETE FROM ${table} WHERE competitor_id = ?`).run(id)
    ctx.sqlite.prepare('DELETE FROM competitors WHERE id = ?').run(id)
  }
}

const run = (ctx: Ctx, sql: string, ...args: unknown[]) => void ctx.sqlite.prepare(sql).run(...(args as never[]))
const stamp = () => new Date().toISOString()

function removeCompetitor(ctx: Ctx, id: string) {
  if (!competitorHasHistory(ctx, id)) return removeCompetitors(ctx, [id])
  const open = `SELECT id FROM events WHERE id NOT IN (${STARTED_EVENTS})`
  run(ctx, `DELETE FROM heat_competitors WHERE competitor_id = ? AND heat_id IN (SELECT h.id FROM heats h JOIN rounds r ON r.id = h.round_id WHERE r.event_id IN (${open}))`, id)
  run(ctx, `DELETE FROM entries WHERE competitor_id = ? AND event_id IN (${open})`, id)
  run(ctx, `DELETE FROM competition_competitors WHERE competitor_id = ? AND competition_id NOT IN (SELECT e.competition_id FROM entries n JOIN events e ON e.id = n.event_id WHERE n.competitor_id = ?)`, id, id)
  run(ctx, "DELETE FROM entry_requests WHERE competitor_id = ? AND status = 'waiting'", id)
  run(ctx, 'UPDATE competitors SET retired_at = ? WHERE id = ?', stamp(), id)
}

function removeTeam(ctx: Ctx, id: string) {
  const kept = teamHasHistory(ctx, id)
  run(ctx, 'UPDATE athletes SET team_id = NULL WHERE team_id = ?', id)
  run(ctx, 'UPDATE athlete_records SET team_id = NULL WHERE team_id = ?', id)
  run(ctx, "UPDATE member_accounts SET linked_id = NULL WHERE role = 'team' AND linked_id = ?", id)
  run(ctx, "UPDATE member_accounts SET claim_id = NULL, claimed_at = NULL WHERE role = 'team' AND claim_id = ?", id)
  if (kept) return run(ctx, 'UPDATE teams SET retired_at = ? WHERE id = ?', stamp(), id)
  run(ctx, 'DELETE FROM teams WHERE id = ?', id)
}

function removeCoach(ctx: Ctx, id: string) {
  const kept = coachHasHistory(ctx, id)
  const update = ctx.sqlite.prepare('UPDATE competitors SET details = ? WHERE id = ?')
  for (const competitor of coachedBy(ctx, id)) {
    const row = ctx.sqlite.prepare('SELECT details FROM competitors WHERE id = ?').get(competitor.id) as { details: string }
    update.run(JSON.stringify({ ...(JSON.parse(row.details) as object), coachId: null }), competitor.id)
  }
  run(ctx, 'UPDATE athletes SET coach_id = NULL WHERE coach_id = ?', id)
  run(ctx, 'UPDATE athlete_records SET coach_id = NULL WHERE coach_id = ?', id)
  run(ctx, "UPDATE member_accounts SET linked_id = NULL WHERE role = 'coach' AND linked_id = ?", id)
  run(ctx, "UPDATE member_accounts SET claim_id = NULL, claimed_at = NULL WHERE role = 'coach' AND claim_id = ?", id)
  if (kept) return run(ctx, 'UPDATE coaches SET retired_at = ? WHERE id = ?', stamp(), id)
  run(ctx, 'DELETE FROM coaches WHERE id = ?', id)
}

function removeAthlete(ctx: Ctx, id: string) {
  const kept = athleteHasHistory(ctx, id)
  for (const competitor of dancersOfAthlete(ctx, id)) removeCompetitor(ctx, competitor)
  if (kept) return run(ctx, 'UPDATE athletes SET retired_at = ?, session_version = session_version + 1, request = NULL, change_request = NULL, claim_id = NULL, claimed_at = NULL WHERE id = ?', stamp(), id)
  run(ctx, 'DELETE FROM athletes WHERE id = ?', id)
}

// Everything that goes with the thing, in an order the database accepts. The caller has already checked who may do it.
export function removeCascade(ctx: Ctx, kind: DeleteKind, id: string) {
  if (kind === 'event') return removeEvents(ctx, [id])
  if (kind === 'competition') return void ctx.sqlite.prepare('DELETE FROM competitions WHERE id = ?').run(id)
  if (kind === 'ageGroup' || kind === 'eventKind' || kind === 'class') {
    const [table, key] = CATALOG[kind]
    const sql = catalogInUse(ctx, kind, id) ? `UPDATE ${table} SET retired = 1 WHERE ${key} = ?` : `DELETE FROM ${table} WHERE ${key} = ?`
    return void ctx.sqlite.prepare(sql).run(id)
  }
  if (kind === 'team') return removeTeam(ctx, id)
  if (kind === 'coach') return removeCoach(ctx, id)
  if (kind === 'competitor') return removeCompetitor(ctx, id)
  if (kind === 'staff') return void ctx.sqlite.prepare('DELETE FROM staff_users WHERE id = ?').run(id)
  if (kind === 'athlete') return removeAthlete(ctx, id)
  // The adjudicator comes off every panel not yet started and loses the PINs. Anyone who marked is kept, retired,
  // so the results, marks and sheets already on the board stay as they were.
  const keep = new Set((ctx.sqlite.prepare('SELECT p.event_id AS e FROM panel_members m JOIN panels p ON p.id = m.panel_id WHERE m.adjudicator_id = ?').all(id) as { e: string }[]).map((r) => r.e).filter((e) => adjudicatorKept(ctx, e)))
  const history = hasAdjudicatorHistory(ctx, id)
  for (const m of ctx.sqlite.prepare('SELECT p.event_id AS e, p.id AS panel FROM panel_members m JOIN panels p ON p.id = m.panel_id WHERE m.adjudicator_id = ?').all(id) as { e: string; panel: string }[]) {
    if (keep.has(m.e)) continue
    ctx.sqlite.prepare('DELETE FROM panel_members WHERE panel_id = ? AND adjudicator_id = ?').run(m.panel, id)
  }
  for (const s of ctx.sqlite.prepare('SELECT DISTINCT event_id AS e FROM round_sets WHERE adjudicator_id = ?').all(id) as { e: string }[]) {
    if (!keep.has(s.e)) ctx.sqlite.prepare('DELETE FROM round_sets WHERE event_id = ? AND adjudicator_id = ?').run(s.e, id)
  }
  ctx.sqlite.prepare('DELETE FROM adjudicator_pins WHERE adjudicator_id = ?').run(id)
  if (!history) return void ctx.sqlite.prepare('DELETE FROM adjudicators WHERE id = ?').run(id)
  ctx.sqlite.prepare('UPDATE adjudicators SET retired_at = ?, session_version = session_version + 1 WHERE id = ?').run(new Date().toISOString(), id)
}

// An event with a round already started keeps the panel it started with
const adjudicatorKept = (ctx: Ctx, eventId: string): boolean =>
  count(ctx, "rounds WHERE event_id = ? AND status <> 'pending'", eventId) > 0

// Whether anything on record says this adjudicator marked or was on the panel of a started event
function hasAdjudicatorHistory(ctx: Ctx, id: string): boolean {
  return (
    count(ctx, 'marks WHERE adjudicator_id = ?', id) > 0 ||
    count(ctx, 'submissions WHERE adjudicator_id = ?', id) > 0 ||
    count(ctx, 'round_adjudicators WHERE adjudicator_id = ?', id) > 0 ||
    (ctx.sqlite.prepare('SELECT p.event_id AS e FROM panel_members m JOIN panels p ON p.id = m.panel_id WHERE m.adjudicator_id = ?').all(id) as { e: string }[]).some((r) => adjudicatorKept(ctx, r.e))
  )
}

// What the audit log says about a delete that took other rows with it
export const impactSummary = (impact: DeleteImpact): string =>
  impact.items.filter((i) => i.effect === 'delete').map((i) => `${i.count} ${i.label.toLowerCase().replace(/ \(.*\)$/, '')}`).join(', ')

// The guard every delete function runs: a blocked delete never goes through, and anything with related data needs the caller to say so
export function confirmCascade(ctx: Ctx, kind: DeleteKind, id: string, cascade: boolean | undefined): DeleteImpact {
  const impact = deleteImpact(ctx, kind, id)
  if (impact.blocked) return fail(impact.blocked, 409)
  if (impact.items.length > 0 && !cascade) return fail(`${impact.name} has related data. Confirm to delete it too.`, 409)
  return impact
}
