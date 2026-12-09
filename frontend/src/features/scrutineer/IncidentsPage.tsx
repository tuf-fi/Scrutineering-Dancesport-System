import { INCIDENT_NOTE_MAX, INCIDENT_NOTE_MIN, Role, type Incident } from '@bis/shared'
import { useState } from 'react'
import { Badge, Button, Dialog, EmptyState, ErrorState, PageHeader, SkeletonList, Table, Textarea, toast } from '../../components/ui/index.ts'
import { useCancelIncident, useConfirmIncident, useIncidents, useRequestRemovalUndo } from '../../hooks/index.ts'
import { competitorName, eventCode, eventDances, formatDateTime } from '../../lib/format.ts'
import { useAuth } from '../../stores/auth.ts'
import { IncidentMarks, PlaceChanges } from './incidents/IncidentDetails.tsx'
import { REASON_LABEL, STATUS_LABEL, STEP_LABEL } from './incidents/labels.ts'
import { RemovalDialog } from './incidents/RemovalDialog.tsx'

const waiting = (i: Incident) => i.status === 'pending' || i.status === 'undo_pending'
const who = (i: Incident) => `No. ${i.backNumber ?? '–'} ${competitorName(i.names)}`
const where = (i: Incident) => `${eventCode({ number: i.eventNumber })} ${eventDances(i)}`

function History({ incident }: { incident: Incident }) {
  return (
    <ol className="flex flex-col gap-2">
      {incident.history.map((s) => (
        <li key={`${s.action}-${s.at}`} className="text-small text-neutral-900">
          <span className="font-semibold">{STEP_LABEL[s.action]}</span> by {s.by}, {formatDateTime(s.at)}
          {s.note && <span className="block text-neutral-600">{s.note}</span>}
        </li>
      ))}
    </ol>
  )
}

function Waiting({ incident, role }: { incident: Incident; role: Role | undefined }) {
  const confirm = useConfirmIncident()
  const cancel = useCancelIncident()
  const [asking, setAsking] = useState(false)
  const undo = incident.status === 'undo_pending'
  const asked = incident.history.at(-1)
  const chairperson = role === Role.Chairperson
  const mayCancel = chairperson || role === Role.Scrutineer

  return (
    <section
      aria-label={`Waiting: ${who(incident)}`}
      className="grid items-start gap-x-12 gap-y-6 border-y border-neutral-200 py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-balance text-title font-semibold text-neutral-900">
            {undo ? 'Put back' : 'Remove'} {who(incident)}
          </h2>
          <p className="text-small text-neutral-600">
            {where(incident)} · {incident.competitionName}
          </p>
        </div>
        <p className="text-small text-neutral-900">
          <span className="font-semibold">{REASON_LABEL[incident.reason]}.</span> {asked?.note}
        </p>
        <IncidentMarks marks={incident.marks} />
        <p className="text-small text-neutral-600">
          Asked by {asked?.by}, {asked ? formatDateTime(asked.at) : ''}.{chairperson ? '' : ' Waiting for the chairperson to confirm.'}
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        {incident.blocked ? (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-small text-neutral-900">
            {incident.blocked}
          </p>
        ) : (
          <PlaceChanges changes={incident.changes} />
        )}
        <div className="flex flex-wrap justify-end gap-3">
          {mayCancel && (
            <Button
              variant="ghost"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(incident.id, { onSuccess: () => toast.success('Request cancelled'), onError: (e) => toast.error(e.message) })}
            >
              Cancel request
            </Button>
          )}
          {chairperson && (
            <Button disabled={incident.blocked !== null || confirm.isPending} onClick={() => setAsking(true)}>
              {undo ? 'Confirm undo' : 'Confirm removal'}
            </Button>
          )}
        </div>
      </div>

      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={undo ? `Put ${who(incident)} back?` : `Remove ${who(incident)}?`}
        description="Published places and points change at once. The marks are not changed."
        actions={
          <>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              variant={undo ? 'primary' : 'danger'}
              disabled={confirm.isPending}
              onClick={() =>
                confirm.mutate(incident.id, {
                  onSuccess: () => toast.success(undo ? 'Put back in the results' : 'Removed from the public results'),
                  onError: (e) => toast.error(e.message),
                  onSettled: () => setAsking(false),
                })
              }
            >
              {confirm.isPending ? 'Saving…' : undo ? 'Put back' : 'Remove'}
            </Button>
          </>
        }
      />
    </section>
  )
}

function UndoDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const request = useRequestRemovalUndo()
  const [note, setNote] = useState('')
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Undo the removal of ${who(incident)}?`}
      description="The couple stays removed until the chairperson confirms."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={note.trim().length < INCIDENT_NOTE_MIN || request.isPending}
            onClick={() =>
              request.mutate(
                { id: incident.id, note },
                {
                  onSuccess: () => {
                    toast.success('Sent to the chairperson')
                    onClose()
                  },
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          >
            {request.isPending ? 'Sending…' : 'Send to chairperson'}
          </Button>
        </>
      }
    >
      <Textarea label="Why" required rows={2} maxLength={INCIDENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
    </Dialog>
  )
}

// Couples who did not dance: what is waiting for the chairperson, and the record of every request
export function IncidentsPage() {
  const role = useAuth((s) => s.user?.role)
  const incidents = useIncidents()
  const [reporting, setReporting] = useState(false)
  const [undoing, setUndoing] = useState<Incident | null>(null)
  const scrutineer = role === Role.Scrutineer

  if (incidents.isError) return <ErrorState onRetry={() => void incidents.refetch()} />
  const all = incidents.data ?? []
  const open = all.filter(waiting)
  const records = all.filter((i) => !waiting(i))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Incidents"
        description="Couples who did not dance, taken out of published results, with who asked and who confirmed."
        actions={scrutineer ? <Button onClick={() => setReporting(true)}>Report did not dance</Button> : undefined}
      />

      {!incidents.data ? (
        <SkeletonList rows={5} />
      ) : all.length === 0 ? (
        <EmptyState
          title="No incidents"
          description={scrutineer ? 'If a couple who did not dance appears in published results, report them here.' : 'Reports from the scrutineer appear here.'}
        />
      ) : (
        <>
          {open.map((i) => (
            <Waiting key={`${i.id}-${i.status}`} incident={i} role={role} />
          ))}
          {records.length > 0 && (
            <Table<Incident>
              rows={records}
              rowKey={(i) => i.id}
              minWidthClass="min-w-0"
              paginationLabel="Incidents pagination"
              detailTitle={who}
              detailExtra={(i) => (
                <div className="flex flex-col gap-5 pt-4">
                  <IncidentMarks marks={i.marks} />
                  <PlaceChanges changes={i.changes} narrow />
                  <History incident={i} />
                </div>
              )}
              columns={[
                { key: 'back', header: 'Back no.', cell: (i) => i.backNumber ?? '–', mono: true },
                { key: 'who', header: 'Competitor', truncate: true, cell: (i) => <span className="font-medium">{competitorName(i.names)}</span>, hideBelow: 'md' },
                { key: 'event', header: 'Event', cell: where, hideBelow: 'lg' },
                { key: 'competition', header: 'Competition', cell: (i) => i.competitionName, detailOnly: true },
                { key: 'reason', header: 'Reason', cell: (i) => REASON_LABEL[i.reason], hideBelow: 'sm' },
                { key: 'status', header: 'Status', cell: (i) => <Badge tone={STATUS_LABEL[i.status].tone}>{STATUS_LABEL[i.status].label}</Badge> },
                ...(scrutineer
                  ? [
                      {
                        key: 'actions',
                        header: '',
                        align: 'right' as const,
                        cell: (i: Incident) =>
                          i.status === 'applied' ? (
                            <Button variant="ghost" size="sm" aria-label={`Undo the removal of ${who(i)}`} onClick={() => setUndoing(i)}>
                              Undo
                            </Button>
                          ) : null,
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </>
      )}

      {reporting && <RemovalDialog open onClose={() => setReporting(false)} />}
      {undoing && <UndoDialog incident={undoing} onClose={() => setUndoing(null)} />}
    </div>
  )
}
