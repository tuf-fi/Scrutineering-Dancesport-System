import { frozenNumbers } from '../services/shared.ts'
import { newId, now } from '../ids.ts'
import type { Sqlite } from './client.ts'

export interface BackNumberRestore {
  competition: string
  names: string
  current: number | null
  restored: number | null
  // Why it was not put back, when it was not
  skipped?: string
}

// Back numbers changed or cleared on dancers who had already danced in a competition, before such numbers were frozen.
// The audit log keeps the number each change replaced, so the first change after the dancer's first round started
// holds the number that was on their results. Before back numbers belonged to a competition, one number was shared by
// all of them and the log names only the dancers; such a change counts for every competition they had danced in.
// Dancers on past results still without a number are listed too. Nothing is written unless apply is set.
export function restoreBackNumbers(sqlite: Sqlite, apply = false): BackNumberRestore[] {
  const found: BackNumberRestore[] = []
  const competitions = sqlite
    .prepare(`SELECT DISTINCT c.id, c.name FROM competitions c JOIN events e ON e.competition_id = c.id JOIN rounds r ON r.event_id = e.id WHERE r.status <> 'pending'`)
    .all() as Array<{ id: string; name: string }>
  const changes = sqlite.prepare(`SELECT target, "before", at FROM audit_log WHERE action = 'Set back number' ORDER BY at`).all() as Array<{ target: string; before: string | null; at: string }>
  // When the dancer first danced in the competition: the earliest started round of an event they are in
  const dancedAt = sqlite.prepare(
    `SELECT MIN(COALESCE(r.on_floor_at, r.published_at)) AS at FROM rounds r JOIN events e ON e.id = r.event_id
     WHERE e.competition_id = ? AND r.status <> 'pending' AND r.event_id IN (
       SELECT event_id FROM entries WHERE competitor_id = ? UNION SELECT event_id FROM results WHERE competitor_id = ?)`,
  )
  const competitors = sqlite.prepare('SELECT x.competitor_id AS id, x.back_number AS number, c.names FROM competition_competitors x JOIN competitors c ON c.id = x.competitor_id WHERE x.competition_id = ?')
  const update = sqlite.prepare('UPDATE competition_competitors SET back_number = ? WHERE competition_id = ? AND competitor_id = ?')
  const log = sqlite.prepare(`INSERT INTO audit_log (id, actor_id, action, target, "before", "after", at) VALUES (?, 'system', 'Restored back number', ?, ?, ?, ?)`)
  const namesOf = (json: string) => (JSON.parse(json) as string[]).join(' & ')

  for (const competition of competitions) {
    const frozen = frozenNumbers({ sqlite }, competition.id)
    const people = competitors.all(competition.id) as Array<{ id: string; number: number | null; names: string }>
    for (const person of people.filter((p) => frozen.has(p.id))) {
      const names = namesOf(person.names)
      const target = `${names}, ${competition.name}`
      // With no time on record there is no telling which change came after they danced
      const danced = (dancedAt.get(competition.id, person.id, person.id) as { at: string | null }).at
      const change = danced ? changes.find((c) => c.at >= danced && (c.target === target || c.target === names)) : undefined
      const was = change ? ((JSON.parse(change.before ?? '{}') as { backNumber?: number | null }).backNumber ?? null) : person.number
      if (was === person.number) {
        if (person.number === null) found.push({ competition: competition.name, names, current: null, restored: null, skipped: 'no number on record; type it in by hand' })
        continue
      }
      const row: BackNumberRestore = { competition: competition.name, names, current: person.number, restored: was }
      const holder = was === null ? undefined : people.find((p) => p.number === was && p.id !== person.id)
      if (holder) row.skipped = `${was} is now held by ${namesOf(holder.names)}`
      found.push(row)
      if (!apply || row.skipped) continue
      update.run(was, competition.id, person.id)
      person.number = was
      log.run(newId(), target, JSON.stringify({ backNumber: row.current }), JSON.stringify({ backNumber: was }), now())
    }
  }
  return found
}
