import { useState } from 'react'
import { Button, Dialog, Select, Textarea, toast } from '../../components/ui/index.ts'
import { useEventCompetitorRows, useExcuseCompetitor, useExcuses, useHeatAssignments, useRevokeExcuse } from '../../hooks/index.ts'
import { competitorName } from '../../lib/format.ts'

// Numbers the chairperson has excused from an event, for example one that cannot come. Revoking puts the number back.
export function ExcusePanel({ eventId, roundId, canExcuse }: { eventId: string; roundId: string; canExcuse: boolean }) {
  const excused = useExcuses(eventId)
  const heats = useHeatAssignments(roundId)
  const people = useEventCompetitorRows(eventId)
  const excuse = useExcuseCompetitor()
  const revoke = useRevokeExcuse()
  const [open, setOpen] = useState(false)
  const [showing, setShowing] = useState(false)
  const [who, setWho] = useState('')
  const [reason, setReason] = useState('')

  const list = excused.data ?? []
  if (!canExcuse && list.length === 0) return null
  const byId = new Map((people.data ?? []).map((c) => [c.id, c]))
  const assigned = (heats.data ?? []).map((a) => byId.get(a.competitorId)).flatMap((c) => (c ? [c] : []))
  const choices = (assigned.length > 0 ? assigned : [...byId.values()])
    .sort((a, b) => (a.backNumber ?? Infinity) - (b.backNumber ?? Infinity))

  function close() {
    setOpen(false)
    setWho('')
    setReason('')
  }

  return (
    <section aria-label="Excused numbers" className="flex flex-col gap-3 border-y border-neutral-200 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4">
          <h2 className="text-small font-semibold text-neutral-900">Excused numbers</h2>
          {list.length === 0 && <p className="text-small text-neutral-600">None excused from this event</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {list.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => setShowing(true)}>
              Show excused ({list.length})
            </Button>
          )}
          {canExcuse && (
            <Button size="sm" onClick={() => setOpen(true)}>
              Excuse a number
            </Button>
          )}
        </div>
      </div>
      <Dialog
        open={showing}
        onClose={() => setShowing(false)}
        title="Excused numbers"
        description="These numbers are out of this event, are not called, and are not counted in the recall."
        actions={
          <Button variant="ghost" onClick={() => setShowing(false)}>
            Close
          </Button>
        }
      >
        {list.length === 0 ? (
          <p className="text-body text-neutral-600">None excused from this event.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-100">
            {list.map((e) => (
              <li key={e.competitorId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
                <span className="flex min-w-0 flex-col">
                  <span className="flex items-baseline gap-3">
                    <span className="font-mono font-semibold tabular-nums">{e.backNumber ?? '–'}</span>
                    <span className="font-medium">{competitorName(e.names)}</span>
                  </span>
                  <span className="text-small text-neutral-600">
                    {e.reason}
                    {e.byName ? `, excused by ${e.byName}` : ''}
                  </span>
                </span>
                {canExcuse && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revoke.isPending}
                    aria-label={`Revoke the excuse of ${e.backNumber ?? 'this number'}`}
                    onClick={() => revoke.mutate({ eventId, competitorId: e.competitorId }, { onSuccess: () => toast.success('Excuse revoked, the number is back'), onError: (err) => toast.error(err.message) })}
                  >
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <Dialog
        open={open}
        onClose={close}
        title="Excuse a number?"
        description="The number leaves this event, is not called, and is not counted in the recall. You can revoke it until the round is approved."
        actions={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              disabled={excuse.isPending || !who || reason.trim().length < 3}
              onClick={() =>
                excuse.mutate(
                  { eventId, competitorId: who, reason },
                  {
                    onSuccess: () => {
                      toast.success('Number excused')
                      close()
                    },
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
            >
              {excuse.isPending ? 'Saving…' : 'Excuse'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select label="Number" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Choose a number</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.backNumber ?? '–'} {competitorName(c.names)}
              </option>
            ))}
          </Select>
          <Textarea label="Reason" required rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} hint="For example: injured, could not come. It is kept in the audit log." />
        </div>
      </Dialog>
    </section>
  )
}
