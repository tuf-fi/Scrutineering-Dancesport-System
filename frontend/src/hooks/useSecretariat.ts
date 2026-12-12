import type { DeleteKind, TeamInput, CoachInput, CompetitorDetails, RegistrationInput, RoundPlanInput } from '@bis/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '../api/index.ts'
import { useAuth } from '../stores/auth.ts'

const actor = () => useAuth.getState().user?.id ?? 'unknown'

export const useCompetitionEntries = (competitionId: string) =>
  useQuery({
    queryKey: ['competition-entries', competitionId],
    queryFn: () => api.getCompetitionEntries(competitionId),
  })

export const useEntryRows = (eventId: string) =>
  useQuery({ queryKey: ['entry-rows', eventId], queryFn: () => api.getEntryRows(eventId) })

// With a competition: its back numbers and teams
export const useCompetitorRows = (competitionId?: string) =>
  useQuery({ queryKey: ['competitor-rows', competitionId ?? ''], queryFn: () => api.getCompetitorRows(competitionId) })

export function useEventCompetitorRows(eventId: string) {
  const event = useQuery({ queryKey: ['event', eventId], queryFn: () => api.getEvent(eventId), enabled: Boolean(eventId) })
  const competitionId = event.data?.competitionId
  const people = useQuery({ queryKey: ['competitor-rows', competitionId], queryFn: () => api.getCompetitorRows(competitionId), enabled: Boolean(competitionId) })
  return {
    data: people.data,
    isLoading: event.isLoading || people.isLoading,
    isError: event.isError || people.isError,
    refetch: () => Promise.all([event.refetch(), people.refetch()]),
  }
}

export const useLateEntries = (competitionId: string) =>
  useQuery({ queryKey: ['late-entries', competitionId], queryFn: () => api.getLateEntries(competitionId) })

export const useSchedule = (competitionId: string) =>
  useQuery({ queryKey: ['schedule', competitionId], queryFn: () => api.getSchedule(competitionId) })

// Runs a write, then refreshes the queries it affects
function useWrite<TVars, TData>(mutationFn: (vars: TVars) => Promise<TData>, invalidates: string[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => Promise.all(invalidates.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  })
}

export const useScratchEntry = () =>
  useWrite(
    (v: { entryId: string; scratched: boolean }) => api.setEntryScratched(actor(), v.entryId, v.scratched),
    ['entry-rows', 'competition-entries', 'competitor-rows'],
  )

export const useAddAthlete = () =>
  useWrite((v: { names: string[]; teamId: string; details?: CompetitorDetails }) => api.addAthlete(actor(), v), ['competitor-rows', 'athlete-records', 'athletes'])

// Asks the server which records already match these dancers; changes nothing
export const useFindSimilarCompetitors = () => useWrite((names: string[]) => api.findSimilarCompetitors(names), [])

export const useCreateCompetitor = () =>
  useWrite((v: { names: string[]; teamId: string; details?: CompetitorDetails }) => api.createCompetitor(actor(), v), ['competitor-rows'])

export const useSetBackNumber = () =>
  useWrite(
    (v: { competitionId: string; id: string; backNumber: number | null }) => api.setBackNumber(actor(), v.competitionId, v.id, v.backNumber),
    ['competitor-rows', 'entry-rows'],
  )

export const useAssignBackNumbers = () =>
  useWrite((competitionId: string) => api.assignBackNumbers(actor(), competitionId), ['competitor-rows', 'entry-rows'])

// The file's text goes to the server, which reads it (quoted fields with commas included)
export const useImportCompetitors = () =>
  useWrite((csv: string) => api.importCompetitorsCsv(actor(), csv), ['competitor-rows'])

export const useCreateLateEntry = () =>
  useWrite(
    (v: { competitorId: string; eventId: string; paidInCash: boolean }) => api.createLateEntry(actor(), v),
    ['late-entries', 'entry-rows', 'competition-entries', 'competitor-rows', 'payments'],
  )

export const useMarkPaidAtVenue = () =>
  useWrite((paymentId: string) => api.markPaidAtVenue(actor(), paymentId), ['payments', 'late-entries', 'entry-rows', 'competitor-activity'])

export const useMarkUnpaid = () =>
  useWrite((paymentId: string) => api.markUnpaid(actor(), paymentId), ['payments', 'late-entries', 'entry-rows', 'competitor-activity'])

