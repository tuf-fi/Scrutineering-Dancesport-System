import { ageGroupFits, birthYearsFit } from './ageGroup.ts'
import { kindOf, type Catalog } from './catalog.ts'
import { sameProvince } from './fees.ts'
import type { CompetitorDetails } from './types.ts'

type EligibleEvent = { number: number; isSolo: boolean; ageGroup: string; kind?: string; province?: string }
type EligibleCompetitor = { names: string[]; ageGroup?: string | null; details?: CompetitorDetails | null }

// Why this dancer or couple cannot enter the event, or null when they can
export function entryBlock(competitor: EligibleCompetitor, event: EligibleEvent, catalog: Pick<Catalog, 'kinds' | 'ageGroups'>): string | null {
  if ((competitor.names.length === 1) !== event.isSolo) return event.isSolo ? 'This is a solo event.' : 'This is a couple event.'
  const couple = competitor.names.length > 1
  // The age that counts is the older partner's birth year
  const birthYears = (competitor.details?.dancers ?? []).map((d) => Number(d.birthDate?.slice(0, 4))).filter((y) => y > 0)
  const age = birthYears.length === competitor.names.length ? birthYearsFit(event.ageGroup, birthYears, couple, catalog.ageGroups) : null
  if (age && !age.fits) return `E${event.number}: ${age.message}`
  // Without usable birth dates, the age group kept on the competitor is all there is to go by
  if (!age && competitor.ageGroup && !ageGroupFits(event.ageGroup, competitor.ageGroup, couple, catalog.ageGroups)) return 'This competitor is in a different age group.'
  if (kindOf(catalog.kinds, event.kind)?.closedToProvince && !sameProvince(competitor.details?.province, event.province)) {
    return `E${event.number} is closed to ${event.province}. This entry is from ${competitor.details?.province?.trim() || 'no province'}.`
  }
  return null
}
