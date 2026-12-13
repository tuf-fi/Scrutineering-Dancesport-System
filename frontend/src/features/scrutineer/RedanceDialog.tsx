import type { RoundRow } from '@bis/shared'
import { useMemo, useState } from 'react'
import { Button, Dialog, EmptyState, Select, SkeletonList, Textarea, toast } from '../../components/ui/index.ts'
import { useEvent, useEventCompetitorRows, useHeatAssignments, useProgram, useStartRedance } from '../../hooks/index.ts'
import { ROUND_TYPE_LABEL, competitorName, eventCode, eventDances, formatClock, programLineName } from '../../lib/format.ts'

// Orders couples of one event to be danced again. Adjudicators who already sent their marks mark those couples once more.
// The final is danced again as a whole.
export function RedanceDialog({ round, heat: fixedHeat, onClose }: { round: RoundRow; heat?: number; onClose: () => void }) {
  const final = round.recallNumber === null
  const assignments = useHeatAssignments(round.roundId)
  const people = useEventCompetitorRows(round.eventId)
  const start = useStartRedance()
  const [picked, setPicked] = useState(fixedHeat ?? 0)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [reason, setReason] = useState('')
  // Where it goes in the program: right after this round unless chosen
  const [place, setPlace] = useState('')
  const event = useEvent(round.eventId)
  const program = useProgram(event.data?.competitionId ?? '')
  const lines = program.data?.rows ?? []
  const [error, setError] = useState<string | null>(null)

  const byId = useMemo(() => new Map((people.data ?? []).map((c) => [c.id, c])), [people.data])
  const heats = useMemo(() => {
    const map = new Map<number, string[]>()
    for (const a of assignments.data ?? []) map.set(final ? 1 : a.heat, [...(map.get(final ? 1 : a.heat) ?? []), a.competitorId])
    for (const ids of map.values()) ids.sort((a, b) => (byId.get(a)?.backNumber ?? Infinity) - (byId.get(b)?.backNumber ?? Infinity))
    return map
  }, [assignments.data, byId, final])

  const numbers = [...heats.keys()].sort((a, b) => a - b)
  const heat = heats.has(picked) ? picked : (numbers[0] ?? 1)
  const couples = heats.get(heat) ?? []
  const chosen = couples.filter((id) => !off.has(id))
  const loading = assignments.isLoading || people.isLoading

  const toggle = (id: string) => setOff((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]))

  function submit() {
    if (chosen.length === 0) return setError('Choose at least one couple.')
    if (reason.trim().length < 3) return setError('Give the reason in a few words.')
    setError(null)
    start.mutate(
      { roundId: round.roundId, heat, reason: reason.trim(), ...(chosen.length < couples.length ? { competitorIds: chosen } : {}), ...(place !== '' ? { afterSequence: Number(place) } : {}) },
      {
        onSuccess: () => {
          toast.success(final ? 'The final will be danced again' : chosen.length === couples.length ? `Heat ${heat} will be danced again` : `${chosen.length} couple${chosen.length === 1 ? '' : 's'} will be danced again`)
          onClose()
        },
        onError: (e) => setError(e.message),
      },
    )
  }

  return (
    <Dialog
      open
      onClose={onClose}
      className="max-w-lg"
      title={`Redance ${eventCode({ number: round.eventNumber })}`}
      description={
        final
          ? `${eventDances(round)} · ${ROUND_TYPE_LABEL[round.type]}. The final is danced again. Adjudicators who already sent their placings place every finalist once more.`
          : `${eventDances(round)} · ${ROUND_TYPE_LABEL[round.type]}. Choose the couples to dance again. Adjudicators who already sent their marks mark those couples once more; everything else keeps its marks.`
      }
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={start.isPending || loading || chosen.length === 0} onClick={submit}>
            {start.isPending ? 'Starting…' : 'Redance'}
          </Button>
        </>
      }
    >
      {loading ? (
        <SkeletonList rows={4} />
      ) : couples.length === 0 ? (
        <EmptyState title="No couples on the floor" description="This round has no couples yet." />
      ) : (
        <div className="flex flex-col gap-4">
          {!final && numbers.length > 1 && fixedHeat === undefined && (
            <Select
              label="Heat"
              value={heat}
              onChange={(e) => {
                setPicked(Number(e.target.value))
                setOff(new Set())
              }}
            >
              {numbers.map((n) => (
                <option key={n} value={n}>
                  Heat {n}
                </option>
              ))}
            </Select>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="flex w-full items-center justify-between gap-3 pb-1 text-small font-semibold text-neutral-900">
              <span>
                Couples <span className="ml-1 font-mono tabular-nums text-neutral-600">{chosen.length} of {couples.length}</span>
              </span>
              {!final && (
              <button
                  type="button"
                  className="text-small font-semibold text-neutral-700 underline decoration-neutral-400 underline-offset-4 hover:decoration-gold-500"
                  onClick={() => setOff(chosen.length === couples.length ? new Set(couples) : new Set())}
                >
                  {chosen.length === couples.length ? 'Clear all' : 'Select all'}
              </button>
              )}
            </legend>
            <ul className="flex max-h-72 flex-col divide-y divide-neutral-100 overflow-y-auto rounded-lg border border-neutral-200">
              {couples.map((id) => {
                const c = byId.get(id)
                return (
                  <li key={id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-neutral-50">
                      <input type="checkbox" className="size-4 accent-gold-500" checked={!off.has(id)} disabled={final} onChange={() => toggle(id)} />
                      <span className="w-12 shrink-0 font-mono text-body font-semibold tabular-nums">{c?.backNumber ?? '–'}</span>
                      <span className="min-w-0 flex-1 truncate text-body">{competitorName(c?.names ?? [])}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </fieldset>
          {lines.length > 0 && (
            <Select label="Place in the program" value={place} onChange={(e) => setPlace(e.target.value)} hint="You can drag it somewhere else later.">
              <option value="">Right after this round</option>
              <option value="0">First, before everything</option>
              {lines.map((r) => (
                <option key={r.slotId} value={r.sequence}>
                  After {r.sequence}{r.startTime ? ` · ${formatClock(r.startTime)}` : ''} · {programLineName(r)}
                </option>
              ))}
            </Select>
          )}
          <Textarea label="Reason" rows={2} hint="Who asked, and why. It is kept with the cleared marks." value={reason} onChange={(e) => setReason(e.target.value)} error={error ?? undefined} required />
        </div>
      )}
    </Dialog>
  )
}