export const useMoveScheduledEvent = () =>
  useWrite(
    (v: { competitionId: string; eventId: string; direction: 'up' | 'down' }) =>
      api.moveScheduledEvent(actor(), v.competitionId, v.eventId, v.direction),
    ['schedule'],
  )

export const useMoveScheduledEventTo = () =>
  useWrite(
    (v: { competitionId: string; eventId: string; to: number }) => api.moveScheduledEventTo(actor(), v.competitionId, v.eventId, v.to),
    ['schedule'],
  )

export const useSetEventRounds = () =>
  useWrite((v: { eventId: string; plan: RoundPlanInput[] }) => api.setEventRounds(actor(), v.eventId, v.plan), ['schedule', 'program', 'rounds', 'competition-rounds'])

export const useUpdateCompetitor = () =>
  useWrite(
    (v: { id: string; names: string[]; teamId: string; details?: CompetitorDetails }) =>
      api.updateCompetitor(actor(), v.id, { names: v.names, teamId: v.teamId, details: v.details }),
    ['competitor-rows', 'entry-rows', 'late-entries'],
  )

export const useDeleteCompetitor = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteCompetitor(actor(), v.id, v.cascade), ['competitor-rows'])

export const useDeleteEntry = () =>
  useWrite(
    (entryId: string) => api.deleteEntry(actor(), entryId),
    ['late-entries', 'entry-rows', 'competition-entries', 'competitor-rows', 'payments', 'competitor-activity'],
  )

export const useDeleteLateEntry = () =>
  useWrite(
    (entryId: string) => api.deleteLateEntry(actor(), entryId),
    ['late-entries', 'entry-rows', 'competition-entries', 'competitor-rows', 'payments'],
  )

export const useUpdateLateEntry = () =>
  useWrite(
    (v: { entryId: string; eventId: string; paidInCash: boolean }) =>
      api.updateLateEntry(actor(), v.entryId, { eventId: v.eventId, paidInCash: v.paidInCash }),
    ['late-entries', 'entry-rows', 'competition-entries', 'competitor-rows', 'payments'],
  )

export const useSaveEvent = () =>
  useWrite(
    (v: { competitionId: string; input: api.EventInput; id?: string }) =>
      api.saveEvent(actor(), v.competitionId, v.input, v.id),
    ['events', 'event', 'schedule', 'panels'],
  )

export const useDeleteEvent = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteEvent(actor(), v.id, v.cascade), ['events', 'schedule', 'panels'])

export const useSaveTeam = () =>
  useWrite((v: { input: TeamInput; id?: string }) => api.saveTeam(actor(), v.input, v.id), ['teams', 'competitor-rows'])

export const useDeleteTeam = () => useWrite((v: { id: string; cascade?: boolean }) => api.deleteTeam(actor(), v.id, v.cascade), ['teams'])

export const useCoaches = (enabled = true) => useQuery({ queryKey: ['coaches'], queryFn: api.getCoaches, enabled })

export const useSaveCoach = () =>
  useWrite((v: { input: CoachInput; id?: string }) => api.saveCoach(actor(), v.input, v.id), ['coaches'])

export const useDeleteCoach = () => useWrite((v: { id: string; cascade?: boolean }) => api.deleteCoach(actor(), v.id, v.cascade), ['coaches'])

// The price of the chosen events, worked out by the server
export const useRegistrationQuote = (competitorId: string, eventIds: string[], coachFees?: { membership: boolean; summit: boolean }) =>
  useQuery({
    queryKey: ['registration-quote', competitorId, [...eventIds].sort(), coachFees ?? null],
    queryFn: () => api.quoteRegistration(competitorId, eventIds, coachFees),
    // Ticking a coach fee keeps the old lines on screen until the new total arrives
    placeholderData: (previous) => previous,
    enabled: competitorId !== '' && eventIds.length > 0,
  })

export const useRegisterCompetitor = () =>
  useWrite((v: RegistrationInput) => api.registerCompetitor(actor(), v), [
    'competitor-rows',
    'entry-rows',
    'competition-entries',
    'payments',
    'registration-quote',
  ])

// What deleting a record would take with it, for the confirmation
export const useDeleteImpact = (kind: DeleteKind, id: string | undefined) =>
  useQuery({ queryKey: ['delete-impact', kind, id], queryFn: () => api.getDeleteImpact(kind, id ?? ''), enabled: Boolean(id), gcTime: 0 })
