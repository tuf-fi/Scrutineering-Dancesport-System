import { loadConfig } from '../config.ts'
import { openDatabase } from './client.ts'
import { addResultsDemo } from './demoresults.ts'
import { runMigrations } from './migrate.ts'

// pnpm --filter @bis/backend db:demo-results [competition id]
// Adds published finals with results to two couple events and two solo events of the current competition (or the one named).
// Remove them with db:testdata:clear.
const config = loadConfig()
const { db, sqlite } = openDatabase(config.databasePath)
runMigrations(db)
const { competitionId, events, problem } = addResultsDemo(db, sqlite, process.argv[2])
sqlite.close()
if (problem) {
  console.error(problem)
  process.exit(1)
}
console.log(`Added finals with results to ${competitionId} in ${config.databasePath}: ${events.map((n) => `E${n}`).join(', ')}.`)
