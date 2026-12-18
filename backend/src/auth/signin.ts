import { competitionIsNear, pickCurrentCompetition, Role, type AccountKind, type SessionUser } from '@bis/shared'
import { and, eq, sql, isNull } from 'drizzle-orm'
import { fail, type Ctx } from '../core/context.ts'
import { record } from '../core/audit.ts'
import * as t from '../db/schema.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { hashRecovery, verifyCode } from './totp.ts'
import { decryptSecret } from './vault.ts'

// Checked even when the account does not exist, so a wrong username takes as long as a wrong password
const DUMMY_HASH = hashPassword('not-a-real-password')

const STAFF_ROLES: Role[] = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson, Role.Compere, Role.Barker]

type StaffRow = typeof t.staffUsers.$inferSelect

// Whether a typed code is one of the account's one-time codes (an authenticator app's, or an unused recovery code), and
// what using it changes. Nothing is saved here: the caller saves it only once everything else has passed.
export type SecondStep = { ok: false } | { ok: true; step?: number; recovery?: string[] }
export function checkSecondStep(row: StaffRow, typed: string, dataKey: string): SecondStep {
  const secret = row.totpSecret ? decryptSecret(row.totpSecret, dataKey) : null
  const step = secret ? verifyCode(secret, typed, row.totpLastStep) : null
  if (step !== null) return { ok: true, step }
  const hash = hashRecovery(typed)
  if (row.totpRecovery.includes(hash)) return { ok: true, recovery: row.totpRecovery.filter((h) => h !== hash) }
  return { ok: false }
}

export function saveSecondStep(ctx: Ctx, row: StaffRow, used: Extract<SecondStep, { ok: true }>) {
  if (used.step !== undefined) ctx.db.update(t.staffUsers).set({ totpLastStep: used.step }).where(eq(t.staffUsers.id, row.id)).run()
  if (used.recovery) {
    ctx.db.update(t.staffUsers).set({ totpRecovery: used.recovery }).where(eq(t.staffUsers.id, row.id)).run()
    record(ctx.db, row.id, 'Signed in with a recovery code', row.name)
    // A recovery code is used once; the admin should know someone lost their phone
    ctx.hub.alert([Role.Admin], { title: 'Recovery code used', detail: `${row.name} signed in with a recovery code`, link: '/admin/staff' })
  }
}

const SECOND_STEP_NEEDED = 'Enter the 6-digit code from your authenticator app, or a recovery code.'

export function staffSession(ctx: Ctx, username: string, password: string, code?: string): SessionUser {
  const row = ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.username, username.trim().toLowerCase())).get()
  const ok = verifyPassword(password, row?.passwordHash ?? DUMMY_HASH)
  if (!row || !ok || row.disabled) return fail('Wrong email or password.', 401)
  if (row.totpEnabled) {
    // 428 asks for the code and is not counted as a wrong guess; a wrong code (401) is
    const typed = String(code ?? '').trim()
    if (!typed) return fail(SECOND_STEP_NEEDED, 428)
    const used = checkSecondStep(row, typed, ctx.config.dataKey)
    if (!used.ok) return fail('That code is not right.', 401)
    saveSecondStep(ctx, row, used)
  }
  return { id: row.id, name: row.name, role: row.role, ...(row.hidden ? { dev: true as const } : {}) }
}

const UNKNOWN_PIN = "That PIN isn't recognised. Check your PIN card and try again."

const longDate = (time: number) => new Date(time).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

// Why a real PIN is refused: every competition it belongs to is outside the window
function outsideWindow(matches: Array<{ name: string; date: string }>, days: number): string {
  const upcoming = matches.filter((m) => Date.parse(m.date) > Date.now()).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (upcoming) return `It's too early to sign in. Your PIN for ${upcoming.name} works from ${longDate(Date.parse(upcoming.date) - days * 86_400_000)}.`
  const latest = [...matches].sort((a, b) => b.date.localeCompare(a.date))[0]!
  return `This PIN has expired. It was for ${latest.name}, held on ${longDate(Date.parse(latest.date))}.`
}

