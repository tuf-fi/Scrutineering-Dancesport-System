import type { IncidentMark, PlaceChange, PlaceRange } from '@bis/shared'
import { Table } from '../../../components/ui/index.ts'
import { DANCE_LABEL, ROUND_TYPE_LABEL, competitorName, ordinal } from '../../../lib/format.ts'

const rangeText = (r: PlaceRange) => (r.to > r.from ? `${ordinal(r.from)}–${ordinal(r.to)}` : ordinal(r.from))

// Who marked the couple, one line for each round and dance
export function IncidentMarks({ marks }: { marks: IncidentMark[] }) {
  if (marks.length === 0) return <p className="text-small text-neutral-600">No adjudicator marked this couple.</p>
  const lines = new Map<string, IncidentMark[]>()
  for (const m of marks) {
    const key = `${ROUND_TYPE_LABEL[m.roundType]}, ${DANCE_LABEL[m.dance]}`
    lines.set(key, [...(lines.get(key) ?? []), m])
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {[...lines].map(([where, list]) => (
        <li key={where} className="text-small text-neutral-900">
          <span className="font-semibold">{where}:</span>{' '}
          {list.every((m) => m.placing === null) ? 'X from ' : ''}
          {list.map((m) => `${m.letter} (${m.adjudicator})${m.placing === null ? '' : `, ${ordinal(m.placing)}`}`).join(', ')}
        </li>
      ))}
    </ul>
  )
}

// The couple being removed or put back leads the list; narrow places such as a dialog leave the names to the row's panel
export function PlaceChanges({ changes, narrow = false }: { changes: PlaceChange[]; narrow?: boolean }) {
  const subject = (c: PlaceChange) => c.after === null || c.before === null
  const rows = [...changes.filter(subject), ...changes.filter((c) => !subject(c))]
  const points = changes.some((c) => c.pointsBefore !== c.pointsAfter)
  return (
    <Table<PlaceChange>
      variant="plain"
      dense
      rows={rows}
      rowKey={(c) => c.competitorId}
      minWidthClass="min-w-0"
      paginationLabel="Place changes pagination"
      detailTitle={(c) => competitorName(c.names)}
      empty={{ title: 'No places change' }}
      columns={[
        { key: 'back', header: 'Back no.', cell: (c) => c.backNumber ?? '–', mono: true },
        { key: 'who', header: 'Competitor', wrap: true, cell: (c) => <span className="font-medium">{competitorName(c.names)}</span>, hideBelow: narrow ? '2xl' : 'xl', ...(narrow ? {} : { detail: false as const }) },
        { key: 'before', header: 'Before', cell: (c) => (c.before ? rangeText(c.before) : 'Removed'), mono: true },
        { key: 'after', header: 'After', cell: (c) => (c.after ? rangeText(c.after) : <span className="font-semibold text-danger">Removed</span>), mono: true, bold: true },
        ...(points ? [{ key: 'points', header: 'Points', cell: (c: PlaceChange) => (c.pointsBefore === c.pointsAfter ? c.pointsAfter : `${c.pointsBefore} → ${c.pointsAfter}`), mono: true }] : []),
      ]}
    />
  )
}
