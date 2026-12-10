import { requireVerified } from './emailLinks.ts'
import { PayMethod, Role, type AthleteNotification, type PaymentMethod, type EntryRequest, type EntryRequestInput, type MemberRosterRow, type RegistrationQuote } from '@bis/shared'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { record } from '../core/audit.ts'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'
import { newId, now } from '../ids.ts'
import { readPaymentSettings } from '../paymentSettings.ts'
import { enterCompetitor, feesByEvent, quote, settlesOf } from './registration.ts'
import { checkEligible, checkNotStarted, createCompetitorEntry } from './secretariat.ts'
import { MAX_RECEIPT, PHOTO, clean, getCompetitorRow, getEventRow, currentCompetition, registrationsOf } from './shared.ts'

const ONLINE: PayMethod[] = [PayMethod.GCash, PayMethod.Maya, PayMethod.Bank]
const normal = (name: string) => name.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim()

type Requester = { id: string; role: 'team' | 'athlete'; name: string }

// Who is asking, and which dancers they may enter: a team its team's dancers, an athlete the couples and solos that carry their name
function requester(ctx: Ctx): Requester {
  const user = actor(ctx)
  if (user.role === Role.Team) return { id: user.id, role: 'team', name: user.name }
  if (user.role === Role.Athlete) return { id: user.id, role: 'athlete', name: user.name }
  return fail('Only a team or an athlete can send an entry request.', 403)
}

function mayEnter(ctx: Ctx, who: Requester, competitor: typeof t.competitors.$inferSelect): boolean {
  if (competitor.retiredAt) return false
  if (who.role === 'athlete') {
    const me = normal(ctx.db.select({ name: t.athletes.name }).from(t.athletes).where(eq(t.athletes.id, who.id)).get()?.name ?? who.name)
    return competitor.names.some((n) => normal(n) === me)
  }
  const member = ctx.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.id, who.id)).get()
  return Boolean(member?.linkedId) && competitor.teamId === member?.linkedId
}

// An athlete on the team: their account, or the secretariat's record of someone with no account yet
function teamAthlete(ctx: Ctx, teamId: string, id: string) {
  const account = ctx.db.select().from(t.athletes).where(and(eq(t.athletes.id, id), eq(t.athletes.teamId, teamId), isNull(t.athletes.retiredAt))).get()
  if (account) return account
  const kept = ctx.db.select().from(t.athleteRecords).where(and(eq(t.athleteRecords.id, id), eq(t.athleteRecords.teamId, teamId))).get()
  return kept && { ...kept, email: '' }
}

function mine(ctx: Ctx, competitorId: string) {
  const who = requester(ctx)
  const competitor = getCompetitorRow(ctx, competitorId)
  if (!mayEnter(ctx, who, competitor)) return fail('You can only enter your own dancers.', 403)
  return { who, competitor }
}

const toRow = (ctx: Ctx, r: typeof t.entryRequests.$inferSelect, withReceipt: boolean): EntryRequest => {
  const competitor = ctx.db.select({ names: t.competitors.names }).from(t.competitors).where(eq(t.competitors.id, r.competitorId)).get()
  const competition = ctx.db.select({ name: t.competitions.name }).from(t.competitions).where(eq(t.competitions.id, r.competitionId)).get()
  const events = r.eventIds.length === 0 ? [] : ctx.db.select({ number: t.events.number }).from(t.events).where(inArray(t.events.id, r.eventIds)).all()
  return {
    id: r.id,
    competitorId: r.competitorId,
    names: competitor?.names ?? [],
    competitionId: r.competitionId,
    competitionName: competition?.name ?? '',
    eventNumbers: events.map((e) => e.number).sort((a, b) => a - b),
    total: r.total,
    warnings: r.warnings,
    method: r.method,
    reference: r.reference,
    status: r.status,
    rejectedReason: r.rejectedReason,
    createdAt: r.createdAt,
    decidedAt: r.decidedAt,
    requesterRole: r.requesterRole,
    requesterName: r.requesterName,
    ...(r.receipt ? { receiptUrl: `/api/entry-request-receipt/${r.id}` } : {}),
    ...(withReceipt ? { receipt: r.receipt } : {}),
  }
}

