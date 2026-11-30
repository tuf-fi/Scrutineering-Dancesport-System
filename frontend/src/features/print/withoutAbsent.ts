import type { SkatingRow } from '@bis/shared'

// The marks table as printed: couples who did not dance are left out, and the places below them close up
export function withoutAbsent(rows: SkatingRow[]): SkatingRow[] {
  const gone = rows.filter((r) => r.didNotDance)
  if (gone.length === 0) return rows
  return rows.filter((r) => !r.didNotDance).map((r) => ({ ...r, place: r.place - gone.filter((g) => g.place < r.place).length }))
}
