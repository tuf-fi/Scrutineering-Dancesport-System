import { membershipPaidText, summitPaidLabel, type Coach } from '@bis/shared'
import { formatDate } from '../../lib/format.ts'
import { IdCard, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, ErrorState, IconButton, PageHeader, SearchField, Table, Toolbar, ToolbarActions } from '../../components/ui/index.ts'
import { BulkDeleteDialog, type BulkTarget } from '../../components/BulkDeleteDialog.tsx'
import { DeleteDialog } from '../../components/DeleteDialog.tsx'
import { useCoaches, useCompetitorRows, useDeleteCoach } from '../../hooks/index.ts'
import { CoachDialog } from './CoachDialog.tsx'

export function CoachesPage() {
  const coaches = useCoaches()
  const competitors = useCompetitorRows()
  const remove = useDeleteCoach()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Coach | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<Coach | null>(null)
  const [bulkDelete, setBulkDelete] = useState<BulkTarget | null>(null)

  if (coaches.isError) return <ErrorState onRetry={() => void coaches.refetch()} />

  // The chosen coaches' ID cards, or every member's
  const printCards = (ids: string[] = []) => window.open(`/print/member-cards/coach${ids.length > 0 ? `?ids=${ids.join(',')}` : ''}`, '_blank')
  const needle = query.trim().toLowerCase()
  const rows = (coaches.data ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle))
  const teams = new Map<string, number>()
  for (const c of competitors.data ?? []) {
    const id = c.details?.coachId
    if (id) teams.set(id, (teams.get(id) ?? 0) + 1)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Coaches" description="Each coach, with the year their membership and the Coaches Summit were paid." />

      <Toolbar>
        <SearchField className="w-full sm:w-64" label="Search coaches" value={query} onChange={setQuery} />
        <ToolbarActions>
          <Button variant="secondary" onClick={() => printCards()}>
            Print ID cards
          </Button>
          <Button onClick={() => setEditing('new')}>Add coach</Button>
        </ToolbarActions>
      </Toolbar>

      <Table<Coach>
        loading={coaches.isLoading}
        rows={rows}
        rowKey={(c) => c.id}
        minWidthClass="min-w-0"
        paginationLabel="Coaches pagination"
        detailTitle={(c) => c.name}
        bulk={{ noun: 'coach', actions: [{ label: 'Print ID cards', icon: IdCard, run: (picked, done) => { printCards(picked.map((c) => c.id)); done() } }, { label: 'Delete', icon: Trash2, tone: 'danger', run: (picked, done) => setBulkDelete({ rows: picked.map((c) => ({ id: c.id, label: c.name })), done }) }] }}
        empty={needle ? { title: 'No coaches match', description: 'Try a different name.' } : { title: 'No coaches yet', description: 'Add the coaches named on the entry forms.' }}
        columns={[
          { key: 'name', header: 'Coach', cell: (c) => <span className="font-medium">{c.name}</span> },
          { key: 'id', header: 'Membership ID', cell: (c) => c.membershipId ?? '–', mono: true, muted: true, hideBelow: 'sm' },
          { key: 'phone', header: 'Contact no.', cell: (c) => c.phone || '–', mono: true, muted: true, hideBelow: 'md' },
          { key: 'teams', header: 'Competitors', cell: (c) => teams.get(c.id) ?? 0, mono: true, align: 'center', hideBelow: 'sm' },
          { key: 'member', header: 'Membership', cell: (c) => membershipPaidText(c.memberYear, new Date().getFullYear()), mono: true, muted: true },
          { key: 'summit', header: 'Summit', cell: (c) => (c.summitYear ? summitPaidLabel(c.summitPeriod, c.summitYear) : 'Not paid'), mono: true, muted: true, hideBelow: 'md' },
          { key: 'attended', header: 'Attended', cell: (c) => (c.summits?.length ? `${c.summits.length} (last ${formatDate(c.summits[0]!)})` : '–'), mono: true, muted: true, hideBelow: '2xl' },
          {
            key: 'actions',
            header: '',
            align: 'right',
            widthClass: 'w-24',
            cell: (c) => (
              <div className="flex justify-end gap-0.5">
                <IconButton icon={Pencil} label={`Edit ${c.name}`} onClick={() => setEditing(c)} />
                <IconButton icon={Trash2} tone="danger" label={`Delete ${c.name}`} onClick={() => setToDelete(c)} />
              </div>
            ),
          },
        ]}
      />

      <CoachDialog open={editing !== null} coach={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      <BulkDeleteDialog noun="coach" target={bulkDelete} remove={remove} onClose={() => setBulkDelete(null)} />
      <DeleteDialog kind="coach" target={toDelete ? { id: toDelete.id, label: toDelete.name } : null} remove={remove} onClose={() => setToDelete(null)} />
    </div>
  )
}
