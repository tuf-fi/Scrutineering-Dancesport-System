import type { IncidentReason } from '@bis/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '../api/index.ts'
import { useAuth } from '../stores/auth.ts'
import { usePoll } from './usePoll.ts'

const actor = () => useAuth.getState().user?.id ?? 'unknown'

export const useIncidents = () => useQuery({ queryKey: ['incidents'], queryFn: api.getIncidents, refetchInterval: usePoll(3000) })

export const useRemovalPreview = (eventId: string, competitorId: string) =>
  useQuery({
    queryKey: ['removal-preview', eventId, competitorId],
    queryFn: () => api.getRemovalPreview(eventId, competitorId),
    enabled: eventId !== '' && competitorId !== '',
    // A refusal is an answer, not a failure to retry
    retry: false,
  })

// A removal changes places, points and every round table, so everything on screen is read again
function useIncidentWrite<TVars>(mutationFn: (vars: TVars) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries() })
}

export const useRequestRemoval = () =>
  useIncidentWrite((v: { eventId: string; competitorId: string; reason: IncidentReason; note: string }) =>
    api.requestRemoval(actor(), v.eventId, v.competitorId, v.reason, v.note),
  )
export const useConfirmIncident = () => useIncidentWrite((id: string) => api.confirmIncident(actor(), id))
export const useCancelIncident = () => useIncidentWrite((id: string) => api.cancelIncident(actor(), id))
export const useRequestRemovalUndo = () => useIncidentWrite((v: { id: string; note: string }) => api.requestRemovalUndo(actor(), v.id, v.note))
