import type Database from 'better-sqlite3'

// Members marked paid before IDs existed, or put in the database directly, get their ID at startup, oldest first
export function giveMissingMembershipIds(sqlite: Database.Database): number {
  let given = 0
  const groups = [
    { prefix: 'A', tables: ['athletes', 'athlete_records'] },
    { prefix: 'C', tables: ['coaches'] },
  ]
  for (const { prefix, tables } of groups) {
    const used = tables.map((t) => `SELECT membership_id FROM ${t}`).join(' UNION ALL ')
    const top = sqlite.prepare(`SELECT max(CAST(substr(membership_id, 3) AS INTEGER)) AS n FROM (${used}) WHERE membership_id LIKE ?`).get(`${prefix}-%`) as { n: number | null }
    let n = top.n ?? 0
    for (const table of tables) {
      const missing = sqlite.prepare(`SELECT rowid AS r FROM ${table} WHERE member_year IS NOT NULL AND membership_id IS NULL ORDER BY rowid`).all() as { r: number }[]
      const give = sqlite.prepare(`UPDATE ${table} SET membership_id = ? WHERE rowid = ?`)
      for (const { r } of missing) {
        give.run(`${prefix}-${String(++n).padStart(5, '0')}`, r)
        given++
      }
    }
  }
  return given
}
