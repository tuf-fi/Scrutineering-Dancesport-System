import type { StaffUser } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from './auth/password.ts'
import * as t from './db/schema.ts'
import { startTestApp, type TestApp } from './testing.ts'

// The hidden Dev account: an admin that is never listed, and opens the screens of every staff role

let app: TestApp
let dev = ''

beforeAll(async () => {
  app = await startTestApp()
  app.db.insert(t.staffUsers).values({ id: 'dev-1', name: 'Dev', username: 'dev@sample.example', role: 'admin', passwordHash: hashPassword('pw-dev'), disabled: false, hidden: true }).run()
  dev = await app.signIn.staff('dev', 'pw-dev')
})
afterAll(() => app.close())

describe('dev account', () => {
  it('signs in as an admin marked dev', async () => {
    expect(await app.me(dev)).toMatchObject({ role: 'admin', name: 'Dev', dev: true })
  })

  it('does not show in the staff accounts, and cannot be changed from there', async () => {
    const admin = await app.signIn.staff('admin')
    const list = await app.ok<StaffUser[]>('getStaffUsers', [], admin)
    expect(list.some((u) => u.name === 'Dev' || u.id === 'dev-1')).toBe(false)
    expect((await app.call('resetStaffPassword', ['dev-1'], admin)).status).toBe(404)
    expect((await app.call('deleteStaffUser', ['dev-1'], admin)).status).toBe(404)
  })

  it('can read the barker board and the announcer data', async () => {
    expect((await app.call('getBarkerBoard', [], dev)).status).toBe(200)
    expect((await app.call('getAnnouncements', [], dev)).status).toBe(200)
  })
})
