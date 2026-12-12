import type { ProgramAddition } from '@bis/shared'
import { Button, Dialog, SkeletonList, toast } from '../../components/ui/index.ts'
import { useCatalog, useGenerateProgram, useProgramAdditions } from '../../hooks/index.ts'
import { ROUND_TYPE_LABEL, eventCode, eventDances } from '../../lib/format.ts'

// Confirms which events get their rounds added to the running program; the lines already there keep their order
export function AddEventsDialog({ open, competitionId, onClose }: { open: boolean; competitionId: string; onClose: () => void }) {
  const { eventGrade } = useCatalog()
  const additions = useProgramAdditions(competitionId, open)
  const add = useGenerateProgram(competitionId)

  const groups = new Map<string, ProgramAddition[]>()
  for (const a of additions.data ?? []) groups.set(a.eventId, [...(groups.get(a.eventId) ?? []), a])
  const events = [...groups.values()].sort((a, b) => a[0]!.eventNumber - b[0]!.eventNumber)
  const rounds = additions.data?.length ?? 0

  function confirm() {
    add.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${rounds} round${rounds === 1 ? '' : 's'} added to the program`)
        onClose()
      },
      onError: (e) => toast.error(e.message),
    })
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-md"
      title="Add new events to the program"
      description="These rounds have no line yet. They go in before the awarding, and the lines already there keep their order. Drag them to where they belong afterwards."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={rounds === 0 || add.isPending} onClick={confirm}>
            {add.isPending ? 'Adding…' : 'Add'}
          </Button>
        </>
      }
    >
      {additions.isError ? (
        <p className="text-sm text-neutral-600">The events could not be loaded. Close this and try again.</p>
      ) : additions.isLoading ? (
        <SkeletonList rows={3} />
      ) : events.length === 0 ? (
        <p className="text-sm text-neutral-600">Every round already has a line. An event with no entries has no rounds to add yet.</p>
      ) : (
        <ul className="flex max-h-80 flex-col overflow-y-auto">
          {events.map((list) => {
            const first = list[0]!
            return (
              <li key={first.eventId} className="flex flex-col gap-0.5 border-b border-neutral-100 py-3 first:pt-0 last:border-b-0">
                <span className="font-medium text-neutral-900">
                  <span className="font-mono tabular-nums">{eventCode({ number: first.eventNumber })}</span> {eventGrade(first)}
                </span>
                <span className="text-xs text-neutral-500">
                  {eventDances(first)} · {list.map((a) => ROUND_TYPE_LABEL[a.roundType]).join(', ')}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}
