import type { CompetitorRow, Entry, Event, MedalAward } from '@bis/shared'
import { useState } from 'react'
import { CompetitionSelect } from '../../components/CompetitionSelect.tsx'
import { ErrorState, PageHeader, Select, Table, Toolbar, type Column } from '../../components/ui/index.ts'
import { useCatalog, useCompetitionEntries, useCompetitorRows, useEvents, useMedalAwards } from '../../hooks/index.ts'
import { useCompetitionChoice } from '../../hooks/useCompetitionChoice.ts'
import { competitorName, eventCode } from '../../lib/format.ts'

const MEDALS = ['Gold', 'Silver', 'Bronze'] as const
type Entries = 'all' | 'solo' | 'couples'
const FITS: Record<Entries, (size: number) => boolean> = {
  all: () => true,
  solo: (size) => size === 1,
  couples: (size) => size === 2,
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

// Medals each place needs, from who is entered: an event with two entries has no bronze, and a couple takes two
function toOrder(events: Event[], entries: Entry[], competitors: CompetitorRow[], fits: (size: number) => boolean) {
  const sizes = new Map(competitors.map((c) => [c.id, c.names.length]))
  const counts = [0, 0, 0]
  for (const event of events) {
    const entered = entries.filter((e) => e.eventId === event.id && !e.scratched)
    // Who will place is not known yet, so the largest entry sets how many each medal is for
    const size = Math.max(0, ...entered.map((e) => sizes.get(e.competitorId) ?? (event.isSolo ? 1 : 2)))
    if (!fits(size)) continue
    for (let place = 0; place < Math.min(counts.length, entered.length); place++) counts[place]! += size
  }
  return counts
}

export function MedalsPage() {
  const { eventGrade } = useCatalog()
  const [chosen, setChosen] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entries>('all')
  const { list, competitionId } = useCompetitionChoice(chosen)
  const awards = useMedalAwards(competitionId ?? '')
  const events = useEvents(competitionId)
  const entered = useCompetitionEntries(competitionId ?? '')
  const competitors = useCompetitorRows(competitionId)

  const queries = [awards, events, entered, competitors]
  if (queries.some((q) => q.isError)) return <ErrorState onRetry={() => queries.forEach((q) => void q.refetch())} />

  const needed = toOrder(events.data ?? [], entered.data ?? [], competitors.data ?? [], FITS[entries])
  const neededTotal = needed.reduce((sum, n) => sum + n, 0)
  const shown = (awards.data ?? []).filter((a) => FITS[entries](a.names.length))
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

      <section aria-label="Medals to order" className="flex flex-col gap-3">
        <h2 className="text-small font-bold uppercase tracking-wide text-neutral-900">To order</h2>
        <p className="text-small text-neutral-600">From the entries so far. Tied places can need extra medals.</p>
        <Table<{ medal: string; count: number }>
          loading={!competitionId || events.isLoading || entered.isLoading || competitors.isLoading}
          rows={neededTotal === 0 ? [] : MEDALS.map((medal, i) => ({ medal, count: needed[i]! }))}
          rowKey={(r) => r.medal}
          minWidthClass="min-w-0"
          paginationLabel="Medals to order pagination"
          empty={{ title: 'Nothing to order yet', description: 'The count appears once dancers are entered in events.' }}
          columns={[
            { key: 'medal', header: 'Medal', footer: 'Total', cell: (r) => <span className="font-medium text-neutral-900">{r.medal}</span> },
            { key: 'count', header: 'To order', footer: neededTotal, cell: (r) => r.count, mono: true, align: 'right' },
          ]}
        />
      </section>

      <section aria-label="Medals by team" className="flex flex-col gap-3">
        <h2 className="text-small font-bold uppercase tracking-wide text-neutral-900">Won by team</h2>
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
