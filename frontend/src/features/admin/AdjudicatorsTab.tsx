import type { Adjudicator } from '@bis/shared'
import { ClipboardCheck, KeyRound, LogOut, Pencil, Printer, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Avatars } from '../../components/Avatars.tsx'
import {
  Badge,
  Button,
  ErrorState,
  IconButton,
  SearchField,
  Select,
  Table,
  Toolbar,
  ToolbarActions,
  toast,
} from '../../components/ui/index.ts'
import { BulkDeleteDialog, type BulkTarget } from '../../components/BulkDeleteDialog.tsx'
import { DeleteDialog } from '../../components/DeleteDialog.tsx'
import {
  useAdjudicatorPins,
  useAdjudicators,
  useDeleteAdjudicator,
  useGeneratePins,
} from '../../hooks/index.ts'
import { AdjudicatorAssignments } from './AdjudicatorAssignments.tsx'
import { AdjudicatorDialog } from './AdjudicatorDialog.tsx'
import { SignOutDialog, type SignOutTarget } from './SignOutDialog.tsx'
import { CompetitionSelect } from '../../components/CompetitionSelect.tsx'

type View = 'newest' | 'oldest' | 'counted' | 'not-counted' | 'letter'

const VIEWS: Array<{ value: View; label: string }> = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'letter', label: 'Letter' },
  { value: 'counted', label: 'Counted' },
  { value: 'not-counted', label: 'Not counted' },
]

interface TabProps {
  competitionId: string
  competitions: Array<{ id: string; name: string }>
  onCompetitionChange: (id: string) => void
}

