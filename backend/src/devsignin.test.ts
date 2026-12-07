import { Role, type SessionUser } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadConfig } from './config.ts'
import { startTestApp, type TestApp } from './testing.ts'

// Dev sign-in: any role without a password, only where BIS_DEV_SIGN_IN allows it

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ env: { BIS_DEV_SIGN_IN: 'true' } })
})
afterAll(() => app.close())

const post = (url: string, payload: object = {}) => app.app.inject({ method: 'POST', url, payload })

describe('dev sign-in', () => {
  it('lists one account for every role that has one', async () => {
    const accounts = (await post('/api/auth/dev/accounts')).json().data as SessionUser[]
    const roles = accounts.map((a) => a.role)
    expect(new Set(roles).size).toBe(roles.length)
    expect(roles).toEqual(expect.arrayContaining([Role.Admin, Role.Scrutineer, Role.Adjudicator, Role.Athlete, Role.Coach, Role.Team]))
  })

  it('signs in as a role with no password', async () => {
    for (const role of [Role.Admin, Role.Adjudicator, Role.Athlete, Role.Team]) {
      const res = await post('/api/auth/dev', { role })
      expect(res.statusCode).toBe(200)
      const cookie = String(res.headers['set-cookie']).split(';')[0]!
      expect((await app.me(cookie))?.role).toBe(role)
    }
  })

  it('refuses a role with no account', async () => {
    expect((await post('/api/auth/dev', { role: 'nobody' })).statusCode).toBe(404)
  })

  it('is not there when turned off', async () => {
    const off = await startTestApp({ env: { BIS_DEV_SIGN_IN: 'false' } })
    expect((await off.app.inject({ method: 'POST', url: '/api/auth/dev', payload: { role: Role.Admin } })).statusCode).toBe(404)
    await off.close()
  })

  it('is off by default on a deployed server and on by default in development', () => {
    expect(loadConfig({ BIS_DEPLOYED: 'true', DATA_KEY: 'x'.repeat(32) }).devSignIn).toBe(false)
    expect(loadConfig({ NODE_ENV: 'production', COOKIE_SECRET: 's', DATA_KEY: 'x'.repeat(32) }).devSignIn).toBe(false)
    expect(loadConfig({}).devSignIn).toBe(true)
  })
})
