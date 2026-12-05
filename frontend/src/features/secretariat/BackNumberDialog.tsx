import type { CompetitorRow } from '@bis/shared'
import { useState, type FormEvent } from 'react'
import { Button, Dialog, Input, Select, toast } from '../../components/ui/index.ts'
import { useCompetitions, useCompetitorRows, useSetBackNumber } from '../../hooks/index.ts'
import { competitorName } from '../../lib/format.ts'

const FORM_ID = 'back-number-form'

function BackNumberForm({ competitionId, competitor, onDone }: { competitionId: string; competitor: CompetitorRow; onDone: () => void }) {
  const save = useSetBackNumber()
  const [value, setValue] = useState(competitor.backNumber?.toString() ?? '')
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    const text = value.trim()
    if (text !== '' && !/^\d+$/.test(text)) return setError('Use a whole number, or leave empty to clear it.')
    setError(null)
    save.mutate(
      { competitionId, id: competitor.id, backNumber: text === '' ? null : Number(text) },
      {
        onSuccess: () => {
          toast.success('Back number saved')
          onDone()
        },
        onError: (e) => setError(e.message),
      },
    )
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate>
      <Input
        label="Back number" required
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        error={error ?? undefined}
        className="font-mono tabular-nums"
        autoFocus
      />
    </form>
  )
}

// With no competition chosen on the page, the dialog asks which one, starting at the next to be held
function BackNumberFields({ competitionId, competitor, onDone }: { competitionId: string | null; competitor: CompetitorRow; onDone: () => void }) {
  const competitions = useCompetitions()
  const [picked, setPicked] = useState('')
  const byDate = [...(competitions.data ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  const today = new Date().toLocaleDateString('en-CA')
  const id = competitionId ?? (picked || (byDate.find((c) => c.date >= today) ?? byDate.at(-1))?.id)
  const rows = useCompetitorRows(id)
  const current = competitionId ? competitor : rows.data?.find((c) => c.id === competitor.id)

  return (
    <div className="flex flex-col gap-4">
      {!competitionId && (
        <Select label="Competition" value={id ?? ''} onChange={(e) => setPicked(e.target.value)}>
          {[...byDate].reverse().map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      )}
      {id && current && <BackNumberForm key={`${id}:${competitor.id}`} competitionId={id} competitor={current} onDone={onDone} />}
    </div>
  )
}

export function BackNumberDialog({ competitionId, competitor, onClose }: { competitionId: string | null; competitor: CompetitorRow | null; onClose: () => void }) {
  return (
    <Dialog
      open={competitor !== null}
      onClose={onClose}
      title="Back number"
      description={competitor ? competitorName(competitor.names) : undefined}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID}>
            Save
          </Button>
        </>
      }
    >
      {competitor && <BackNumberFields key={competitor.id} competitionId={competitionId} competitor={competitor} onDone={onClose} />}
    </Dialog>
  )
}