// Tells whoever sent the request what was decided: a team through its account, an athlete through theirs
function tell(ctx: Ctx, r: typeof t.entryRequests.$inferSelect, note: Pick<AthleteNotification, 'kind' | 'title' | 'detail' | 'link'>) {
  const row = { id: newId(), ...note, createdAt: now(), readAt: null }
  if (r.requesterRole === 'team') ctx.db.insert(t.memberNotifications).values({ ...row, memberId: r.requesterId }).run()
  else ctx.db.insert(t.notifications).values({ ...row, athleteId: r.requesterId }).run()
  ctx.defer(() => ctx.hub.notify(r.requesterId))
}

const base = (r: { requesterRole: 'team' | 'athlete' }) => (r.requesterRole === 'team' ? '/team' : '/athlete')
// Who, where and which events, so a notification says which entry it is about: "Ana Cruz & Luis Cruz · Naga Cup 2027 · E6, E7"
const about = (ctx: Ctx, r: typeof t.entryRequests.$inferSelect) => {
  const shown = toRow(ctx, r, false)
  return `${shown.names.join(' & ')} · ${shown.competitionName} · ${shown.eventNumbers.map((n) => `E${n}`).join(', ')}`
}
const linkTo = (r: typeof t.entryRequests.$inferSelect) => `${base(r)}/requests?request=${r.id}`

