import type { Program, Redance, RoundRow } from '@bis/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from './auth/password.ts'
import { addRedanceDemo } from './db/demoredance.ts'
import * as t from './db/schema.ts'
import { TEST_PHOTO, startTestApp, type TestApp } from './testing.ts'

let app: TestApp
let admin: string
let chair: string

beforeAll(async () => {
  app = await startTestApp({ seed: false })
  for (const [id, role] of [['s-admin', 'admin'], ['s-chair', 'chairperson']] as const) {
    app.db.insert(t.staffUsers).values({ id, name: role, username: `${role}@sample.example`, role, passwordHash: hashPassword('pw-' + role), disabled: false }).run()
  }
  admin = await app.signIn.staff('admin', 'pw-admin')
  chair = await app.signIn.staff('chairperson', 'pw-chairperson')
  for (const letter of 'ABC') await app.ok('createAdjudicator', [{ name: `Adjudicator ${letter}`, letter, photo: TEST_PHOTO }], admin)
  expect(addRedanceDemo(app.db).missing).toEqual([])
})
afterAll(() => app.close())

describe('redance demo', () => {
  it('has a round to redance, a redance waiting, and its line in the program', async () => {
    const rounds = await app.ok<RoundRow[]>('getCompetitionRounds', ['td-redance-demo'], chair)
    expect(rounds.filter((r) => r.status === 'marking').map((r) => r.eventNumber)).toEqual([1, 2])

    const waiting = await app.ok<Redance[]>('getRedances', ['td-redance-demo-e2-round'], chair)
    expect(waiting).toHaveLength(1)
    expect(waiting[0]).toMatchObject({ heat: 2, doneAt: null, competitorIds: ['td-redance-competitor-5', 'td-redance-competitor-6'] })
    expect(waiting[0]!.required).toHaveLength(3)

    const program = await app.ok<Program>('getProgram', ['td-redance-demo'], chair)
    expect(program.rows.map((r) => r.kind)).toEqual(['round', 'round', 'redance', 'break', 'round', 'awarding'])
    expect(program.rows[2]!.label).toBe('Redance E2 · heat 2 · 2 couples')
  })

  it('lets the chairperson redance E1, which adds its line after E1', async () => {
    const made = await app.ok<Redance>('startRedance', ['td-redance-demo-e1-round', 1, 'Test', ['td-redance-competitor-1', 'td-redance-competitor-2']], chair)
    expect(made.required).toHaveLength(3)
    const program = await app.ok<Program>('getProgram', ['td-redance-demo'], chair)
    expect(program.rows.map((r) => r.kind).slice(0, 3)).toEqual(['round', 'redance', 'round'])
  })
})
