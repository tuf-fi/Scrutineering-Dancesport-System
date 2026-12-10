import type { MedalAward } from '@bis/shared'
import { useState } from 'react'
import { CompetitionSelect } from '../../components/CompetitionSelect.tsx'
import { ErrorState, PageHeader, Select, Table, Toolbar, type Column } from '../../components/ui/index.ts'
import { useCatalog, useMedalAwards } from '../../hooks/index.ts'
import { useCompetitionChoice } from '../../hooks/useCompetitionChoice.ts'
import { competitorName, eventCode } from '../../lib/format.ts'

const MEDALS = ['Gold', 'Silver', 'Bronze'] as const
type Entries = 'all' | 'solo' | 'couples'
const FITS: Record<Entries, (award: MedalAward) => boolean> = {
  all: () => true,
  solo: (a) => a.names.length === 1,
  couples: (a) => a.names.length === 2,
}

interface TeamTally {
  team: string
  counts: [number, number, number]
  total: number
  awards: MedalAward[]
}

// Every dancer gets a medal, so a couple counts two. Teams are ranked by golds, then silvers, then bronzes
function tally(awards: MedalAward[]): TeamTally[] {
  const teams = new Map<string, TeamTally>()
  for (const a of awards) {
    const team = a.teamName || 'No team'
    const row = teams.get(team) ?? teams.set(team, { team, counts: [0, 0, 0], total: 0, awards: [] }).get(team)!
    row.counts[a.place - 1]! += a.names.length
    row.total += a.names.length
    row.awards.push(a)
  }
  return [...teams.values()].sort(
    (a, b) => b.counts[0] - a.counts[0] || b.counts[1] - a.counts[1] || b.counts[2] - a.counts[2] || a.team.localeCompare(b.team),
  )
}

export function MedalsPage() {
  const { eventGrade } = useCatalog()
  const [chosen, setChosen] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entries>('all')
  const { list, competitionId } = useCompetitionChoice(chosen)
  const awards = useMedalAwards(competitionId ?? '')

  if (awards.isError) return <ErrorState onRetry={() => void awards.refetch()} />

  const shown = (awards.data ?? []).filter(FITS[entries])
  const teams = tally(shown)
  const loading = awards.isLoading || !competitionId
  const empty = { title: 'No medals yet', description: 'Medals appear here as finals are approved.' }
  const eventName = (a: MedalAward) => `${eventCode({ number: a.eventNumber })} ${eventGrade(a)}`

  const count = (key: string, header: string, value: (r: TeamTally) => number): Column<TeamTally> => ({
    key,
    header,
    cell: value,
    footer: teams.reduce((sum, r) => sum + value(r), 0),
    mono: true,
    align: 'right',
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Medal tally" description="Medals from approved finals. Each dancer counts one, so a couple counts two." />

      <Toolbar>
        <CompetitionSelect list={list} value={competitionId} onChange={setChosen} />
        <Select label="Entries" value={entries} onChange={(e) => setEntries(e.target.value as Entries)}>
          <option value="all">All</option>
          <option value="solo">Solo</option>
          <option value="couples">Couples</option>
        </Select>
      </Toolbar>

      <section aria-label="Medals by team" className="flex flex-col gap-3">
        <h2 className="text-small font-bold uppercase tracking-wide text-neutral-900">By team</h2>
        <Table<TeamTally>
          loading={loading}
          rows={teams}
          rowKey={(r) => r.team}
          minWidthClass="min-w-0"
          paginationLabel="Team medals pagination"
          empty={empty}
          detailTitle={(r) => r.team}
          // The events behind this team's medals
          detailExtra={(r) => (
            <ul aria-label="Medals won" className="flex flex-col">
              {r.awards.map((a) => (
                <li key={`${a.eventId}:${a.competitorId}`} className="flex justify-between gap-4 border-t border-neutral-100 py-3 text-small">
                  <span className="flex flex-col">
                    <span className="font-medium text-neutral-900">{eventName(a)}</span>
                    <span className="text-neutral-600">{competitorName(a.names)}</span>
                  </span>
                  <span className="whitespace-nowrap text-neutral-900">
                    {MEDALS[a.place - 1]} × {a.names.length}
                  </span>
                </li>
              ))}
            </ul>
          )}
          columns={[
            { key: 'team', header: 'Team', footer: 'Total', cell: (r) => <span className="font-medium text-neutral-900">{r.team}</span> },
            ...MEDALS.map((medal, i) => count(medal, medal, (r) => r.counts[i]!)),
            count('total', 'Total', (r) => r.total),
          ]}
        />
      </section>
    </div>
  )
}
