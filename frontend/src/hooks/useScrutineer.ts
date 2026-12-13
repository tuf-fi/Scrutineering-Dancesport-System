import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AdvancementRule, HeatAssignment, MarkSubmission, TieDecision } from '@bis/shared'
import * as api from '../api/index.ts'
import { useAuth } from '../stores/auth.ts'
import { usePoll } from './usePoll.ts'

const actor = () => useAuth.getState().user?.id ?? 'unknown'

// Marks arrive while the scrutineer watches: the server pushes a change over the socket, and the sample app polls
const POLL_MS = 3000

export const useCurrentRoundId = () => useQuery({ queryKey: ['current-round'], queryFn: api.getCurrentRoundId })

export const useCompetitionRounds = (competitionId: string) =>
  useQuery({
    queryKey: ['competition-rounds', competitionId],
    queryFn: () => api.getCompetitionRounds(competitionId),
    enabled: competitionId !== '',
    refetchInterval: usePoll(POLL_MS),
  })

export const useHeatAssignments = (roundId: string) =>
  useQuery({
    queryKey: ['heat-assignments', roundId],
    queryFn: () => api.getHeatAssignments(roundId),
    enabled: roundId !== '',
  })

export const useRecallTable = (roundId: string, enabled = true) =>
  useQuery({
    queryKey: ['recall', roundId],
    queryFn: () => api.getRecallTable(roundId),
    enabled: enabled && roundId !== '',
    refetchInterval: usePoll(POLL_MS),
  })

export const useSheetSignatures = (eventId: string) =>
  useQuery({ queryKey: ['sheet-signatures', eventId], queryFn: () => api.getSheetSignatures(eventId), enabled: eventId !== '' })

export const useSignatures = (roundId: string) =>
  useQuery({ queryKey: ['signatures', roundId], queryFn: () => api.getSignatures(roundId), enabled: roundId !== '' })

export const useSkatingTable = (roundId: string) =>
  useQuery({
    queryKey: ['skating', roundId],
    queryFn: () => api.getSkatingTable(roundId),
    enabled: roundId !== '',
    refetchInterval: usePoll(POLL_MS),
  })

export const useAdvancementRules = (competitionId: string) =>
  useQuery({ queryKey: ['advancement', competitionId], queryFn: () => api.getAdvancementRules(competitionId), enabled: competitionId !== '' })

export const useSetAdvancementRules = (competitionId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (rules: AdvancementRule[]) => api.setAdvancementRules(actor(), competitionId, rules),
    onSuccess: () => Promise.all(['advancement', 'schedule'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  })
}

function useWrite<TVars, TResult = void>(mutationFn: (vars: TVars) => Promise<TResult>, invalidates: string[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => Promise.all(invalidates.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  })
}

export const useSaveHeats = () =>
  useWrite(
    (v: { roundId: string; assignments: HeatAssignment[] }) => api.saveHeats(actor(), v.roundId, v.assignments),
    ['heat-assignments', 'heats', 'competition-rounds', 'marking-task', 'live-submissions', 'announcements'],
  )

export const useProposeTie = () =>
  useWrite((v: { roundId: string; choice: TieDecision['choice'] }) => api.proposeTieDecision(actor(), v.roundId, v.choice), ['recall'])

export const useConfirmTie = () => useWrite((roundId: string) => api.confirmTieDecision(actor(), roundId), ['recall'])

export const useFinalTie = (roundId: string, enabled = true) =>
  useQuery({ queryKey: ['final-tie', roundId], queryFn: () => api.getFinalTie(roundId), enabled: enabled && roundId !== '' })

export const useProposeFinalTie = () =>
  useWrite((v: { roundId: string; mode: 'keep' | 'order'; order: string[] }) => api.proposeFinalTie(actor(), v.roundId, v.mode, v.order), ['final-tie'])

export const useConfirmFinalTie = () => useWrite((roundId: string) => api.confirmFinalTie(actor(), roundId), ['final-tie'])

export const useApproveRound = () =>
  useWrite((roundId: string) => api.approveRound(actor(), roundId), ['competition-rounds', 'round', 'rounds', 'skating', 'recall', 'current-round'])

// What each adjudicator has picked so far; refreshed whenever a phone sends more picks
export function useLivePicks(roundId: string, enabled: boolean) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = api.subscribePicks(() => {
      clearTimeout(timer)
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['live-picks', roundId] }), 250)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [roundId, enabled, queryClient])
  return useQuery({ queryKey: ['live-picks', roundId], queryFn: () => api.getLivePicks(roundId), enabled: enabled && roundId !== '' })
}

export const useExcuses = (eventId: string) => useQuery({ queryKey: ['excuses', eventId], queryFn: () => api.getExcuses(eventId), enabled: eventId !== '' })

