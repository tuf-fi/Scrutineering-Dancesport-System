import { useQuery } from '@tanstack/react-query'
import * as api from '../api/index.ts'

export const useCompetitions = () =>
  useQuery({ queryKey: ['competitions'], queryFn: api.getCompetitions })

export const useCompetition = (id: string) =>
  useQuery({
    queryKey: ['competitions', id],
    queryFn: () => api.getCompetition(id),
    enabled: Boolean(id),
  })

export const useTeams = () => useQuery({ queryKey: ['teams'], queryFn: api.getTeams })
export const useCompetitors = () =>
  useQuery({ queryKey: ['competitors'], queryFn: () => api.getCompetitors() })

// The competitors as they were in an event's competition: back number and team
export function useEventCompetitors(eventId: string) {
  const event = useQuery({ queryKey: ['event', eventId], queryFn: () => api.getEvent(eventId), enabled: Boolean(eventId) })
  const competitionId = event.data?.competitionId
  const people = useQuery({ queryKey: ['competitors', competitionId], queryFn: () => api.getCompetitors(competitionId), enabled: Boolean(competitionId) })
  return {
    data: people.data,
    isLoading: event.isLoading || people.isLoading,
    isError: event.isError || people.isError,
    refetch: () => Promise.all([event.refetch(), people.refetch()]),
  }
}

// The events an adjudicator was on the panel of; only loaded while their detail panel is open
export const useAdjudicatorAssignments = (adjudicatorId: string | undefined) =>
  useQuery({ queryKey: ['adjudicator-assignments', adjudicatorId], queryFn: () => api.getAdjudicatorAssignments(adjudicatorId!), enabled: Boolean(adjudicatorId) })

export const useAdjudicators = () =>
  useQuery({ queryKey: ['adjudicators'], queryFn: api.getAdjudicators })

export const useAdjudicatorPins = (competitionId: string) =>
  useQuery({
    queryKey: ['adjudicator-pins', competitionId],
    queryFn: () => api.getAdjudicatorPins(competitionId),
    // Adjudicators exist before any competition does; their PINs come with a competition
    enabled: competitionId !== '',
  })

export const usePointsTable = () =>
  useQuery({ queryKey: ['points-table'], queryFn: api.getPointsTable })

// The barker's board; refetched on every change and, as a fallback, every 15 seconds
export const useBarkerBoard = () => useQuery({ queryKey: ['barker-board'], queryFn: api.getBarkerBoard, refetchInterval: 15_000 })

// Who the public Bicol Athletes list shows
export const useBicolAthleteIds = () => useQuery({ queryKey: ['bicol-athletes'], queryFn: api.getBicolAthleteIds })

export const useRankingPoints = (filter: api.RankingFilter = {}) =>
  useQuery({ queryKey: ['ranking-points', filter], queryFn: () => api.getRankingPoints(filter) })

export const useCompetitorHistory = (competitorId: string) =>
  useQuery({
    queryKey: ['competitor-history', competitorId],
    queryFn: () => api.getCompetitorHistory(competitorId),
    enabled: Boolean(competitorId),
  })

export const useStaffUsers = () =>
  useQuery({ queryKey: ['staff-users'], queryFn: api.getStaffUsers })

export const useAuditLog = (actorId?: string) => useQuery({ queryKey: ['audit-log', actorId ?? null], queryFn: () => api.getAuditLog(actorId) })

export const useMedalAwards = (competitionId: string) =>
  useQuery({ queryKey: ['medals', competitionId], queryFn: () => api.getMedalAwards(competitionId), enabled: competitionId !== '' })