// A PIN works only around its competition's date: a PIN found after the event is no use
export function adjudicatorSession(ctx: Ctx, pin: string): SessionUser {
  const matches = ctx.db
    .select({ adjudicatorId: t.adjudicatorPins.adjudicatorId, name: t.competitions.name, date: t.competitions.date })
    .from(t.adjudicatorPins)
    .innerJoin(t.competitions, eq(t.competitions.id, t.adjudicatorPins.competitionId))
    .where(eq(t.adjudicatorPins.pin, pin.trim()))
    .all()
  if (!matches.length) return fail(UNKNOWN_PIN, 401)
  const days = ctx.config.pinWindowDays
  const entry = pickCurrentCompetition(days === null ? matches : matches.filter((m) => competitionIsNear(m.date, days)))
  if (!entry) return fail(outsideWindow(matches, days!), 401)
  const adjudicator = ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, entry.adjudicatorId)).get()
  if (!adjudicator || adjudicator.retiredAt) return fail(UNKNOWN_PIN, 401)
  return { id: adjudicator.id, name: adjudicator.name, role: Role.Adjudicator, letter: adjudicator.letter }
}

// A membership ID such as A-00001 or C-00001 signs in like an email does
const MEMBERSHIP_ID = /^[AC]-\d+$/i

export function athleteSession(ctx: Ctx, email: string, password: string): SessionUser {
  const who = email.trim()
  const row = MEMBERSHIP_ID.test(who)
    ? ctx.db.select().from(t.athletes).where(and(eq(t.athletes.membershipId, who.toUpperCase()), isNull(t.athletes.retiredAt))).get()
    : ctx.db.select().from(t.athletes).where(and(eq(t.athletes.email, who.toLowerCase()), isNull(t.athletes.retiredAt))).get()
  const ok = verifyPassword(password, row?.passwordHash ?? DUMMY_HASH)
  if (!row || !ok) return fail('Wrong email or password.', 401)
  return { id: row.id, name: row.name, role: Role.Athlete }
}

export function memberSession(ctx: Ctx, role: 'coach' | 'team', email: string, password: string): SessionUser {
  const who = email.trim()
  // A coach's ID belongs to the coach record, so it reaches the account linked to that record
  const coach = role === 'coach' && MEMBERSHIP_ID.test(who) ? ctx.db.select().from(t.coaches).where(eq(t.coaches.membershipId, who.toUpperCase())).get() : undefined
  const row = coach
    ? ctx.db.select().from(t.memberAccounts).where(and(eq(t.memberAccounts.linkedId, coach.id), eq(t.memberAccounts.role, 'coach'))).get()
    : ctx.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.email, who.toLowerCase())).get()
  const ok = verifyPassword(password, row?.passwordHash ?? DUMMY_HASH)
  if (!row || !ok || row.role !== role) return fail('Wrong email or password.', 401)
  return { id: row.id, name: row.name, role }
}

// Development only: the first working account of each role, signed in without a password (see devSignIn in config.ts)
export function devAccounts(ctx: Ctx): SessionUser[] {
  const byName = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name))[0]
  const staff = ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.disabled, false)).all()
  const adjudicator = byName(ctx.db.select().from(t.adjudicators).where(isNull(t.adjudicators.retiredAt)).all())
  const athlete = byName(ctx.db.select().from(t.athletes).where(isNull(t.athletes.retiredAt)).all())
  const members = ctx.db.select().from(t.memberAccounts).all()
  const found: Array<SessionUser | undefined> = [
    ...STAFF_ROLES.map((role) => {
      const row = byName(staff.filter((s) => s.role === role))
      return row && { id: row.id, name: row.name, role }
    }),
    adjudicator && { id: adjudicator.id, name: adjudicator.name, role: Role.Adjudicator, letter: adjudicator.letter },
    athlete && { id: athlete.id, name: athlete.name, role: Role.Athlete },
    ...([Role.Coach, Role.Team] as const).map((role) => {
      const row = byName(members.filter((m) => m.role === role))
      return row && { id: row.id, name: row.name, role }
    }),
  ]
  return found.filter((u): u is SessionUser => Boolean(u))
}

const accountKind = (role: Role): AccountKind =>
  STAFF_ROLES.includes(role) ? 'staff' : role === Role.Athlete ? 'athlete' : role === Role.Coach || role === Role.Team ? 'member' : 'adjudicator'