export const entryRequests = {
  // The dancers and couples the signed-in team or athlete may enter
  getMyEntrants(ctx: Ctx): MemberRosterRow[] {
    const who = requester(ctx)
    const teams = new Map(ctx.db.select().from(t.teams).all().map((c) => [c.id, c.name]))
    // Back numbers are those of the competition happening now
    const current = currentCompetition(ctx)
    const registered = current ? registrationsOf(ctx, current.id) : null
    const entered = new Map<string, string[]>()
    // A scratched entry still blocks sending the event again, so it is greyed out too but not counted
    const taken = new Map<string, string[]>()
    for (const e of ctx.db.select().from(t.entries).all()) {
      taken.set(e.competitorId, [...(taken.get(e.competitorId) ?? []), e.eventId])
      if (!e.scratched) entered.set(e.competitorId, [...(entered.get(e.competitorId) ?? []), e.eventId])
    }
    const waiting = new Map<string, string[]>()
    for (const r of ctx.db.select().from(t.entryRequests).where(eq(t.entryRequests.status, 'waiting')).all()) waiting.set(r.competitorId, [...(waiting.get(r.competitorId) ?? []), ...r.eventIds])
    return ctx.db
      .select()
      .from(t.competitors)
      .all()
      .filter((c) => mayEnter(ctx, who, c))
      .map((c) => ({ competitorId: c.id, names: c.names, ageGroup: c.ageGroup, backNumber: registered?.get(c.id)?.backNumber ?? null, teamName: teams.get(c.teamId) ?? '', entries: entered.get(c.id)?.length ?? 0, enteredEventIds: taken.get(c.id) ?? [], waitingEventIds: waiting.get(c.id) ?? [], birthDates: c.details?.dancers.map((d) => d.birthDate ?? '') ?? [], province: c.details?.province ?? '' }))
      .sort((a, b) => (a.names[0] ?? '').localeCompare(b.names[0] ?? ''))
  },

  // A team pairs athletes on its list into a dancer or couple it can enter. Their details come from their own records, so
  // nothing is typed twice; the entries still wait for the secretariat.
  addMyEntrant(ctx: Ctx, athleteIds: string[]): MemberRosterRow {
    requireVerified(ctx)
    const who = requester(ctx)
    const teamId = ctx.db.select().from(t.memberAccounts).where(eq(t.memberAccounts.id, who.id)).get()?.linkedId
    if (!teamId) return fail('Your account is not linked to a team yet.', 409)
    const ids = Array.isArray(athleteIds) ? [...new Set(athleteIds.map(String))] : []
    if (ids.length < 1 || ids.length > 2) return fail('Choose one dancer, or two for a couple.')
    const people = ids.map((id) => teamAthlete(ctx, teamId, id) ?? fail('You can only add athletes on your own team.', 403))
    const years = people.map((p) => p.memberYear)
    const memberYear = years.every((y) => y !== null && y === years[0]) ? years[0]! : null
    const coachId = people.map((p) => p.coachId).find((id) => id && ctx.db.select().from(t.coaches).where(and(eq(t.coaches.id, id), isNull(t.coaches.retiredAt))).get()) ?? null
    const row = createCompetitorEntry(ctx, {
      names: people.map((p) => p.name),
      teamId,
      details: {
        province: people.find((p) => p.province)?.province ?? '',
        coachId,
        dancers: people.map((p) => ({ birthDate: p.birthDate, gender: '', address: p.address, email: p.email, phone: p.phone })),
        memberYear,
        memberMonth: null,
      },
    })
    const team = ctx.db.select({ name: t.teams.name }).from(t.teams).where(eq(t.teams.id, teamId)).get()
    return { competitorId: row.id, names: row.names, ageGroup: null, backNumber: null, teamName: team?.name ?? '', entries: 0, enteredEventIds: [], waitingEventIds: [], birthDates: row.details?.dancers.map((d) => d.birthDate ?? '') ?? [], province: row.details?.province ?? '' }
  },

  // Where to send the money, as the organizer set it
  getEntryPaymentMethods(ctx: Ctx): PaymentMethod[] {
    requester(ctx)
    return readPaymentSettings(ctx.sqlite).methods
  },

  quoteMyEntries(ctx: Ctx, competitorId: string, eventIds: string[]): RegistrationQuote {
    mine(ctx, competitorId)
    const { lines, total, warnings } = quote(ctx, competitorId, eventIds)
    return { lines, total, warnings }
  },

  submitEntryRequest(ctx: Ctx, input: EntryRequestInput): EntryRequest {
    requireVerified(ctx)
    const { who, competitor } = mine(ctx, input?.competitorId)
    const eventIds = [...new Set(Array.isArray(input.eventIds) ? input.eventIds.map(String) : [])]
    const priced = quote(ctx, competitor.id, eventIds)
    // A free competition needs no payment method or screenshot
    const paying = priced.paymentRequired
    if (paying && !ONLINE.includes(input.method)) return fail('Choose GCash, Maya or bank. Cash is paid at the venue.')
    const receipt = paying && typeof input.receipt === 'string' ? input.receipt : ''
    if (paying && !receipt) return fail('Send a screenshot of your payment.')
    if (paying && (!PHOTO.test(receipt) || receipt.length > MAX_RECEIPT)) return fail('Send the screenshot as a JPEG, PNG or WebP picture.')
    const reference = paying ? clean(input.reference).slice(0, 60) : ''
    for (const id of eventIds) {
      const event = getEventRow(ctx, id)
      checkEligible(ctx, competitor.id, event)
      if (ctx.db.select().from(t.entries).where(and(eq(t.entries.eventId, id), eq(t.entries.competitorId, competitor.id))).get()) {
        return fail(`Already entered in E${event.number}.`, 409)
      }
      checkNotStarted(ctx, id)
    }
    const waiting = ctx.db.select().from(t.entryRequests).where(and(eq(t.entryRequests.competitorId, competitor.id), eq(t.entryRequests.status, 'waiting'))).all()
    if (waiting.some((r) => r.eventIds.some((id) => eventIds.includes(id)))) return fail('An entry request for one of these events is already waiting.', 409)

    const row: typeof t.entryRequests.$inferInsert = {
      id: newId(),
      requesterId: who.id,
      requesterRole: who.role,
      requesterName: who.name,
      competitorId: competitor.id,
      competitionId: getEventRow(ctx, eventIds[0]!).competitionId,
      eventIds,
      total: priced.total,
      charge: paying ? { fees: feesByEvent(priced.lines), settles: settlesOf(priced, competitor.id) } : null,
      warnings: priced.warnings,
      method: paying ? input.method : PayMethod.Unpaid,
      reference,
      receipt,
      status: 'waiting',
      rejectedReason: null,
      createdAt: now(),
      decidedAt: null,
      decidedBy: null,
    }
    ctx.db.insert(t.entryRequests).values(row).run()
    ctx.defer(() => ctx.hub.alert([Role.Secretariat, Role.Admin], { title: 'New entry request', detail: `${competitor.names.join(' & ')} · ${who.name}`, link: `/secretariat/entry-requests?request=${row.id}` }))
    record(ctx.db, who.id, 'Sent an entry request', competitor.names.join(' & '), { after: { events: eventIds.length, total: priced.total } })
    return toRow(ctx, row as typeof t.entryRequests.$inferSelect, false)
  },

  // Their own requests, newest first; the screenshot stays out of the list
  getMyEntryRequests(ctx: Ctx): EntryRequest[] {
    const who = requester(ctx)
    return ctx.db
      .select()
      .from(t.entryRequests)
      .where(eq(t.entryRequests.requesterId, who.id))
      .orderBy(desc(t.entryRequests.createdAt))
      .all()
      .map((r) => toRow(ctx, r, false))
  },

  cancelEntryRequest(ctx: Ctx, id: string): void {
    const who = requester(ctx)
    const row = found(ctx.db.select().from(t.entryRequests).where(and(eq(t.entryRequests.id, id), eq(t.entryRequests.requesterId, who.id))).get(), 'Entry request')
    if (row.status !== 'waiting') return fail('This request was already decided.', 409)
    ctx.db.delete(t.entryRequests).where(eq(t.entryRequests.id, row.id)).run()
  },

  // ---- The secretariat's side ----

  getEntryRequests(ctx: Ctx): EntryRequest[] {
    return ctx.db
      .select()
      .from(t.entryRequests)
      .orderBy(desc(t.entryRequests.createdAt))
      .all()
      .map((r) => toRow(ctx, r, true))
      .sort((a, b) => Number(b.status === 'waiting') - Number(a.status === 'waiting'))
  },

  // The screenshot checks out: the entries and the payment are made, with the receipt kept on the payment
  approveEntryRequest(ctx: Ctx, id: string): EntryRequest[] {
    const row = found(ctx.db.select().from(t.entryRequests).where(eq(t.entryRequests.id, id)).get(), 'Entry request')
    if (row.status !== 'waiting') return fail('This request was already decided.', 409)
    // The price the sender was shown is what they paid, whatever the fees are now. Requests sent before it was kept
    // keep their total.
    const charge = () => row.charge ?? { fees: {}, settles: settlesOf(quote(ctx, row.competitorId, row.eventIds), row.competitorId) }
    const agreed = row.total > 0 ? { total: row.total, warnings: row.warnings, charge: charge() } : undefined
    const result = enterCompetitor(ctx, { competitorId: row.competitorId, eventIds: row.eventIds, method: row.method, reference: row.reference }, row.receipt, agreed)
    ctx.db.update(t.entryRequests).set({ status: 'approved', decidedAt: now(), decidedBy: actor(ctx).id }).where(eq(t.entryRequests.id, row.id)).run()
    record(ctx.db, actor(ctx).id, 'Approved an entry request', row.requesterName, { after: { paymentId: result.paymentId, total: result.total } })
    const events = `${row.eventIds.length} ${row.eventIds.length === 1 ? 'event' : 'events'}`
    tell(ctx, row, { kind: 'entry_approved', title: 'Entry approved', detail: `${about(ctx, row)}. Entered in ${events}.${result.paymentId ? ` Payment of ₱${result.total.toLocaleString('en-PH')} received.` : ''}`, link: linkTo(row) })
    return entryRequests.getEntryRequests(ctx)
  },

  rejectEntryRequest(ctx: Ctx, id: string, reason: string): EntryRequest[] {
    const row = found(ctx.db.select().from(t.entryRequests).where(eq(t.entryRequests.id, id)).get(), 'Entry request')
    if (row.status !== 'waiting') return fail('This request was already decided.', 409)
    const rejectedReason = clean(reason).slice(0, 200)
    if (!rejectedReason) return fail('Say why it is turned down, so they can fix it.')
    ctx.db.update(t.entryRequests).set({ status: 'rejected', rejectedReason, decidedAt: now(), decidedBy: actor(ctx).id }).where(eq(t.entryRequests.id, row.id)).run()
    record(ctx.db, actor(ctx).id, 'Turned down an entry request', row.requesterName, { before: { rejectedReason } })
    tell(ctx, row, { kind: 'entry_rejected', title: 'Entry not approved', detail: `${about(ctx, row)}. Reason: ${rejectedReason}`, link: linkTo(row) })
    return entryRequests.getEntryRequests(ctx)
  },
}
