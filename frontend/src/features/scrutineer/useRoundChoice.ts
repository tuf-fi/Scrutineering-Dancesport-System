import { Role, RoundStatus } from '@bis/shared'
import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { useCompetitionEntries, useCompetitionRounds, useCurrentRoundId, useEvents, usePlanRounds } from '../../hooks/index.ts'
import { useCompetitionChoice } from '../../hooks/useCompetitionChoice.ts'
import { useAuth } from '../../stores/auth.ts'

// The round a scrutineer screen shows: the one in the address, otherwise the round on the floor, otherwise the round that is
// open or next in this competition, so a screen is never left waiting for a round that is not there
// pin: keep the shown round in the address, so it stays put when the floor clears (e.g. after approving)
// filters: the screen also lets the competition be chosen, kept in the address
export function useRoundChoice(pin = false, filters = false) {
  const [params, setParams] = useSearchParams()
  const now = useCompetitionChoice(null)
  const { list: competitions, competitionId } = useCompetitionChoice(filters ? params.get('competition') : null)
  const rounds = useCompetitionRounds(competitionId ?? '')
  const current = useCurrentRoundId()
  const role = useAuth((s) => s.user?.role)

  // An event added while the competition is running gets its rounds as soon as the scrutineer or chairperson looks, so it can be started
  const events = useEvents(competitionId ?? undefined)
  const entries = useCompetitionEntries(competitionId ?? '')
  const plan = usePlanRounds()
  const tried = useRef('')
  // Only the competition running now gets its rounds planned, not one picked from the past
  const mayPlan = (role === Role.Scrutineer || role === Role.Chairperson) && competitionId === now.competitionId
  useEffect(() => {
    if (!mayPlan || !competitionId || !events.data || !entries.data || !rounds.data) return
    const planned = new Set(rounds.data.map((r) => r.eventId))
    const entered = new Set(entries.data.filter((e) => !e.scratched).map((e) => e.eventId))
    const waiting = events.data.filter((e) => e.competitionId === competitionId && entered.has(e.id) && !planned.has(e.id))
    if (waiting.length === 0) return
    const key = `${competitionId}:${waiting.map((e) => e.id).join(',')}`
    if (tried.current === key) return
    tried.current = key
    plan.mutate(competitionId)
  }, [mayPlan, competitionId, events.data, entries.data, rounds.data, plan])

  // Events with no round yet: waiting for their first entry, or entered but not planned
  const unplanned = useMemo(() => {
    if (!competitionId || !events.data || !entries.data || !rounds.data) return []
    const planned = new Set(rounds.data.map((r) => r.eventId))
    const entered = new Set(entries.data.filter((e) => !e.scratched).map((e) => e.eventId))
    return events.data
      .filter((e) => e.competitionId === competitionId && !planned.has(e.id))
      .sort((a, b) => a.number - b.number)
      .map((event) => ({ event, entered: entered.has(event.id) }))
  }, [competitionId, events.data, entries.data, rounds.data])

  const asked = params.get('round')
  const list = rounds.data ?? []
  const change = (patch: Record<string, string | null>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        for (const [key, value] of Object.entries(patch)) value ? next.set(key, value) : next.delete(key)
        return next
      },
      { replace: true },
    )
  const inList = (id: string | null | undefined) => (id && list.some((r) => r.roundId === id) ? id : null)
  const ordered = [...list].sort((a, b) => a.eventNumber - b.eventNumber)
  const open = ordered.find((r) => r.status === RoundStatus.Marking || r.status === RoundStatus.Review)
  const next = ordered.find((r) => r.status === RoundStatus.Pending)
  const picked = inList(asked) ?? inList(current.data)
  const roundId = picked ?? open?.roundId ?? next?.roundId ?? ordered.at(-1)?.roundId ?? ''

  useEffect(() => {
    if (pin && !asked && roundId) setParams((p) => new URLSearchParams([...p.entries(), ['round', roundId]]), { replace: true })
  }, [pin, asked, roundId, setParams])

  return {
    competitionId: competitionId ?? '',
    rounds,
    unplanned,
    list,
    // The competition has no rounds at all: nothing to choose, so screens say so instead of waiting
    noRounds: rounds.isSuccess && list.length === 0,
    // The round was found because nothing is chosen and nothing is on the floor, not because anyone asked for it
    fallback: !picked && roundId !== '',
    roundId,
    floorId: current.data ?? '',
    row: list.find((r) => r.roundId === roundId),
    setRoundId: (id: string) => change({ round: id }),
    competitions,
    setCompetitionId: (id: string) => change({ competition: id, round: null }),
    // The admin does not run or approve rounds, only publishes them; the chairperson can do everything else the scrutineer can
    readOnly: role === Role.Admin,
    isAdmin: role === Role.Admin,
    isChairperson: role === Role.Chairperson,
  }
}