// Raises an account's session version, which signs that person out everywhere: tokens carry the version they were made at
export function bumpSessionVersion(ctx: Ctx, kind: AccountKind, id: string) {
  if (kind === 'staff') ctx.db.update(t.staffUsers).set({ sessionVersion: sql`${t.staffUsers.sessionVersion} + 1` }).where(eq(t.staffUsers.id, id)).run()
  else if (kind === 'athlete') ctx.db.update(t.athletes).set({ sessionVersion: sql`${t.athletes.sessionVersion} + 1` }).where(eq(t.athletes.id, id)).run()
  else if (kind === 'member') ctx.db.update(t.memberAccounts).set({ sessionVersion: sql`${t.memberAccounts.sessionVersion} + 1` }).where(eq(t.memberAccounts.id, id)).run()
  else ctx.db.update(t.adjudicators).set({ sessionVersion: sql`${t.adjudicators.sessionVersion} + 1` }).where(eq(t.adjudicators.id, id)).run()
}

function sessionVersionOf(ctx: Ctx, kind: AccountKind, id: string): number {
  const row =
    kind === 'staff'
      ? ctx.db.select({ v: t.staffUsers.sessionVersion }).from(t.staffUsers).where(eq(t.staffUsers.id, id)).get()
      : kind === 'athlete'
        ? ctx.db.select({ v: t.athletes.sessionVersion }).from(t.athletes).where(eq(t.athletes.id, id)).get()
        : kind === 'member'
          ? ctx.db.select({ v: t.memberAccounts.sessionVersion }).from(t.memberAccounts).where(eq(t.memberAccounts.id, id)).get()
          : ctx.db.select({ v: t.adjudicators.sessionVersion }).from(t.adjudicators).where(eq(t.adjudicators.id, id)).get()
  return row?.v ?? 0
}

// The version a new token is made at. An adjudicator's PIN sign-in raises it first, so the phone signed in before is
// signed out: one phone at a time per adjudicator.
export function startVersion(ctx: Ctx, user: SessionUser): number {
  const kind = accountKind(user.role)
  if (kind === 'adjudicator') bumpSessionVersion(ctx, kind, user.id)
  return sessionVersionOf(ctx, kind, user.id)
}

// Who a signed token belongs to right now: an account that was deleted or disabled stops working at once
export function resolveSession(ctx: Ctx, given: Pick<SessionUser, 'id' | 'role'> & { sv?: number }): SessionUser | null {
  // A token made before the compere was renamed still says "mc"
  const claims = (given.role as string) === 'mc' ? { ...given, role: Role.Compere } : given
  const version = claims.sv ?? 0
  if (STAFF_ROLES.includes(claims.role)) {
    const row = ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.id, claims.id)).get()
    return row && !row.disabled && row.sessionVersion === version ? { id: row.id, name: row.name, role: row.role, ...(row.hidden ? { dev: true as const } : {}) } : null
  }
  if (claims.role === Role.Adjudicator) {
    const row = ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, claims.id)).get()
    return row && !row.retiredAt && row.sessionVersion === version ? { id: row.id, name: row.name, role: Role.Adjudicator, letter: row.letter } : null
  }
  if (claims.role === Role.Athlete) {
    const row = ctx.db.select().from(t.athletes).where(eq(t.athletes.id, claims.id)).get()
    return row && !row.retiredAt && row.sessionVersion === version ? { id: row.id, name: row.name, role: Role.Athlete } : null
  }
  if (claims.role === Role.Coach || claims.role === Role.Team) {
    const row = ctx.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.id, claims.id)).get()
    return row && row.role === claims.role && row.sessionVersion === version ? { id: row.id, name: row.name, role: row.role } : null
  }
  return null
}

// Counts wrong guesses per person and address, so a PIN or password cannot be tried over and over
export class AttemptLimiter {
  private readonly tries = new Map<string, { count: number; since: number }>()
  private readonly max: number
  private readonly windowMs: number

  constructor(max = 8, windowMs = 5 * 60_000) {
    this.max = max
    this.windowMs = windowMs
  }

  check(key: string) {
    const entry = this.tries.get(key)
    if (entry && Date.now() - entry.since > this.windowMs) this.tries.delete(key)
    if ((this.tries.get(key)?.count ?? 0) >= this.max) fail('Too many wrong attempts. Wait a few minutes and try again.', 429)
  }

  failed(key: string) {
    const entry = this.tries.get(key)
    this.tries.set(key, { count: (entry?.count ?? 0) + 1, since: entry?.since ?? Date.now() })
  }

  succeeded(key: string) {
    this.tries.delete(key)
  }
}
