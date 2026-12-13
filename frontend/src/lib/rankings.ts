import { Class, type AgeGroup, type AgeGroupDef, type Discipline, type RankingPoint } from '@bis/shared'

export interface CategoryFilter {
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
}

export interface RankingRow {
  competitorId: string
  rank: number
  points: number
  // Different competitions the points came from
  competitions: number
}

const matches = (p: RankingPoint, f: CategoryFilter) =>
  p.ageGroup === f.ageGroup && p.class === f.class && p.discipline === f.discipline

// Totals each competitor's points in one category, highest first.
// Equal points share a rank, and the next rank skips (1, 2, 2, 4).
export function rankCategory(points: RankingPoint[], filter: CategoryFilter): RankingRow[] {
  const totals = new Map<string, { points: number; competitions: Set<string> }>()
  for (const p of points) {
    if (!matches(p, filter)) continue
    const entry = totals.get(p.competitorId) ?? { points: 0, competitions: new Set<string>() }
    entry.points += p.points
    entry.competitions.add(p.competitionId)
    totals.set(p.competitorId, entry)
  }

  const sorted = [...totals]
    .map(([competitorId, t]) => ({ competitorId, points: t.points, competitions: t.competitions.size }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.competitions - a.competitions ||
        a.competitorId.localeCompare(b.competitorId),
    )

  let rank = 0
  let previous: number | null = null
  return sorted.map((row, i) => {
    if (row.points !== previous) {
      rank = i + 1
      previous = row.points
    }
    return { ...row, rank }
  })
}

// The category the standings open on: the preferred one when it has points, else the nearest one that does, so the page never
// opens on an empty category (or a class the dropdown does not offer) while points exist elsewhere
export function defaultCategory(points: RankingPoint[], prefer: CategoryFilter): CategoryFilter | undefined {
  const row =
    points.find((p) => matches(p, prefer)) ??
    points.find((p) => p.discipline === prefer.discipline && p.ageGroup === prefer.ageGroup) ??
    points.find((p) => p.discipline === prefer.discipline) ??
    points[0]
  return row && { ageGroup: row.ageGroup, class: row.class, discipline: row.discipline }
}

// Classes that have any ranking data, in the order given (the usual E1, D, C, B, A unless the admin changed them)
export function availableClasses(points: RankingPoint[], order: Class[] = Object.values(Class)): Class[] {
  const present = new Set(points.map((p) => p.class))
  return order.filter((c) => present.has(c))
}

// The age groups to offer for the ids in use, one for each group and its older versions. A deleted group stays
// offered while something still uses it.
export function groupsInUse(all: AgeGroupDef[], used: Iterable<string>): AgeGroupDef[] {
  const familyOf = (g: AgeGroupDef) => g.family ?? g.id
  const picked = new Map<string, AgeGroupDef>()
  for (const id of used) {
    const group = all.find((g) => g.id === id)
    if (!group) continue
    const family = familyOf(group)
    picked.set(family, all.find((g) => !g.retired && familyOf(g) === family) ?? picked.get(family) ?? group)
  }
  return all.filter((g) => picked.get(familyOf(g)) === g)
}

// Every category a competitor has points in
export function categoriesOf(points: RankingPoint[], competitorId: string): CategoryFilter[] {
  const seen = new Map<string, CategoryFilter>()
  for (const p of points) {
    if (p.competitorId !== competitorId) continue
    seen.set(`${p.ageGroup}|${p.class}|${p.discipline}`, {
      ageGroup: p.ageGroup,
      class: p.class,
      discipline: p.discipline,
    })
  }
  return [...seen.values()]
}
