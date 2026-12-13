import { AgeGroup, Class, Discipline, type RankingPoint } from '@bis/shared'
import { describe, expect, it } from 'vitest'
import { availableClasses, categoriesOf, defaultCategory, rankCategory, groupsInUse } from './rankings.ts'

const J1_E1_LATIN = { ageGroup: AgeGroup.Junior1, class: Class.E1, discipline: Discipline.Latin }

let n = 0
const point = (
  competitorId: string,
  points: number,
  over: Partial<RankingPoint> = {},
): RankingPoint => ({
  id: `rp-${n++}`,
  competitorId,
  competitionId: 'comp-1',
  points,
  ...J1_E1_LATIN,
  ...over,
})

describe('defaultCategory', () => {
  const prefer = J1_E1_LATIN

  it('keeps the preferred category when it has points', () => {
    expect(defaultCategory([point('a', 5, { class: Class.C }), point('b', 5)], prefer)).toEqual(J1_E1_LATIN)
  })

  it('moves to the category that has points, so the page is never opened on an empty one', () => {
    const only = point('a', 5, { ageGroup: AgeGroup.Youth, class: Class.C, discipline: Discipline.Standard })
    expect(defaultCategory([only], prefer)).toEqual({ ageGroup: AgeGroup.Youth, class: Class.C, discipline: Discipline.Standard })
    expect(defaultCategory([], prefer)).toBeUndefined()
  })
})

describe('rankCategory', () => {
  it('adds up points across events and competitions, highest first', () => {
    const rows = rankCategory(
      [
        point('a', 5),
        point('a', 8, { competitionId: 'comp-2' }),
        point('b', 10),
        point('c', 3),
      ],
      J1_E1_LATIN,
    )
    expect(rows.map((r) => [r.competitorId, r.points, r.rank])).toEqual([
      ['a', 13, 1],
      ['b', 10, 2],
      ['c', 3, 3],
    ])
  })

  it('counts each competition once, however many events it had', () => {
    const [row] = rankCategory(
      [point('a', 4), point('a', 3), point('a', 2, { competitionId: 'comp-2' })],
      J1_E1_LATIN,
    )
    expect(row.competitions).toBe(2)
  })

  it('gives equal points the same rank and skips the next one', () => {
    const rows = rankCategory(
      [point('a', 10), point('b', 8), point('c', 8), point('d', 5)],
      J1_E1_LATIN,
    )
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 2, 4])
  })

  it('breaks the listing order of a tie by more competitions, then id, without changing the rank', () => {
    const rows = rankCategory(
      [point('b', 8), point('a', 4), point('a', 4, { competitionId: 'comp-2' })],
      J1_E1_LATIN,
    )
    expect(rows.map((r) => r.competitorId)).toEqual(['a', 'b'])
    expect(rows.map((r) => r.rank)).toEqual([1, 1])
  })

  it('keeps categories apart', () => {
    const rows = rankCategory(
      [
        point('a', 10),
        point('a', 7, { discipline: Discipline.Standard }),
        point('b', 6, { ageGroup: AgeGroup.Youth }),
        point('c', 4, { class: Class.D }),
      ],
      J1_E1_LATIN,
    )
    expect(rows.map((r) => r.competitorId)).toEqual(['a'])
    expect(rows[0].points).toBe(10)
  })

  it('returns nothing for a category with no points', () => {
    expect(rankCategory([point('a', 5)], { ...J1_E1_LATIN, ageGroup: AgeGroup.Senior })).toEqual([])
  })
})

describe('availableClasses', () => {
  it('lists classes that have data in the usual order', () => {
    const classes = availableClasses([point('a', 1, { class: Class.C }), point('b', 1), point('c', 1, { class: Class.D })])
    expect(classes).toEqual([Class.E1, Class.D, Class.C])
  })
})

describe('categoriesOf', () => {
  it('lists each category a competitor has points in once', () => {
    const cats = categoriesOf(
      [point('a', 1), point('a', 2), point('a', 3, { discipline: Discipline.Standard }), point('b', 9)],
      'a',
    )
    expect(cats).toHaveLength(2)
  })
})

describe('groupsInUse', () => {
  const group = (id: string, extra: { family?: string; retired?: boolean } = {}) => ({ id, name: id, short: id, bornFrom: null, bornTo: null, ...extra })
  const all = [group('youth'), group('old', { retired: true }), group('edited', { retired: true, family: 'live' }), group('live', { family: 'live' })]

  it('offers a deleted group only while it is used, and the live version of an edited one', () => {
    expect(groupsInUse(all, ['old', 'edited']).map((g) => g.id)).toEqual(['old', 'live'])
    expect(groupsInUse(all, ['youth']).map((g) => g.id)).toEqual(['youth'])
  })
})
