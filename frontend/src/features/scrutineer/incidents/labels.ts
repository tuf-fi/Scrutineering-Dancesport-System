import type { IncidentReason, IncidentStatus, IncidentStep } from '@bis/shared'
import type { BadgeTone } from '../../../components/ui/index.ts'

export const REASON_LABEL: Record<IncidentReason, string> = { absent: 'Absent', withdrew: 'Withdrew' }

export const STATUS_LABEL: Record<IncidentStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Waiting', tone: 'warning' },
  applied: { label: 'Removed', tone: 'success' },
  undo_pending: { label: 'Undo waiting', tone: 'warning' },
  undone: { label: 'Undone', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
}

export const STEP_LABEL: Record<IncidentStep['action'], string> = {
  requested: 'Removal requested',
  confirmed: 'Removal confirmed',
  cancelled: 'Request cancelled',
  undo_requested: 'Undo requested',
  undo_confirmed: 'Undo confirmed',
  undo_cancelled: 'Undo request cancelled',
}
