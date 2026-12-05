import type { AgeGroup } from '@bis/shared'
import { ArrowUpRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Avatars } from '../../components/Avatars.tsx'
import { EmptyState, ErrorState, Pagination, SearchField, Select, Skeleton } from '../../components/ui/index.ts'
import { useTeams, useCompetitors, useRankingPoints, useCatalog } from '../../hooks/index.ts'
import { usePagination } from '../../hooks/usePagination.ts'
import { cn } from '../../lib/cn.ts'
import { competitorName } from '../../lib/format.ts'
import { HeaderStat, HeaderStats, PublicHeader } from './PublicHeader.tsx'

const COLS = 'lg:grid-cols-[minmax(0,1.6fr)_8rem_minmax(0,1fr)_1.5rem]'

// Every registered athlete, with the age group they scored the most ranking points in
export function AthleteDirectoryPage() {
  const { catalog, ageGroups, ageGroupLabel } = useCatalog()
  const competitors = useCompetitors()
  const teams = useTeams()
  const points = useRankingPoints()
  const [query, setQuery] = useState('')
  const [ageGroup, setAgeGroup] = useState('all')
  const [team, setTeam] = useState('all')
  const [kind, setKind] = useState('all')

  const rows = useMemo(() => {
    const teamById = new Map((teams.data ?? []).map((c) => [c.id, c.name]))
    const byAthlete = new Map<string, { total: number; byAge: Map<AgeGroup, number> }>()
    for (const p of points.data ?? []) {
      const entry = byAthlete.get(p.competitorId) ?? { total: 0, byAge: new Map<AgeGroup, number>() }
      entry.total += p.points
      entry.byAge.set(p.ageGroup, (entry.byAge.get(p.ageGroup) ?? 0) + p.points)
      byAthlete.set(p.competitorId, entry)
    }
    return (competitors.data ?? [])
      .filter((c) => !c.retired)
      .map((c) => {
        const scored = byAthlete.get(c.id)
        const age = scored ? [...scored.byAge].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined
        return { competitor: c, team: c.teamName ?? teamById.get(c.teamId), age }
      })
      .sort((a, b) => competitorName(a.competitor.names).localeCompare(competitorName(b.competitor.names)))
  }, [competitors.data, teams.data, points.data])

  const loading = competitors.isLoading || teams.isLoading || points.isLoading
  // An age group is offered only when someone in the list scored in it; a retired version counts as its family
  const familyOf = (id: string) => catalog.ageGroups.find((g) => g.id === id)?.family ?? id
  const present = new Set(rows.flatMap((r) => (r.age ? [familyOf(r.age)] : [])))
  const offered = loading ? ageGroups : ageGroups.filter((g) => present.has(g.family ?? g.id))

  const needle = query.trim().toLowerCase()
  const visible = rows.filter(
    (r) =>
      (team === 'all' || r.competitor.teamId === team) &&
      (kind === 'all' || (kind === 'solo' ? r.competitor.names.length === 1 : r.competitor.names.length > 1)) &&
      (ageGroup === 'all' || (r.age !== undefined && familyOf(r.age) === familyOf(ageGroup))) &&
      (!needle || `${competitorName(r.competitor.names)} ${r.team ?? ''} `.toLowerCase().includes(needle)),
  )
  const { page, setPage, pageSize, total, pageItems } = usePagination(visible, `${ageGroup}|${team}|${kind}|${needle}`)

  if (competitors.isError || teams.isError || points.isError) {
    return <ErrorState onRetry={() => void Promise.all([competitors.refetch(), teams.refetch(), points.refetch()])} />
  }


  return (
    <div className="flex flex-col gap-8">
      <PublicHeader
        title="Athletes"
        eyebrow="Directory"
        description="Solos and Couples athletes and their competition track record."
        aside={
          <HeaderStats>
            <HeaderStat value={loading ? '–' : rows.length} label="Athletes" />
            <HeaderStat value={loading ? '–' : new Set((teams.data ?? []).map((c) => c.id)).size} label="Teams" />
          </HeaderStats>
        }
      />

      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] sm:gap-x-4">
        <SearchField className="col-span-2 sm:col-span-full lg:col-span-2" label="Search athletes" value={query} onChange={setQuery} />
        <Select label="Team" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="all">All teams</option>
          {[...(teams.data ?? [])]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </Select>
        <Select label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">Solo and couples</option>
          <option value="solo">Solo</option>
          <option value="couple">Couple</option>
        </Select>
        {offered.length > 0 && (
          <Select label="Age group" value={ageGroup} onChange={(e) => setAgeGroup(e.target.value)}>
            <option value="all">All age groups</option>
            {offered.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        )}
      </div>

      <section aria-labelledby="directory" className="flex flex-col gap-4">
        <h2 id="directory" className="text-small font-bold uppercase tracking-wide text-neutral-900">
          All athletes
        </h2>

        {loading ? (
          <div aria-hidden>
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 border-t border-neutral-200 py-4 sm:px-3">
                <Skeleton className="size-9 rounded-full" />
                <Skeleton className="h-4 w-48" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={needle || ageGroup !== 'all' || team !== 'all' || kind !== 'all' ? 'No athletes match' : 'No athletes yet'}
            description={needle || ageGroup !== 'all' || team !== 'all' || kind !== 'all' ? 'Try a different name, team, type or age group.' : 'Athletes appear here once a team registers them.'}
          />
        ) : (
          <div>
            <div aria-hidden className={cn('hidden gap-x-8 px-3 pb-3 font-mono text-xs uppercase text-neutral-500 lg:grid', COLS)}>
              <span>Athlete</span>
              <span>Age group</span>
              <span>Represents</span>
              <span />
            </div>
            <ul aria-label="Athletes" className="border-b border-neutral-200">
              {pageItems.map((r) => (
                <li
                  key={r.competitor.id}
                  className={cn(
                    'group relative grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 border-t border-neutral-200 py-4 transition-colors hover:bg-gold-50 sm:px-3 lg:gap-x-8 lg:py-5',
                    COLS,
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatars names={r.competitor.names} />
                    <div className="flex min-w-0 flex-col">
                      <Link
                        to={`/competitors/${r.competitor.id}`}
                        state={{ from: 'athletes' }}
                        className="truncate font-semibold text-neutral-900 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-gold-500"
                      >
                        {competitorName(r.competitor.names)}
                      </Link>
                      <span className="truncate text-small text-neutral-600 lg:hidden">
                        {[r.team, r.age && ageGroupLabel(r.age)].filter(Boolean).join(' / ')}
                      </span>
                    </div>
                  </div>
                  <span className="hidden text-small text-neutral-700 lg:block">{r.age ? ageGroupLabel(r.age) : '–'}</span>
                  <span className="hidden truncate text-small text-neutral-600 lg:block">{r.team}</span>
                  <ArrowUpRight
                    aria-hidden
                    className="hidden size-5 text-neutral-400 transition duration-300 group-hover:rotate-45 group-hover:text-gold-500 lg:block"
                    strokeWidth={1.5}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        {!loading && total > pageSize && <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} label="Athletes pagination" />}
      </section>
    </div>
  )
}
