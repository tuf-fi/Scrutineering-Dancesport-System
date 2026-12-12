import type { Dance, Excuse, LivePick } from '@bis/shared'
import { and, eq } from 'drizzle-orm'
import { record } from '../core/audit.ts'
import { actor, fail, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'
import { now } from '../ids.ts'
import { backNumbers, excusedFrom, fieldOf, fullFieldOf, getEventRow, getRoundRow, roundAdjudicatorIds, roundAdvanced, roundsOfEvent } from './shared.ts'

// The round the excuse is about: the first one of the event that is not decided yet
const openRound = (ctx: Ctx, eventId: string) => roundsOfEvent(ctx, eventId).find((r) => !roundAdvanced(r.status))
const hasMarks = (ctx: Ctx, roundId: string) => ctx.db.select({ id: t.marks.id }).from(t.marks).where(eq(t.marks.roundId, roundId)).get() !== undefined

export const excuses = {
  // What each adjudicator of a round has picked: the sent marks, or what their phone has picked so far
  getLivePicks(ctx: Ctx, roundId: string): LivePick[] {
    const round = getRoundRow(ctx, roundId)
    const event = getEventRow(ctx, round.eventId)
    if (round.status !== 'marking' && round.status !== 'review') return []
    const field = new Set(fieldOf(ctx, round))
    const marks = ctx.db.select().from(t.marks).where(eq(t.marks.roundId, roundId)).all()
    const all = [...new Set([...marks.map((m) => m.competitorId), ...field])]
    const numbers = backNumbers(ctx, event.competitionId, all)
    const num = (id: string) => numbers.get(id) ?? null
    return roundAdjudicatorIds(ctx, round).map((adjudicatorId): LivePick => {
      const sent = marks.filter((m) => m.adjudicatorId === adjudicatorId)
      if (sent.length > 0) {
        return {
          adjudicatorId,
          state: 'submitted',
          dances: event.dances.map((dance) => ({
            dance: dance as Dance,
            numbers: sent.filter((m) => m.dance === dance).sort((a, b) => (a.placing ?? 0) - (b.placing ?? 0) || (num(a.competitorId) ?? 0) - (num(b.competitorId) ?? 0)).map((m) => num(m.competitorId)),
          })),
        }
      }
      const live = ctx.hub.picksOf(adjudicatorId)
      if (!live || live.roundId !== roundId) return { adjudicatorId, state: 'none', dances: [] }
      const dances = event.dances.map((dance) => ({ dance: dance as Dance, numbers: (live.picks[dance] ?? []).filter((id) => field.has(id)).map(num) }))
      return { adjudicatorId, state: dances.some((d) => d.numbers.length > 0) ? 'marking' : 'none', dances }
    })
  },

  getExcuses(ctx: Ctx, eventId: string): Excuse[] {
    const rows = ctx.db.select().from(t.excuses).where(eq(t.excuses.eventId, eventId)).all()
    if (rows.length === 0) return []
    const event = getEventRow(ctx, eventId)
    const numbers = backNumbers(ctx, event.competitionId, rows.map((r) => r.competitorId))
    const people = new Map(ctx.db.select().from(t.competitors).all().map((c) => [c.id, c]))
    const staff = new Map(ctx.db.select({ id: t.staffUsers.id, name: t.staffUsers.name }).from(t.staffUsers).all().map((s) => [s.id, s.name]))
    return rows
      .map((r) => ({ eventId, competitorId: r.competitorId, backNumber: numbers.get(r.competitorId) ?? null, names: people.get(r.competitorId)?.names ?? [], reason: r.reason, byName: staff.get(r.excusedBy) ?? null, at: r.excusedAt }))
      .sort((a, b) => (a.backNumber ?? Infinity) - (b.backNumber ?? Infinity))
  },

  // The number is out of the event's rounds that are not decided yet. Any marks already given to it are kept but not counted.
  excuseCompetitor(ctx: Ctx, eventId: string, competitorId: string, reason: string): void {
    const user = actor(ctx)
    const event = getEventRow(ctx, eventId)
    const round = openRound(ctx, eventId)
    if (!round) return fail('This event is finished. A couple who did not dance is reported on Incidents instead.', 409)
    const field = fullFieldOf(ctx, round)
    if (!field.includes(competitorId)) return fail('That number is not in the round that is being danced.', 404)
    if (excusedFrom(ctx, eventId).has(competitorId)) return fail('That number is already excused.', 409)
    const why = String(reason ?? '').replace(/\s+/g, ' ').trim()
    if (why.length < 3 || why.length > 200) return fail('Give the reason in a few words.')
    if (round.recallNumber === null && hasMarks(ctx, round.id)) return fail('Adjudicators have already placed this final, so a finalist cannot be excused now.', 409)
    const left = field.length - excusedFrom(ctx, eventId).size - 1
    if (round.recallNumber !== null && left <= round.recallNumber) return fail(`Excusing this number would leave ${left} couples, so the round could no longer recall ${round.recallNumber}.`, 409)
    ctx.db.insert(t.excuses).values({ eventId, competitorId, reason: why, excusedBy: user.id, excusedAt: now() }).run()
    // A change made earlier to who is recalled no longer applies to them
    ctx.db.delete(t.recallOverrides).where(and(eq(t.recallOverrides.roundId, round.id), eq(t.recallOverrides.competitorId, competitorId))).run()
    record(ctx.db, user.id, 'Excused a number', `Event ${event.number}, ${round.type}`, { after: { competitorId, reason: why } })
    ctx.defer(() => ctx.hub.floor(round.id))
  },

  // Puts the number back, while the round it was excused from is still open
  revokeExcuse(ctx: Ctx, eventId: string, competitorId: string): void {
    const user = actor(ctx)
    const event = getEventRow(ctx, eventId)
    const row = ctx.db.select().from(t.excuses).where(and(eq(t.excuses.eventId, eventId), eq(t.excuses.competitorId, competitorId))).get()
    if (!row) return fail('That number is not excused.', 404)
    const round = openRound(ctx, eventId)
    if (!round || !fullFieldOf(ctx, round).includes(competitorId)) {
      return fail('The round they were excused from is already approved, so they can no longer be put back. Report them on Incidents if needed.', 409)
    }
    if (round.recallNumber === null && hasMarks(ctx, round.id)) return fail('Adjudicators have already placed this final without them, so they cannot be put back.', 409)
    ctx.db.delete(t.excuses).where(and(eq(t.excuses.eventId, eventId), eq(t.excuses.competitorId, competitorId))).run()
    record(ctx.db, user.id, 'Revoked an excuse', `Event ${event.number}, ${round.type}`, { before: { competitorId, reason: row.reason } })
    ctx.defer(() => ctx.hub.floor(round.id))
  },
}
