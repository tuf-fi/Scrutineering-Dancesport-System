import { loadConfig } from '../config.ts'
import { openDatabase } from './client.ts'
import { runMigrations } from './migrate.ts'
import { restoreBackNumbers } from './restore-back-numbers.ts'

// pnpm --filter @bis/backend db:restore-back-numbers           lists what would be put back
// pnpm --filter @bis/backend db:restore-back-numbers --apply   puts it back. Take a backup first.
const apply = process.argv.includes('--apply')
const config = loadConfig()
const { db, sqlite } = openDatabase(config.databasePath)
runMigrations(db)
const rows = sqlite.transaction(() => restoreBackNumbers(sqlite, apply))()
sqlite.close()
if (rows.length === 0) console.log('Nothing to put back: every back number on past results is as it was.')
for (const r of rows) {
  const line = `${r.competition} | ${r.names} | now ${r.current ?? 'none'} -> ${r.restored ?? 'none'}`
  if (r.current === null && r.restored === null) console.log(`MISSING  ${r.competition} | ${r.names} (${r.skipped})`)
  else console.log(r.skipped ? `SKIPPED  ${line} (${r.skipped})` : `${apply ? 'RESTORED' : 'WOULD RESTORE'}  ${line}`)
}
