import { ProgramKind, ProgramStatus, type ProgramRow } from '@bis/shared'
import { useState, type FormEvent } from 'react'
import { Button, Dialog, Input, Select, toast } from '../../components/ui/index.ts'
import { useAddProgramBreak, useUpdateProgramSlot } from '../../hooks/index.ts'
import { programLineName } from '../../lib/format.ts'

const FORM_ID = 'program-line-form'

function LineForm({
  competitionId,
  row,
  rows,
  onDone,
}: {
  competitionId: string
  row: ProgramRow | null
  rows: ProgramRow[]
  onDone: () => void
}) {
  // "After line" counts the numbers the program shows, and puts the line after the last of a group
  const lastNumber = rows.at(-1)?.number ?? 0
  const above = row ? rows.find((r) => r.sequence === row.sequence - 1) : undefined
  const waiting = (r: ProgramRow) => r.status === ProgramStatus.Upcoming || r.status === ProgramStatus.Next
  const canTogether = row?.kind === ProgramKind.Round && above?.kind === ProgramKind.Round && (row.together || (waiting(row) && waiting(above)))
  const [together, setTogether] = useState(row?.together ?? false)
  const add = useAddProgramBreak(competitionId)
  const update = useUpdateProgramSlot(competitionId)
  const [kind, setKind] = useState<ProgramKind>(ProgramKind.Break)
  const [label, setLabel] = useState(row?.label ?? '')
  const [minutes, setMinutes] = useState(String(row?.minutes ?? 15))
  const [after, setAfter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const isRound = row?.kind === ProgramKind.Round || row?.kind === ProgramKind.Redance

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!/^\d+$/.test(minutes.trim())) return setError('Minutes is a whole number.')
    const afterText = after.trim()
    if (afterText && (!/^\d+$/.test(afterText) || Number(afterText) > lastNumber)) {
      return setError(`Put it after a line from 0 to ${lastNumber}, or leave that empty for the end.`)
    }
    setError(null)
    const onError = (err: Error) => setError(err.message)
    if (row) {
      update.mutate(
        {
          slotId: row.slotId,
          input: isRound
            ? { ...(Number(minutes) !== row.minutes ? { minutes: Number(minutes) } : {}), ...(canTogether && together !== row.together ? { together } : {}) }
            : { minutes: Number(minutes), label },
        },
        {
          onError,
          onSuccess: () => {
            toast.success('Saved')
            onDone()
          },
        },
      )
      return
    }
    add.mutate(
      { kind, label, minutes: Number(minutes), ...(afterText ? { afterSequence: rows.findLast((r) => r.number === Number(afterText))?.sequence ?? 0 } : {}) },
      {
        onError,
        onSuccess: () => {
          toast.success(`Added ${label.trim()}`)
          onDone()
        },
      },
    )
  }

  return (
    <>
      <form id={FORM_ID} onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {!row && (
          <Select label="Type" value={kind} onChange={(e) => setKind(e.target.value as ProgramKind)}>
            <option value={ProgramKind.Break}>Break</option>
            <option value={ProgramKind.Awarding}>Awarding</option>
          </Select>
        )}
        {!isRound && <Input label="Name" required value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Lunch" />}
        <Input
          label="Minutes" required
          inputMode="numeric"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="font-mono tabular-nums"
        />
        {canTogether && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 sm:col-span-2">
            <input type="checkbox" className="size-4 accent-gold-500" checked={together} onChange={(e) => setTogether(e.target.checked)} />
            <span className="text-body">
              Danced together with the line above
              <span className="block text-small text-neutral-500">They share one sequence number, one start time and one length.</span>
            </span>
          </label>
        )}
        {!row && (
          <Input
            label="After line"
            inputMode="numeric"
            value={after}
            onChange={(e) => setAfter(e.target.value)}
            hint="Empty puts it at the end."
            className="font-mono tabular-nums"
          />
        )}
      </form>
      {error && (
        <p role="alert" className="mt-4 text-small text-danger">
          {error}
        </p>
      )}
    </>
  )
}

// Adds a break or the awarding, or edits the minutes (and name) of the line given
export function ProgramLineDialog({
  open,
  competitionId,
  row,
  rows,
  onClose,
}: {
  open: boolean
  competitionId: string
  row: ProgramRow | null
  rows: ProgramRow[]
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={row ? programLineName(row) : 'Add a break'}
      description={row ? 'Every time after this line moves with its length. Lines danced together share one length.' : 'A break or the awarding between rounds.'}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID}>
            {row ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      {open && (
        <LineForm key={row?.slotId ?? 'new'} competitionId={competitionId} row={row} rows={rows} onDone={onClose} />
      )}
    </Dialog>
  )
}
