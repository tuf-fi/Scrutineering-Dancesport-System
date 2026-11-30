import type { Dance, RoundType } from './enums.ts'
import type { Id, Timestamp } from './types.ts'

// A couple recalled or placed who did not dance. The scrutineer asks for their removal and the chairperson confirms.
export type IncidentReason = 'absent' | 'withdrew'

// applied and undo_pending hide the couple from the public
export type IncidentStatus = 'pending' | 'applied' | 'undo_pending' | 'undone' | 'cancelled'

export const INCIDENT_NOTE_MIN = 3
export const INCIDENT_NOTE_MAX = 500

// A mark an adjudicator gave the couple; placing is null for an X
export interface IncidentMark {
  roundType: RoundType
  letter: string
  adjudicator: string
  dance: Dance
  placing: number | null
}

export interface PlaceRange {
  from: number
  to: number
}

// A competitor whose place or points change. after is null for the one removed; before is null for one being put back
export interface PlaceChange {
  competitorId: Id
  backNumber: number | null
  names: string[]
  before: PlaceRange | null
  after: PlaceRange | null
  pointsBefore: number
  pointsAfter: number
}

export interface IncidentStep {
  action: 'requested' | 'confirmed' | 'cancelled' | 'undo_requested' | 'undo_confirmed' | 'undo_cancelled'
  by: string
  at: Timestamp
  note: string | null
}

export interface Incident {
  id: Id
  competitionId: Id
  competitionName: string
  eventId: Id
  eventNumber: number
  dances: Dance[]
  ageGroup: string
  class: string
  competitorId: Id
  backNumber: number | null
  names: string[]
  reason: IncidentReason
  note: string
  status: IncidentStatus
  requestedAt: Timestamp
  marks: IncidentMark[]
  // While waiting for the chairperson: what confirming would change now. Otherwise what was changed.
  changes: PlaceChange[]
  // Why confirming would be refused now, when it would be
  blocked: string | null
  history: IncidentStep[]
}

export interface RemovalPreview {
  marks: IncidentMark[]
  changes: PlaceChange[]
}