const EXCUSE_REFRESH = ['excuses', 'heat-assignments', 'heats', 'recall', 'skating', 'rounds', 'competition-rounds', 'marking-task']

export const useExcuseCompetitor = () =>
  useWrite((v: { eventId: string; competitorId: string; reason: string }) => api.excuseCompetitor(actor(), v.eventId, v.competitorId, v.reason), EXCUSE_REFRESH)

export const useRevokeExcuse = () => useWrite((v: { eventId: string; competitorId: string }) => api.revokeExcuse(actor(), v.eventId, v.competitorId), EXCUSE_REFRESH)

export const useRequestRoundApproval = () =>
  useWrite((roundId: string) => api.requestRoundApproval(actor(), roundId), ['competition-rounds', 'round', 'rounds'])

export const useSetRecallOverride = () =>
  useWrite(
    (v: { roundId: string; competitorId: string; action: 'add' | 'remove' | 'clear'; reason: string }) => api.setRecallOverride(actor(), v.roundId, v.competitorId, v.action, v.reason),
    ['recall', 'skating', 'rounds', 'competition-rounds'],
  )

export const usePublishRound = () =>
  useWrite((roundId: string) => api.publishRound(actor(), roundId), ['competition-rounds', 'round', 'rounds', 'skating', 'recall'])

export const usePublishRounds = () =>
  useWrite((v: { competitionId: string; includeEarlier: boolean }) => api.publishRounds(actor(), v.competitionId, v.includeEarlier), ['competition-rounds', 'round', 'rounds', 'skating', 'recall'])

export const useResultsRelease = (competitionId: string) =>
  useQuery({
    queryKey: ['results-release', competitionId],
    queryFn: () => api.getResultsRelease(competitionId),
    enabled: competitionId !== '',
    refetchInterval: usePoll(POLL_MS),
  })

export const useRevealResults = () =>
  useWrite((competitionId: string) => api.revealResults(actor(), competitionId), ['results-release', 'competition-rounds', 'results', 'rankings'])

// Creates the rounds each event with entries needs; returns how many events were planned
export function usePlanRounds() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (competitionId: string) => api.planRounds(actor(), competitionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['competition-rounds'] }),
  })
}

// Puts a round on the adjudicators' phones
export const useStartRound = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (roundId: string) => api.startRound(actor(), roundId),
    meta: { silent: true }, // RoundsPage words each refusal itself
    onSuccess: () => Promise.all(['competition-rounds', 'round', 'rounds', 'current-round', 'live-submissions'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  })
}

// The redances of a round: heats danced again
export const useRedances = (roundId: string) => useQuery({ queryKey: ['redances', roundId], queryFn: () => api.getRedances(roundId), enabled: roundId !== '' })

// Orders a heat to be danced again; the marks of that heat are cleared for those who had sent them
export const useStartRedance = () =>
  useWrite((v: { roundId: string; heat: number; reason: string; competitorIds?: string[]; afterSequence?: number }) => api.startRedance(actor(), v.roundId, v.heat, v.reason, v.competitorIds, v.afterSequence).then(() => undefined), ['redances', 'competition-rounds', 'round', 'rounds', 'live-submissions', 'marks', 'recall', 'skating', 'marking-task', 'program'])

// Takes the round off the floor; only possible before any adjudicator has submitted
export const useClearFloor = () =>
  useWrite((roundId: string) => api.clearFloor(actor(), roundId), ['competition-rounds', 'round', 'rounds', 'current-round'])

// Whether the database copies (the backup folders) are being written; checked once a minute
const BACKUP_CHECK_MS = 60_000
export const useBackupStatus = (enabled: boolean) =>
  useQuery({ queryKey: ['backup-status'], queryFn: api.getBackupStatus, enabled, refetchInterval: BACKUP_CHECK_MS })

// What there is to mark in a round that has started, for typing in a paper sheet
export const useMarkingTask = (roundId: string, enabled = true) =>
  useQuery({ queryKey: ['marking-task', roundId], queryFn: () => api.getMarkingTask(roundId), enabled: enabled && roundId !== '' })

// The scrutineer types in an adjudicator's marks from their paper sheet
export const useEnterRedanceMarks = () =>
  useWrite(
    (v: { adjudicatorId: string; roundId: string; submissions: MarkSubmission[] }) => api.enterRedanceMarks(actor(), v.adjudicatorId, v.roundId, v.submissions),
    ['marks', 'round', 'rounds', 'recall', 'skating', 'redances', 'marking-task'],
  )

export const useEnterAdjudicatorMarks = () =>
  useWrite(
    (v: { adjudicatorId: string; roundId: string; submissions: MarkSubmission[] }) => api.enterAdjudicatorMarks(actor(), v.adjudicatorId, v.roundId, v.submissions),
    ['marks', 'round', 'rounds', 'recall', 'skating'],
  )
