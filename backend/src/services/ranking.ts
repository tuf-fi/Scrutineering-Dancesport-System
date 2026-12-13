import { rankingPoints, type EliminatedPlace } from '@bis/scoring'
import { eq } from 'drizzle-orm'
import type { Ctx } from '../core/context.ts'
import type { Db } from '../db/client.ts'
import * as t from '../db/schema.ts'
import { newId } from '../ids.ts'
import { pointsRows } from './shared.ts'

// Works out an event's ranking points from its stored results and the current points table, and
// replaces what was stored. Used when a final is approved and when the admin edits the table.
export function recomputeEventPoints(ctx: Pick<Ctx, 'db'>, eventId: string) {
  const event = ctx.db.select().from(t.events).where(eq(t.events.id, eventId)).get()
  if (!event) return
  const rows = ctx.db.select().from(t.results).where(eq(t.results.eventId, eventId)).all()

  ctx.db.delete(t.rankingPoints).where(eq(t.rankingPoints.eventId, eventId)).run()
  if (!event.usesPoints) return
  for (const p of pointsForResults(ctx, rows)) {
    if (p.points === 0) continue
    ctx.db
      .insert(t.rankingPoints)
      .values({
        id: newId(),
        competitorId: p.competitorId,
        ageGroup: event.ageGroup,
        class: event.class,
        discipline: event.discipline,
        competitionId: event.competitionId,
        eventId,
        points: p.points,
      })
      .run()
  }
}

export type PlacedResult = Pick<typeof t.results.$inferSelect, 'competitorId' | 'placeFrom' | 'placeTo' | 'stage'>

// What each of an event's results is worth under the points table as it is now
export function pointsForResults(ctx: Pick<Ctx, 'db'>, rows: PlacedResult[]) {
  const finalists = rows
    .filter((r) => r.stage === 'final')
    .map((r) => ({ competitorId: r.competitorId, place: (r.placeFrom + r.placeTo) / 2, announcedPlace: r.placeFrom }))
  const eliminated: EliminatedPlace[] = rows
    .filter((r) => r.stage !== 'final')
    .map((r) => ({
      competitorId: r.competitorId,
      roundType: r.stage,
      from: r.placeFrom,
      to: r.placeTo,
      announcedPlace: r.placeFrom,
      place: (r.placeFrom + r.placeTo) / 2,
      xCount: null,
    }))

  return rankingPoints(pointsRows(ctx), finalists, eliminated)
}

// Events that count towards the rankings and have approved results but no stored points yet, such as results approved before the
// event was a ranking event or before the points table had values. Run at start-up, so the standings are never left behind.
export function recomputeMissingPoints(db: Db): number {
  const stored = new Set(db.selectDistinct({ id: t.rankingPoints.eventId }).from(t.rankingPoints).all().map((r) => r.id))
  const events = db
    .selectDistinct({ id: t.results.eventId })
    .from(t.results)
    .innerJoin(t.events, eq(t.events.id, t.results.eventId))
    .where(eq(t.events.usesPoints, true))
    .all()
    .filter((e) => !stored.has(e.id))
  for (const e of events) recomputeEventPoints({ db }, e.id)
  return events.length
}

export function recomputeAllPoints(ctx: Ctx) {
  const events = ctx.db.selectDistinct({ id: t.results.eventId }).from(t.results).all()
  for (const e of events) recomputeEventPoints(ctx, e.id)
}
