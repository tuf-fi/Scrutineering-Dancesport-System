import { Role, type MemberCard, type CompetitorMember, type MemberCheck, type MyMemberCard } from '@bis/shared'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'
import { isStaff } from './shared.ts'

const year = () => new Date().getFullYear()

// A short code tied to one membership ID and this server's secret. It is printed in the card's QR code, so only someone
// holding the card (not anyone typing IDs in turn) sees the photo on the check page.
export const checkCode = (ctx: Ctx, membershipId: string) =>
  createHmac('sha256', ctx.config.cookieSecret).update(`member-card:${membershipId}`).digest('hex').slice(0, 16)

function codeMatches(ctx: Ctx, membershipId: string, code: unknown): boolean {
  if (typeof code !== 'string' || code.length !== 16) return false
  return timingSafeEqual(Buffer.from(code), Buffer.from(checkCode(ctx, membershipId)))
}

const nameMap = (rows: Array<{ id: string; name: string }>) => new Map(rows.map((r) => [r.id, r.name]))

function athleteCards(ctx: Ctx, ids?: string[]): MemberCard[] {
  const teams = nameMap(ctx.db.select({ id: t.teams.id, name: t.teams.name }).from(t.teams).all())
  const coaches = nameMap(ctx.db.select({ id: t.coaches.id, name: t.coaches.name }).from(t.coaches).all())
  const accounts = ctx.db
    .select()
    .from(t.athletes)
    .where(and(isNull(t.athletes.retiredAt), isNotNull(t.athletes.membershipId), ids ? inArray(t.athletes.id, ids) : undefined))
    .all()
  const records = ctx.db
    .select()
    .from(t.athleteRecords)
    .where(and(isNotNull(t.athleteRecords.membershipId), ids ? inArray(t.athleteRecords.id, ids) : undefined))
    .all()
    .map((r) => ({ ...r, photo: null }))
  return [...accounts, ...records].map((a) => ({
    kind: 'athlete' as const,
    id: a.id,
    membershipId: a.membershipId!,
    name: a.name,
    photo: a.photo,
    signature: 'signature' in a ? a.signature : null,
    birthDate: a.birthDate,
    teamName: (a.teamId && teams.get(a.teamId)) || '',
    province: a.province,
    coachName: (a.coachId && coaches.get(a.coachId)) || '',
    memberYear: a.memberYear,
    lastSummit: null,
    checkCode: checkCode(ctx, a.membershipId!),
  }))
}

function coachCards(ctx: Ctx, ids?: string[]): MemberCard[] {
  const rows = ctx.db
    .select()
    .from(t.coaches)
    .where(and(isNull(t.coaches.retiredAt), isNotNull(t.coaches.membershipId), ids ? inArray(t.coaches.id, ids) : undefined))
    .all()
  if (rows.length === 0) return []
  // The photo and province come from the coach's own account, once it is linked to the record
  const accounts = ctx.db
    .select()
    .from(t.memberAccounts)
    .where(and(eq(t.memberAccounts.role, 'coach'), inArray(t.memberAccounts.linkedId, rows.map((c) => c.id))))
    .all()
  return rows.map((c) => {
    const account = accounts.find((a) => a.linkedId === c.id && a.photo) ?? accounts.find((a) => a.linkedId === c.id)
    return {
      kind: 'coach' as const,
      id: c.id,
      membershipId: c.membershipId!,
      name: c.name,
      photo: account?.photo ?? null,
      signature: account?.signature ?? null,
      birthDate: account?.birthDate ?? '',
      teamName: '',
      province: account?.province ?? '',
      coachName: '',
      memberYear: c.memberYear,
      lastSummit: [...(c.summits ?? [])].sort().at(-1) ?? null,
      checkCode: checkCode(ctx, c.membershipId!),
    }
  })
}

const normal = (name: string) => name.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()

// The public page of the dancer with this name: their solo entry first, otherwise the couple with the most entries
function competitorOf(ctx: Ctx, name: string): string | undefined {
  const me = normal(name)
  const mine = ctx.db.select().from(t.competitors).where(isNull(t.competitors.retiredAt)).all().filter((c) => c.names.some((n) => normal(n) === me))
  const count = (id: string) => ctx.db.select({ id: t.entries.id }).from(t.entries).where(eq(t.entries.competitorId, id)).all().length
  return mine.map((c) => ({ id: c.id, solo: c.names.length === 1, n: count(c.id) })).filter((c) => c.n > 0).sort((a, b) => Number(b.solo) - Number(a.solo) || b.n - a.n)[0]?.id
}

