import { DISCIPLINE_DANCES, Discipline, type Event } from '@bis/shared'
import { useState, type FormEvent } from 'react'
import { Button, Dialog, Input, Select, Textarea, toast } from '../../components/ui/index.ts'
import { useSaveEvent, useCatalog, useCompetitionFees } from '../../hooks/index.ts'
import { useCompetitions } from '../../hooks/queries.ts'
import { cn } from '../../lib/cn.ts'
import { DANCE_LABEL, DISCIPLINE_LABEL, eventCode, formatPeso, todayIso } from '../../lib/format.ts'

const FORM_ID = 'event-form'

const isFinished = (date: string | undefined) => Boolean(date) && date! < todayIso()

function EventForm({
  competitionId,
  event,
  nextNumber,
  onDone,
}: {
  competitionId: string
  event: Event | null
  nextNumber: number
  onDone: () => void
}) {
  const save = useSaveEvent()
  const { catalog } = useCatalog()
  // What can be chosen, and what this event already has even if it was deleted since
  const kinds = catalog.kinds.filter((k) => !k.retired || k.id === event?.kind)
  const classes = (catalog.classes ?? []).filter((c) => !c.retired || c.name === event?.class)
  const ageGroups = catalog.ageGroups.filter((g) => !g.retired || g.id === event?.ageGroup)
  const [number, setNumber] = useState(String(event?.number ?? nextNumber))
  const [ageGroup, setAgeGroup] = useState(event?.ageGroup ?? ageGroups[0]?.id ?? '')
  const [cls, setCls] = useState(event?.class ?? classes[0]?.name ?? '')
  const [discipline, setDiscipline] = useState(event?.discipline ?? Discipline.Latin)
  const [dances, setDances] = useState(event?.dances ?? [])
  const [type, setType] = useState(event?.isSolo === false ? (event.isDuo ? 'duo' : 'couple') : 'solo')
  const [kind, setKind] = useState(event?.kind ?? kinds.find((k) => k.id === 'standard')?.id ?? kinds[0]?.id ?? '')
  const [province, setProvince] = useState(event?.province ?? '')
  const [syllabus, setSyllabus] = useState(event?.syllabus ?? '')
  const [ranking, setRanking] = useState(event?.usesPoints ?? true)
  const [feeId, setFeeId] = useState(event?.feeId ?? '')
  const fees = useCompetitionFees(competitionId)
  const competition = useCompetitions().data?.find((c) => c.id === competitionId)
  const paid = competition?.paymentRequired !== false
  // In a finished competition what defines an event is locked; its fee, ranking and syllabus can still be corrected
  const finished = isFinished(competition?.date)
  const locked = finished && event !== null
  const [error, setError] = useState<string | null>(null)
  const picked = kinds.find((k) => k.id === kind)
  const closed = picked?.closedToProvince === true
  const disciplines = Object.values(Discipline).filter((d) => picked?.disciplines.includes(d) ?? true)

  function pickKind(next: string) {
    setKind(next)
    const allowed = kinds.find((k) => k.id === next)?.disciplines
    // A kind danced in one discipline only moves the event to it
    if (allowed && !allowed.includes(discipline)) pickDiscipline(allowed[0]!)
  }

  function pickDiscipline(next: Discipline) {
    setDiscipline(next)
    // Dances belong to one discipline, so a switch clears the old picks
    setDances([])
  }

  const toggle = (dance: (typeof dances)[number]) =>
    setDances((d) => (d.includes(dance) ? d.filter((x) => x !== dance) : [...d, dance]))

  function submit(e: FormEvent) {
    e.preventDefault()
    const n = number.trim()
    if (!/^\d+$/.test(n)) return setError('The event number is a whole number.')
    if (dances.length === 0) return setError('Choose at least one dance.')
    if (closed && !province.trim()) return setError('Enter the province this event is closed to.')
    setError(null)
    save.mutate(
      {
        competitionId,
        id: event?.id,
        input: { number: Number(n), ageGroup, class: cls, discipline, dances, isSolo: type === 'solo', isDuo: type === 'duo', kind, syllabus: syllabus.trim(), usesPoints: ranking, feeId: feeId || null, ...(closed ? { province: province.trim() } : {}) },
      },
      {
        onSuccess: (saved) => {
          toast.success(`${event ? 'Saved' : 'Added'} ${eventCode(saved)}`)
          onDone()
        },
        onError: (err) => setError(err.message),
      },
    )
  }

  return (
    <>
      <form id={FORM_ID} onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {finished && <p className="text-small text-neutral-600 sm:col-span-2">{event ? 'This competition is finished. What defines the event is locked; its fee, ranking and syllabus can still be corrected.' : 'This competition is finished, so it cannot get new events.'}</p>}
        <Input
          label="Event number" required
          disabled={locked}
          inputMode="numeric"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          className="font-mono tabular-nums"
        />
        <Select label="Type" required disabled={locked} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="solo">Solo</option>
          <option value="duo">Duo</option>
          <option value="couple">Couple</option>
        </Select>
        <Select label="Kind" required disabled={locked} hint="Sets the disciplines and who may enter." value={kind} onChange={(e) => pickKind(e.target.value)}>
          {kinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </Select>
        {paid && (
          <div className="sm:col-span-2">
            <Select
              label="Fee"
              hint={fees.data?.length === 0 ? 'This competition has no fees yet. The admin adds them under Fees and payment details.' : 'An event without a fee cannot be entered.'}
              value={feeId}
              onChange={(e) => setFeeId(e.target.value)}
            >
              <option value="">No fee yet</option>
              {(fees.data ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {`${f.name} (${formatPeso(f.amount)})`}
                </option>
              ))}
            </Select>
          </div>
        )}
        {closed && (
          <div className="sm:col-span-2">
            <Input label="Open to province" required disabled={locked} hint="Only teams from this province can be entered." value={province} onChange={(e) => setProvince(e.target.value)} />
          </div>
        )}
        <Select label="Age group" required disabled={locked} value={ageGroup} onChange={(e) => setAgeGroup(e.target.value)}>
          {ageGroups.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select label="Class" required disabled={locked} value={cls} onChange={(e) => setCls(e.target.value)}>
          {classes.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label="Discipline" required disabled={locked} value={discipline} onChange={(e) => pickDiscipline(e.target.value as Discipline)}>
          {disciplines.map((d) => (
            <option key={d} value={d}>
              {DISCIPLINE_LABEL[d]}
            </option>
          ))}
        </Select>
        <fieldset className="flex flex-col gap-2 sm:col-span-2">
          <legend className="mb-1.5 text-small font-medium text-neutral-600">Dances</legend>
          <div className="flex flex-wrap gap-2">
            {DISCIPLINE_DANCES[discipline].map((dance) => (
              <button
                key={dance}
                type="button"
                aria-pressed={dances.includes(dance)}
                disabled={locked}
                onClick={() => toggle(dance)}
                className={cn(
                  'rounded-md border px-3 py-1.5 text-small transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  dances.includes(dance)
                    ? 'border-neutral-900 bg-neutral-50 font-medium text-neutral-900'
                    : 'border-neutral-200 text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50',
                )}
              >
                {DANCE_LABEL[dance]}
              </button>
            ))}
          </div>
      </fieldset>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label className="flex cursor-pointer items-center gap-3 text-small text-neutral-900">
          <input type="checkbox" checked={ranking} onChange={(e) => setRanking(e.target.checked)} className="size-5 accent-neutral-900" />
          Ranking event
        </label>
        <p className="text-small text-neutral-600">Its results earn ranking points. Turn off for an event that does not count towards the rankings.</p>
      </div>
      <div className="sm:col-span-2">
        <Textarea
          label="Syllabus"
          rows={4}
          hint="Shown to the adjudicators under their numbers. Leave empty to use the standard text for Juvenile up to Junior I."
          value={syllabus}
          onChange={(e) => setSyllabus(e.target.value)}
        />
      </div>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-small text-danger">
          {error}
        </p>
      )}
    </>
  )
}

// Adds an event to the competition, or edits the one given
export function EventDialog({
  open,
  competitionId,
  event,
  nextNumber,
  onClose,
}: {
  open: boolean
  competitionId: string
  event: Event | null
  nextNumber: number
  onClose: () => void
}) {
  const editing = event !== null
  const finished = isFinished(useCompetitions().data?.find((c) => c.id === competitionId)?.date)
  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-lg"
      title={editing ? `Edit ${eventCode(event)}` : 'Add event'}
      description={editing ? 'Correct the event details.' : 'The event is added to the end of the schedule.'}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {finished ? 'Close' : 'Cancel'}
          </Button>
          {!finished && (
            <Button type="submit" form={FORM_ID}>
              {editing ? 'Save changes' : 'Add event'}
            </Button>
          )}
        </>
      }
    >
      {open && (
        <EventForm
          key={event?.id ?? 'new'}
          competitionId={competitionId}
          event={event}
          nextNumber={nextNumber}
          onDone={onClose}
        />
      )}
    </Dialog>
  )
}
