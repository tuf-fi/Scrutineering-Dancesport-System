import { INCIDENT_NOTE_MAX, INCIDENT_NOTE_MIN, RoundStatus, RoundType, type IncidentReason } from '@bis/shared'
import { useState } from 'react'
import { CompetitionSelect } from '../../../components/CompetitionSelect.tsx'
import { Button, Dialog, Select, SkeletonList, Textarea, toast } from '../../../components/ui/index.ts'
import { useCompetitionRounds, useCompetitorRows, useRemovalPreview, useRequestRemoval, useResults } from '../../../hooks/index.ts'
import { useCompetitionChoice } from '../../../hooks/useCompetitionChoice.ts'
import { competitorName, eventCode, eventDances } from '../../../lib/format.ts'
import { IncidentMarks, PlaceChanges } from './IncidentDetails.tsx'
import { REASON_LABEL } from './labels.ts'

// The scrutineer asks for a couple to be removed, and sees every change before sending
export function RemovalDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [chosen, setChosen] = useState<string | null>(null)
  const { list, competitionId } = useCompetitionChoice(chosen)
  const [eventId, setEventId] = useState('')
  const [competitorId, setCompetitorId] = useState('')
  const [reason, setReason] = useState<IncidentReason>('absent')
  const [note, setNote] = useState('')

  const rounds = useCompetitionRounds(competitionId ?? '')
  const events = (rounds.data ?? [])
    .filter((r) => r.type === RoundType.Final && r.status === RoundStatus.Published)
    .sort((a, b) => a.eventNumber - b.eventNumber)
  const results = useResults(eventId)
  const people = useCompetitorRows(competitionId)
  // Finalists cannot be removed, so they are not offered
  const couples = (eventId ? (results.data ?? []) : [])
    .filter((r) => r.stage !== 'final')
    .flatMap((r) => (people.data ?? []).filter((c) => c.id === r.competitorId))
    .sort((a, b) => (a.backNumber ?? 0) - (b.backNumber ?? 0))
  const preview = useRemovalPreview(eventId, competitorId)
  const send = useRequestRemoval()
  const ready = preview.isSuccess && note.trim().length >= INCIDENT_NOTE_MIN

  function pickEvent(id: string) {
    setEventId(id)
    setCompetitorId('')
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Report a couple who did not dance"
      description="Nothing changes until the chairperson confirms."
      className="max-w-2xl"
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!ready || send.isPending}
            onClick={() =>
              send.mutate(
                { eventId, competitorId, reason, note },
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
            {send.isPending ? 'Sending…' : 'Send to chairperson'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex sm:col-span-2 [&>div]:w-full sm:[&>div]:w-full">
            <CompetitionSelect
              list={list}
              value={competitionId}
              onChange={(id) => {
                setChosen(id)
                pickEvent('')
              }}
            />
          </div>
          <Select
            label="Event"
            value={eventId}
            onChange={(e) => pickEvent(e.target.value)}
            disabled={events.length === 0}
            hint={rounds.isSuccess && events.length === 0 ? 'No event here has a published final yet.' : undefined}
          >
            <option value="">Choose an event</option>
            {events.map((r) => (
              <option key={r.eventId} value={r.eventId}>
                {eventCode({ number: r.eventNumber })} {eventDances(r)}
              </option>
            ))}
          </Select>
          <Select label="Couple" value={competitorId} onChange={(e) => setCompetitorId(e.target.value)} disabled={couples.length === 0}>
            <option value="">Choose a couple</option>
            {couples.map((c) => (
              <option key={c.id} value={c.id}>
                {c.backNumber ?? '–'} {competitorName(c.names)}
              </option>
            ))}
          </Select>
          <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value as IncidentReason)}>
            {(Object.keys(REASON_LABEL) as IncidentReason[]).map((r) => (
              <option key={r} value={r}>
                {REASON_LABEL[r]}
              </option>
            ))}
          </Select>
        </div>
        <Textarea
          label="What happened"
          required
          rows={2}
          maxLength={INCIDENT_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          hint="For example: did not dance, marked by mistake."
        />

        {competitorId !== '' &&
          (preview.isError ? (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-small text-neutral-900">
              {preview.error.message}
            </p>
          ) : !preview.data ? (
            <SkeletonList rows={3} />
          ) : (
            <>
              <section aria-label="Marks they were given" className="flex flex-col gap-2">
                <h3 className="text-small font-semibold text-neutral-900">Marks they were given</h3>
                <IncidentMarks marks={preview.data.marks} />
              </section>
              <section aria-label="What changes" className="flex flex-col gap-2">
                <h3 className="text-small font-semibold text-neutral-900">What changes</h3>
                <PlaceChanges changes={preview.data.changes} narrow />
              </section>
            </>
          ))}
      </div>
    </Dialog>
  )
}
