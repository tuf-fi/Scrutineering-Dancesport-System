import { Role, samplePhoto } from '@bis/shared'
import { eq } from 'drizzle-orm'
import { hashPassword, temporaryPassword } from '../auth/password.ts'
import { record } from '../core/audit.ts'
import { loadConfig } from '../config.ts'
import { newId } from '../ids.ts'
import { openDatabase } from './client.ts'
import { runMigrations } from './migrate.ts'
import * as t from './schema.ts'

// pnpm --filter @bis/backend staff:create-dev <email> [password]
// The hidden "Dev" account: an admin that opens every staff screen and is never listed under Staff accounts.
// Without a password, a temporary one is made and shown once.
const username = (process.argv[2] ?? '').trim().toLowerCase()
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) {
  console.error('Usage: staff:create-dev <email> [password]')
  process.exit(1)
}
const password = process.argv[3] || temporaryPassword()

const config = loadConfig()
const { db, sqlite } = openDatabase(config.databasePath)
runMigrations(db)
const existing = db.select().from(t.staffUsers).where(eq(t.staffUsers.username, username)).get()
if (existing) {
  console.error(`${username} is already used by another account.`)
  process.exit(1)
}
const id = newId()
db.insert(t.staffUsers).values({ id, name: 'Dev', username, role: Role.Admin, photo: samplePhoto('Dev'), passwordHash: hashPassword(password), disabled: false, hidden: true }).run()
record(db, id, 'Created a staff account', 'Dev')
console.log(`Dev account ready: ${username} / ${password}`)
sqlite.close()
