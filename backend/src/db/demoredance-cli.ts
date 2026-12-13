import { loadConfig } from '../config.ts'
import { openDatabase } from './client.ts'
import { addRedanceDemo } from './demoredance.ts'
import { runMigrations } from './migrate.ts'

// pnpm --filter @bis/backend db:demo-redance
// Adds one small test competition for redances. Needs adjudicators A, B and C. Remove it with db:testdata:clear.
const config = loadConfig()
const { db, sqlite } = openDatabase(config.databasePath)
runMigrations(db)
const { competitionId, missing } = addRedanceDemo(db)
sqlite.close()
if (missing.length > 0) {
  console.error(`Adjudicators ${missing.join(', ')} are missing. Add them first.`)
  process.exit(1)
}
console.log(`Added ${competitionId} to ${config.databasePath}. E1: all marks sent, press its redance icon. E2: a redance of two couples is waiting and sits in the program after E2.`)
