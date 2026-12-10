import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { AdjudicatorSubmission } from '@bis/shared'
import * as api from '../api/index.ts'

export const useStartedEventIds = (competitionId: string) =>
  useQuery({ queryKey: ['started-events', competitionId], queryFn: () => api.getStartedEventIds(competitionId), enabled: Boolean(competitionId) })

export const useRounds = (eventId: string) =>
  useQuery({ queryKey: ['rounds', eventId], queryFn: () => api.getRounds(eventId) })

// Live board data: each adjudicator's status, updated as submissions arrive
export function useLiveSubmissions(roundId: string): AdjudicatorSubmission[] {
  const queryClient = useQueryClient()
  const [submissions, setSubmissions] = useState<AdjudicatorSubmission[]>(() =>
    api.getSubmissionSnapshot(roundId),
  )

  useEffect(() => {
    let first = true
    return api.subscribeSubmissions(roundId, (next) => {
      setSubmissions(next)
      // The first call is the current state, not a change
      if (first) return void (first = false)
      void queryClient.invalidateQueries({ queryKey: ['marks', roundId] })
      void queryClient.invalidateQueries({ queryKey: ['round', roundId] })
      void queryClient.invalidateQueries({ queryKey: ['rounds'] })
    })
  }, [roundId, queryClient])

  return submissions
}
