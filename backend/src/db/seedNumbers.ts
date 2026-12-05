import { and, eq, isNull } from 'drizzle-orm'
import type { Db } from './client.ts'
import * as t from './schema.ts'

// Back numbers for sample data: given once the entries are in, in every competition the dancer entered
export function numberSamples(db: Db, numbers: Array<{ id: string; backNumber?: number | null }>) {
  for (const { id, backNumber } of numbers) {
    if (backNumber === null || backNumber === undefined) continue
    db.update(t.competitionCompetitors).set({ backNumber }).where(and(eq(t.competitionCompetitors.competitorId, id), isNull(t.competitionCompetitors.backNumber))).run()
  }
}

export const usedBackNumbers = (db: Db): Set<number> =>
  new Set(db.select({ n: t.competitionCompetitors.backNumber }).from(t.competitionCompetitors).all().map((r) => r.n).filter((n): n is number => n !== null))
