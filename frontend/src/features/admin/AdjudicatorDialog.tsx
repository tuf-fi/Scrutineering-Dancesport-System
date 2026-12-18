import { compareLetters, freeLetters as openLetters, type Adjudicator } from '@bis/shared'
import { useState, type FormEvent } from 'react'
import { Button, Dialog, Input, Select, toast } from '../../components/ui/index.ts'
import { useCreateAdjudicator, useUpdateAdjudicator } from '../../hooks/index.ts'
import { PhotoInput } from '../../components/PhotoInput.tsx'

const FORM_ID = 'adjudicator-form'

function AdjudicatorForm({
  adjudicator,
  freeLetters,
  onSubmit,
}: {
  adjudicator: Adjudicator | null
  freeLetters: string[]
  onSubmit: (values: { name: string; letter: string; photo: string; counted: boolean }) => void
}) {
  const [name, setName] = useState(adjudicator?.name ?? '')
  const [photo, setPhoto] = useState(adjudicator?.photo ?? '')
  const [photoError, setPhotoError] = useState<string | undefined>()
  const [picked, setPicked] = useState(adjudicator?.letter ?? '')
  const [counted, setCounted] = useState(adjudicator?.counted !== false)
  const [error, setError] = useState<string | undefined>()
  const letters = adjudicator ? [...freeLetters, adjudicator.letter].sort(compareLetters) : freeLetters
  // The letter shown is always one that is open to them right now, even if the list changed while the form was open
  const letter = letters.includes(picked) ? picked : (letters[0] ?? '')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setError('Enter a name.')
    setError(undefined)
    if (!photo) return setPhotoError('Add a photo.')
    setPhotoError(undefined)
    onSubmit({ name, letter, photo, counted })
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="grid gap-4">
      <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
      <PhotoInput name={name} value={photo} onChange={(p) => { setPhoto(p); setPhotoError(undefined) }} error={photoError} />
      <Select label="Letter" value={letter} onChange={(e) => setPicked(e.target.value)}>
        {letters.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </Select>
      <label className="flex cursor-pointer items-start gap-3 text-small text-neutral-900">
        <input type="checkbox" checked={counted} onChange={(e) => setCounted(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-neutral-900" />
        <span className="flex flex-col gap-0.5">
          Marks count in the results
          <span className="text-neutral-600">Turn off for an adjudicator who marks for experience. They still mark, but their marks are left out of the results everywhere.</span>
        </span>
      </label>
    </form>
  )
}

// Adds an adjudicator with a free letter, or edits the one given
export function AdjudicatorDialog({
  open,
  adjudicator,
  takenLetters,
  onClose,
}: {
  open: boolean
  adjudicator: Adjudicator | null
  takenLetters: string[]
  onClose: () => void
}) {
  const create = useCreateAdjudicator()
  const update = useUpdateAdjudicator()
  const editing = adjudicator !== null
  const [failure, setFailure] = useState<string | null>(null)
  const pending = create.isPending || update.isPending

  function close() {
    setFailure(null)
    onClose()
  }

  function submit(values: { name: string; letter: string; photo: string; counted: boolean }) {
    setFailure(null)
    if (adjudicator) {
      update.mutate(
        { id: adjudicator.id, ...values },
        {
          onSuccess: () => {
            toast.success(`${values.letter} updated`)
            close()
          },
          onError: (e) => setFailure(e.message),
        },
      )
    } else {
      create.mutate(values, {
        onSuccess: (a) => {
          toast.success(`Added adjudicator ${a.letter}`)
          close()
        },
        onError: (e) => setFailure(e.message),
      })
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={editing ? 'Edit adjudicator' : 'Add an adjudicator'}
      description={editing ? 'Change the name, photo, letter or whether their marks count.' : 'Pick the letter they will mark under.'}
      actions={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Saving…' : editing ? 'Save changes' : 'Add adjudicator'}
          </Button>
        </>
      }
    >
      <AdjudicatorForm
        key={adjudicator?.id ?? 'new'}
        adjudicator={adjudicator}
        freeLetters={openLetters(takenLetters)}
        onSubmit={submit}
      />
      {failure && (
        <p role="alert" className="mt-4 text-small text-danger">
          {failure}
        </p>
      )}
    </Dialog>
  )
}