export function AdjudicatorsTab({ competitionId, competitions, onCompetitionChange }: TabProps) {
  const adjudicators = useAdjudicators()
  const pins = useAdjudicatorPins(competitionId)
  const generate = useGeneratePins()
  const remove = useDeleteAdjudicator()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('newest')
  // The adjudicator being edited, or 'new' while adding one
  const [editing, setEditing] = useState<Adjudicator | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<Adjudicator | null>(null)
  const [signOut, setSignOut] = useState<SignOutTarget | null>(null)
  const [bulkDelete, setBulkDelete] = useState<BulkTarget | null>(null)

  if (adjudicators.isError || pins.isError) {
    return <ErrorState onRetry={() => void Promise.all([adjudicators.refetch(), pins.refetch()])} />
  }

  // A deleted adjudicator stays in past results but is no longer listed
  const all = (adjudicators.data ?? []).filter((a) => !a.retired)
  const pinOf = (id: string) => pins.data?.find((p) => p.adjudicatorId === id)?.pin
  // The PINs come after the competition is known: until then nothing is missing and nothing is marked "Not set"
  const pinsKnown = competitionId !== "" && pins.data !== undefined
  const missing = pinsKnown ? all.filter((a) => !pinOf(a.id)).length : 0
  const needle = query.trim().toLowerCase()
  const order = new Map(all.map((a, i) => [a.id, a.added ?? i]))
  const byAdded = (a: Adjudicator, b: Adjudicator) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
  const visible = all
    .filter((a) => !needle || a.name.toLowerCase().includes(needle) || a.letter.toLowerCase() === needle)
    .filter((a) => (view === 'counted' ? a.counted !== false : view === 'not-counted' ? a.counted === false : true))
    .sort(view === 'oldest' ? byAdded : view === 'letter' ? () => 0 : (a, b) => byAdded(b, a))

  function run(adjudicatorId?: string) {
    generate.mutate(
      { competitionId, adjudicatorId },
      {
        onSuccess: () => toast.success(adjudicatorId ? 'New PIN set' : 'PINs generated'),
        onError: (e) => toast.error(e.message),
      },
    )
  }


  return (
    <div className="flex flex-col gap-6">
      <Toolbar>
        <SearchField className="w-full sm:w-72" label="Search adjudicators" value={query} onChange={setQuery} />
        <Select label="Show" value={view} onChange={(e) => setView(e.target.value as View)}>
          {VIEWS.map((v) => (
            <option key={v.value} value={v.value}>
              {v.label}
            </option>
          ))}
        </Select>
        {competitions.length > 0 && <CompetitionSelect list={competitions} value={competitionId} onChange={onCompetitionChange} />}
        <ToolbarActions>
          {competitionId && missing > 0 && (
            <Button variant="secondary" disabled={generate.isPending} onClick={() => run()}>
              Generate {missing} missing
            </Button>
          )}
          <Button onClick={() => setEditing('new')}>Add adjudicator</Button>
        </ToolbarActions>
      </Toolbar>

      <Table<Adjudicator>
        loading={adjudicators.isLoading}
        rows={visible}
        rowKey={(a) => a.id}
        minWidthClass="min-w-0"
        paginationLabel="Adjudicators pagination"
        detailTitle={(a) => a.name}
        bulk={{
          noun: 'adjudicator',
          actions: [
            ...(competitionId && pins.data && pins.data.length > 0
              ? [{
                  label: 'Print PIN cards',
                  icon: Printer,
                  run: (picked: Adjudicator[], done: () => void) => {
                    const withPin = picked.filter((a) => pinOf(a.id))
                    if (withPin.length === 0) return toast.error('None of the chosen adjudicators has a PIN yet.')
                    window.open(`/print/pin-cards/${competitionId}?ids=${withPin.map((a) => a.id).join(',')}`, '_blank')
                    done()
                  },
                }]
              : []),
            { label: 'Delete', icon: Trash2, tone: 'danger' as const, run: (picked: Adjudicator[], done: () => void) => setBulkDelete({ rows: picked.map((a) => ({ id: a.id, label: `${a.letter} ${a.name}` })), done }) },
          ],
        }}
        detailSections={(a) => [{ id: 'assignments', label: 'Assignments', icon: ClipboardCheck, content: <AdjudicatorAssignments adjudicatorId={a.id} /> }]}
        empty={
          needle
            ? { title: `No adjudicators match "${query.trim()}"`, description: 'Try a name or a letter.' }
            : { title: 'No adjudicators yet', description: competitionId ? 'Add the first adjudicator.' : 'Add the first adjudicator. PINs are made once there is a competition.' }
        }
        columns={[
          {
            key: 'name',
            header: 'Adjud',
            cell: (a) => (
              <div className="flex items-center gap-3">
                <Avatars names={[a.name]} photo={a.photo} />
                <span className="font-medium text-neutral-900">{a.name}</span>
                {a.counted === false && <Badge tone="neutral">Not counted</Badge>}
              </div>
            ),
          },
          {
            key: 'letter',
            header: 'Letter',
            mono: true,
            cell: (a) => <span className="text-body font-semibold">{a.letter}</span>,
          },
          {
            key: 'pin',
            header: 'PIN',
            mono: true,
            cell: (a) => pinOf(a.id) ?? (pinsKnown || competitionId === "" ? <span className="font-sans text-neutral-500">Not set</span> : null),
          },
          {
            key: 'actions',
            header: '',
            align: 'right',
            widthClass: 'w-32',
            cell: (a) => (
              <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                <IconButton icon={Pencil} label={`Edit ${a.name}`} onClick={() => setEditing(a)} />
                <IconButton
                  icon={KeyRound}
                  label={`${pinOf(a.id) ? 'New PIN' : 'Set PIN'} for ${a.name}`}
                  disabled={generate.isPending}
                  onClick={() => run(a.id)}
                />
                <IconButton icon={LogOut} label={`Sign ${a.name} out everywhere`} onClick={() => setSignOut({ kind: 'adjudicator', id: a.id, name: a.name })} />
                <IconButton icon={Trash2} tone="danger" label={`Delete ${a.name}`} onClick={() => setToDelete(a)} />
              </div>
            ),
          },
        ]}
      />

      <SignOutDialog target={signOut} onClose={() => setSignOut(null)} />

      <AdjudicatorDialog
        open={editing !== null}
        adjudicator={editing === 'new' ? null : editing}
        takenLetters={all.map((a) => a.letter)}
        onClose={() => setEditing(null)}
      />

      <BulkDeleteDialog
        noun="adjudicator"
        target={bulkDelete}
        remove={{ mutateAsync: ({ id }) => remove.mutateAsync({ id, cascade: true }) }}
        description="Anyone who has marked is kept in past results with their letter, name and marks, and loses their PIN. The rest are removed. Their letters can be given again."
        onClose={() => setBulkDelete(null)}
      />

      <DeleteDialog kind="adjudicator" target={toDelete ? { id: toDelete.id, label: toDelete.name } : null} remove={remove} onClose={() => setToDelete(null)} />
    </div>
  )
}
