import type { MemberDancerRow, MemberRoster } from '@bis/shared'
import { useState } from 'react'
import { Link } from 'react-router'
import { SearchField, Select, Table, Toolbar } from '../../components/ui/index.ts'
import { useCatalog } from '../../hooks/index.ts'
import { eventCode, eventDances, formatDate, todayIso } from '../../lib/format.ts'

type Show = 'all' | 'competing' | 'not'

// The soonest competition still to come, else the latest one
function firstCompetition(list: MemberRoster['competitions']) {
  const today = todayIso()
  return list.filter((c) => c.date >= today).at(-1)?.id ?? list[0]?.id ?? ''
}

// Everyone on the list, with who is entered in the chosen competition and in which events
export function MemberDancers({ role, roster }: { role: 'coach' | 'team'; roster: MemberRoster }) {
  const { eventGrade } = useCatalog()
  const [query, setQuery] = useState('')
  const [competitionId, setCompetitionId] = useState(() => firstCompetition(roster.competitions))
  const [show, setShow] = useState<Show>('all')
  const [eventId, setEventId] = useState('')

  const events = roster.events.filter((e) => e.competitionId === competitionId)
  const code = new Map(events.map((e) => [e.id, eventCode(e)]))
  const inCompetition = (d: MemberDancerRow) => d.entries.filter((e) => e.competitionId === competitionId)
  // The partner and back number of the chosen event, or of every event in the competition
  const chosen = (d: MemberDancerRow) => inCompetition(d).filter((e) => !eventId || e.eventId === eventId)
  const partners = (d: MemberDancerRow) => [...new Set(chosen(d).flatMap((e) => (e.partner ? [e.partner] : [])))]
  const needle = query.trim().toLowerCase()
  const filtering = needle !== '' || show !== 'all' || eventId !== ''
  const shown = roster.dancers.filter((d) => {
    const entered = inCompetition(d)
    if (needle && !`${d.name} ${partners(d).join(' ')}`.toLowerCase().includes(needle)) return false
    if (show === 'competing' && entered.length === 0) return false
    if (show === 'not' && entered.length > 0) return false
    return !eventId || entered.some((e) => e.eventId === eventId)
  })
  const competing = roster.dancers.filter((d) => inCompetition(d).length > 0).length

  return (
    <>
      <Toolbar>
        <SearchField label="Search dancers" value={query} onChange={setQuery} />
        {roster.competitions.length > 0 && (
          <>
            <Select
              label="Competition"
              value={competitionId}
              onChange={(e) => {
                setCompetitionId(e.target.value)
                setEventId('')
              }}
            >
              {roster.competitions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {formatDate(c.date)}
                </option>
              ))}
            </Select>
            <Select label="Show" value={show} onChange={(e) => setShow(e.target.value as Show)}>
              <option value="all">All dancers ({roster.dancers.length})</option>
              <option value="competing">Competing ({competing})</option>
              <option value="not">Not competing ({roster.dancers.length - competing})</option>
            </Select>
            <Select label="Event" value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">All events</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {eventCode(e)} · {eventGrade(e)} · {eventDances(e)}
                </option>
              ))}
            </Select>
          </>
        )}
      </Toolbar>
      <Table<MemberDancerRow>
        rows={shown}
        rowKey={(d) => `${d.athleteId ?? ''}:${d.name}`}
        empty={
          filtering
            ? { title: 'No dancers match' }
            : { title: 'No dancers yet', description: role === 'team' ? 'Athletes appear here once they link their account to your team.' : 'Athletes appear here once they name you as their coach.' }
        }
        paginationLabel="Dancers pagination"
        columns={[
          {
            key: 'name',
            header: 'Dancer',
            bold: true,
            cell: (d) =>
              d.competitorId ? (
                <Link to={`/competitors/${d.competitorId}`} className="underline decoration-neutral-400 underline-offset-4 hover:decoration-gold-500">
                  {d.name}
                </Link>
              ) : (
                d.name
              ),
          },
          { key: 'partner', header: 'Partner', muted: true, hideBelow: 'sm', cell: (d) => partners(d).join(', ') || '–' },
          {
            key: 'number',
            header: 'Back no.',
            mono: true,
            cell: (d) => {
              const n = chosen(d).find((e) => e.backNumber !== null)?.backNumber
              return n == null ? '–' : String(n).padStart(3, '0')
            },
          },
          {
            key: 'events',
            header: 'Events',
            mono: true,
            cell: (d) => {
              const list = [...new Set(inCompetition(d).map((e) => code.get(e.eventId)).filter(Boolean))]
              return list.length === 0 ? '–' : list.join(' ')
            },
          },
        ]}
      />
    </>
  )
}
