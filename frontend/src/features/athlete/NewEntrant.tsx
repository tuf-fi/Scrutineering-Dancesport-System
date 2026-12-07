import { nameKey, type MemberRosterRow } from '@bis/shared'
import { useState } from 'react'
import { Button, Dialog, Select, toast } from '../../components/ui/index.ts'
import { useAddMyEntrant, useMyRoster } from '../../hooks/index.ts'

const pairKey = (names: string[]) => names.map(nameKey).sort().join('|')

// A team pairs athletes on its list into a dancer or couple to enter; one already on file is just picked
export function NewEntrant({ entrants, onAdded }: { entrants: MemberRosterRow[]; onAdded: (competitorId: string) => void }) {
  const roster = useMyRoster()
  const add = useAddMyEntrant()
  const [open, setOpen] = useState(false)
  const [dancerId, setDancerId] = useState('')
  const [partnerId, setPartnerId] = useState('')
  const [error, setError] = useState<string | undefined>()
  const athletes = (roster.data?.dancers ?? []).flatMap((d) => (d.athleteId ? [{ id: d.athleteId, name: d.name }] : []))

  function close() {
    setOpen(false)
    setDancerId('')
    setPartnerId('')
    setError(undefined)
  }

  function save() {
    if (!dancerId) return setError('Choose the dancer.')
    const ids = partnerId ? [dancerId, partnerId] : [dancerId]
    const names = ids.map((id) => athletes.find((a) => a.id === id)?.name ?? '')
    const known = entrants.find((r) => pairKey(r.names) === pairKey(names))
    if (known) {
      onAdded(known.competitorId)
      return close()
    }
    add.mutate(ids, {
      onSuccess: (row) => {
        onAdded(row.competitorId)
        toast.success(`${row.names.join(' & ')} added. Choose the events.`)
        close()
      },
      onError: (e) => setError(e.message),
    })
  }

  return (
    <>
      <Button type="button" variant="secondary" size="sm" className="w-fit" disabled={athletes.length === 0} onClick={() => setOpen(true)}>
        New dancer or couple
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="New dancer or couple"
        description="Pick athletes on your team. Their details come from their records."
        actions={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button disabled={add.isPending} onClick={save}>
              {add.isPending ? 'Adding…' : 'Add'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select label="Dancer" required value={dancerId} error={error} onChange={(e) => setDancerId(e.target.value)}>
            <option value="">Choose an athlete</option>
            {athletes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select label="Partner" value={partnerId} onChange={(e) => setPartnerId(e.target.value)} hint="Leave it for a solo entry.">
            <option value="">No partner (solo)</option>
            {athletes
              .filter((a) => a.id !== dancerId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </Select>
        </div>
      </Dialog>
    </>
  )
}
