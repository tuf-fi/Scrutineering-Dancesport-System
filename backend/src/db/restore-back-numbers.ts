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
// The audit log keeps the number each change replaced: the first change after the dancer's first round started holds the
// number that was on their results. Nothing is written unless apply is set.
export function restoreBackNumbers(sqlite: Sqlite, apply = false): BackNumberRestore[] {
  const found: BackNumberRestore[] = []
  const competitions = sqlite
    .prepare(`SELECT DISTINCT c.id, c.name FROM competitions c JOIN events e ON e.competition_id = c.id JOIN rounds r ON r.event_id = e.id WHERE r.status <> 'pending'`)
    .all() as Array<{ id: string; name: string }>
  const changes = sqlite.prepare(`SELECT target, "before", at FROM audit_log WHERE action = 'Set back number' AND target LIKE ? ORDER BY at`)
  // When the dancer first danced in the competition: the earliest started round of an event they are in
  const dancedAt = sqlite.prepare(
    `SELECT MIN(COALESCE(r.on_floor_at, r.published_at)) AS at FROM rounds r JOIN events e ON e.id = r.event_id
     WHERE e.competition_id = ? AND r.status <> 'pending' AND r.event_id IN (
       SELECT event_id FROM entries WHERE competitor_id = ? UNION SELECT event_id FROM results WHERE competitor_id = ?)`,
  )
  const competitors = sqlite.prepare('SELECT x.competitor_id AS id, x.back_number AS number, c.names FROM competition_competitors x JOIN competitors c ON c.id = x.competitor_id WHERE x.competition_id = ?')
  const update = sqlite.prepare('UPDATE competition_competitors SET back_number = ? WHERE competition_id = ? AND competitor_id = ?')
  const log = sqlite.prepare(`INSERT INTO audit_log (id, actor_id, action, target, "before", "after", at) VALUES (?, 'system', 'Restored back number', ?, ?, ?, ?)`)

  for (const competition of competitions) {
    const frozen = frozenNumbers({ sqlite }, competition.id)
    const people = competitors.all(competition.id) as Array<{ id: string; number: number | null; names: string }>
    const byName = new Map(people.filter((p) => frozen.has(p.id)).map((p) => [(JSON.parse(p.names) as string[]).join(' & '), p]))
    const suffix = `, ${competition.name}`
    const seen = new Set<string>()
    for (const change of changes.all(`%${suffix}`) as Array<{ target: string; before: string | null; at: string }>) {
      if (!change.target.endsWith(suffix)) continue
      const names = change.target.slice(0, -suffix.length)
      const person = byName.get(names)
      if (!person || seen.has(person.id)) continue
      // With no time on record there is no telling which change came after they danced, so it is left alone
      const danced = (dancedAt.get(competition.id, person.id, person.id) as { at: string | null }).at
      if (!danced || change.at < danced) continue
      seen.add(person.id)
      const was = (JSON.parse(change.before ?? '{}') as { backNumber?: number | null }).backNumber ?? null
      if (was === person.number) continue
      const row: BackNumberRestore = { competition: competition.name, names, current: person.number, restored: was }
      const holder = was === null ? undefined : people.find((p) => p.number === was && p.id !== person.id)
      if (holder) row.skipped = `${was} is now held by ${(JSON.parse(holder.names) as string[]).join(' & ')}`
      found.push(row)
      if (!apply || row.skipped) continue
      update.run(was, competition.id, person.id)
      person.number = was
      log.run(newId(), `${names}${suffix}`, JSON.stringify({ backNumber: row.current }), JSON.stringify({ backNumber: was }), now())
    }
  }
  return found
}