const byName = (a: MemberCard, b: MemberCard) => a.name.localeCompare(b.name)

// The signed-in athlete's or coach's own card
export function getMyMemberCard(ctx: Ctx): MyMemberCard {
  const user = actor(ctx)
  if (user.role === Role.Athlete) return { card: athleteCards(ctx, [user.id])[0] ?? null, year: year() }
  const account = found(ctx.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.id, user.id)).get(), 'Account')
  if (account.role !== 'coach' || !account.linkedId) return { card: null, year: year() }
  return { card: coachCards(ctx, [account.linkedId])[0] ?? null, year: year() }
}

// Cards for the secretariat to print: the chosen athletes or coaches, or all of them. Only members with an ID are listed.
export function getMemberCards(ctx: Ctx, kind: 'athlete' | 'coach', ids?: string[]): MemberCard[] {
  if (kind !== 'athlete' && kind !== 'coach') return fail('Choose athletes or coaches.')
  const chosen = Array.isArray(ids) && ids.length > 0 ? ids.filter((id) => typeof id === 'string').slice(0, 1000) : undefined
  return (kind === 'athlete' ? athleteCards(ctx, chosen) : coachCards(ctx, chosen)).sort(byName)
}

// The public check behind a card's QR code
export function getMemberCheck(ctx: Ctx, membershipId: string, code?: string): MemberCheck {
  const id = typeof membershipId === 'string' ? membershipId.trim().toUpperCase() : ''
  if (!/^[AC]-\d{1,9}$/.test(id)) return fail('No member has this ID.', 404)
  const find = (cards: MemberCard[]) => cards.find((c) => c.membershipId === id)
  const card = id.startsWith('A-')
    ? find(athleteCardsById(ctx, id))
    : find(coachCards(ctx, ctx.db.select({ id: t.coaches.id }).from(t.coaches).where(eq(t.coaches.membershipId, id)).all().map((c) => c.id)))
  if (!card) return fail('No member has this ID.', 404)
  const own = ctx.user?.role === Role.Athlete ? ctx.user.id === card.id : ctx.user ? ctx.db.select().from(t.memberAccounts).where(and(eq(t.memberAccounts.id, ctx.user.id), eq(t.memberAccounts.linkedId, card.id))).get() !== undefined : false
  const trusted = codeMatches(ctx, id, code) || isStaff(ctx) || own
  return {
    kind: card.kind,
    membershipId: card.membershipId,
    name: card.name,
    teamName: card.teamName,
    memberYear: card.memberYear,
    year: year(),
    photo: trusted ? card.photo : null,
    ...(card.kind === 'athlete' ? { competitorId: competitorOf(ctx, card.name) } : {}),
    ...(trusted ? (card.kind === 'coach' ? { summits: coachSummits(ctx, card.id) } : {}) : {}),
    ...(isStaff(ctx) ? { recordId: card.id } : {}),
  }
}

const coachSummits = (ctx: Ctx, coachId: string) => [...(ctx.db.select({ s: t.coaches.summits }).from(t.coaches).where(eq(t.coaches.id, coachId)).get()?.s ?? [])].sort().reverse()

function athleteCardsById(ctx: Ctx, membershipId: string): MemberCard[] {
  const account = ctx.db.select({ id: t.athletes.id }).from(t.athletes).where(and(eq(t.athletes.membershipId, membershipId), isNull(t.athletes.retiredAt))).get()
  const record = ctx.db.select({ id: t.athleteRecords.id }).from(t.athleteRecords).where(eq(t.athleteRecords.membershipId, membershipId)).get()
  const ids = [account?.id, record?.id].filter((x): x is string => !!x)
  return ids.length === 0 ? [] : athleteCards(ctx, ids)
}

// The members among the dancers of one competitor, matched by name
export function getCompetitorMembers(ctx: Ctx, competitorId: string): CompetitorMember[] {
  const row = ctx.db.select().from(t.competitors).where(eq(t.competitors.id, String(competitorId))).get()
  if (!row) return fail('Competitor not found.', 404)
  const all = athleteCards(ctx)
  return row.names.flatMap((name) => {
    const card = all.find((c) => normal(c.name) === normal(name))
    return card ? [{ name: card.name, membershipId: card.membershipId, memberYear: card.memberYear, year: year() }] : []
  })
}

export const memberCards = { getMyMemberCard, getMemberCards, getMemberCheck, getCompetitorMembers }
