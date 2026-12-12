import type { Competition, Event } from '@bis/shared'
import { useLayoutEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { ErrorState, Skeleton } from '../../components/ui/index.ts'
import { useCatalog, useCompetition, useEventList } from '../../hooks/index.ts'
import type { EventListRow } from '../../hooks/index.ts'
import { DISCIPLINE_LABEL, eventCode, eventDances, sheetDate } from '../../lib/format.ts'
import { filterEventList } from '../../lib/eventList.ts'

interface Chunk {
  event: Event
  rows: EventListRow[]
  continued: boolean
}

// What fits on an A4 page is worked out from the real height of every heading and row, so a name or team that wraps
// to two lines can never push a row off the page. The margin keeps a little room for borders and rounding.
const MM = 96 / 25.4
const PAGE_H = 268 * MM
// The padding above and below an event, and the gap between events
const PAD = 24
const GAP = 20
// The box around an event and a little room for rounding
const BLOCK = 6

interface Metrics {
  first: number
  cont: number
  footer: number
  heading: Record<string, number>
  thead: number
  row: Record<string, number>
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
// A couple is counted as one couple; a solo as one dancer
const countOf = (isSolo: boolean, n: number) => (isSolo ? plural(n, 'solo dancer') : plural(n, 'couple'))

// Splits the events into A4 pages, an event carrying over to the next page when it does not fit
function paginate(events: Event[], rows: EventListRow[], m: Metrics): Chunk[][] {
  const room = (first: boolean) => PAGE_H - (first ? m.first : m.cont) - m.footer - PAD
  const pages: Chunk[][] = [[]]
  let left = room(true)
  for (const event of events) {
    let rest = rows.filter((r) => r.event.id === event.id)
    let continued = false
    while (rest.length > 0) {
      const head = (m.heading[event.id] ?? 0) + m.thead
      const gap = pages.at(-1)!.length > 0 ? GAP : 0
      const height = (list: EventListRow[]) => list.reduce((sum, r) => sum + (m.row[r.key] ?? 0), 0)
      if (gap > 0 && left < gap + head + height(rest.slice(0, 2))) {
        pages.push([])
        left = room(false)
        continue
      }
      let take = 0
      let used = 0
      while (take < rest.length && (take === 0 || used + (m.row[rest[take]!.key] ?? 0) <= left - gap - head)) {
        used += m.row[rest[take]!.key] ?? 0
        take++
      }
      pages.at(-1)!.push({ event, rows: rest.slice(0, take), continued })
      rest = rest.slice(take)
      left -= gap + head + used
      continued = true
      if (rest.length > 0) {
        pages.push([])
        left = room(false)
      }
    }
  }
  return pages
}

const totals = (rows: EventListRow[]) => {
  const solos = rows.filter((r) => r.event.isSolo).length
  const couples = rows.length - solos
  return [couples > 0 && plural(couples, 'couple'), solos > 0 && plural(solos, 'solo dancer')].filter(Boolean).join(' and ') || '0 entries'
}

// Every event with the back numbers and athletes entered, on A4 pages shown one by one
export function EventListPrintPage() {
  const { competitionId = '' } = useParams()
  const [params] = useSearchParams()
  const competition = useCompetition(competitionId)
  const list = useEventList(competitionId)

  if (competition.isError || list.isError) return <ErrorState onRetry={() => void Promise.all([competition.refetch(), list.retry()])} />
  if (!competition.data || list.isLoading) return <Skeleton className="h-96 w-full" />

  const rows = filterEventList(list.rows, params.get('event') ?? 'all', params.get('q') ?? '')
  const events = list.events.filter((e) => rows.some((r) => r.event.id === e.id))

  return (
    <div className="flex flex-col">
      <p data-pdf-skip className="print:hidden mb-4 px-6 text-neutral-600 sm:px-0">
        Use Print or Download PDF above.
      </p>
      <EventListSheets competition={competition.data} events={events} rows={rows} />
    </div>
  )
}

// One event as a box of its own: a shaded heading, then the column titles and the entries
function EventBlock({ event, rows, count, continued, grade }: { event: Event; rows: EventListRow[]; count: number; continued: boolean; grade: string }) {
  return (
    <section className="break-inside-avoid border border-neutral-900">
      <div data-heading={event.id} className="print-exact flex items-start justify-between gap-4 border-b border-neutral-900 bg-neutral-100 px-3 py-2">
        <div className="flex flex-col">
          <h2 className="font-bold">
            <span className="font-mono tabular-nums">{eventCode(event)}</span> · {grade} · {event.class} · {DISCIPLINE_LABEL[event.discipline]}
            {continued && <span className="font-normal text-neutral-600"> (continued)</span>}
          </h2>
          <p className="text-[9pt] text-neutral-600">{eventDances(event)}</p>
        </div>
        {!continued && <span className="shrink-0 pt-0.5 text-[9pt] font-semibold">{countOf(event.isSolo, count)}</span>}
      </div>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr className="border-b border-neutral-400 text-[8pt] uppercase tracking-wide text-neutral-600">
            <th className="w-16 px-3 py-1.5 text-left font-semibold">No.</th>
            <th className="w-[45%] px-3 py-1.5 text-left font-semibold">{event.isSolo ? 'Solo' : 'Couple'}</th>
            <th className="px-3 py-1.5 text-left font-semibold">Team</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-row={r.key} className="border-b border-neutral-200 last:border-b-0">
              <td className="px-3 py-1.5 align-top font-mono tabular-nums">{r.backNumber ?? ''}</td>
              <td className="px-3 py-1.5 align-top">{r.names}</td>
              <td className="px-3 py-1.5 align-top">{r.teamName}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

// Draws the list once, invisibly and at the width of a printed page, and reads the height of every piece
function useMetrics(events: Event[], rows: EventListRow[]) {
  const box = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState<Metrics | null>(null)

  useLayoutEffect(() => {
    const read = () => {
      const el = box.current
      if (!el) return
      const h = (node: Element | null) => node?.getBoundingClientRect().height ?? 0
      const next: Metrics = {
        first: h(el.querySelector('[data-m="first"]')),
        cont: h(el.querySelector('[data-m="cont"]')),
        footer: h(el.querySelector('[data-m="footer"]')),
        thead: h(el.querySelector('thead')),
        heading: Object.fromEntries([...el.querySelectorAll('[data-heading]')].map((n) => [n.getAttribute('data-heading')!, h(n) + BLOCK])),
        row: Object.fromEntries([...el.querySelectorAll('[data-row]')].map((n) => [n.getAttribute('data-row')!, h(n)])),
      }
      setMetrics((old) => (old && JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    read()
    // The font arrives a moment later and changes every height
    void document.fonts?.ready.then(read)
  }, [events, rows])

  return { box, metrics }
}

// The A4 pages themselves, also drawn off screen when the list is saved as a PDF from the admin page
export function EventListSheets({ competition, events, rows }: { competition: Competition; events: Event[]; rows: EventListRow[] }) {
  const { ageGroupLabel } = useCatalog()
  const { box, metrics } = useMetrics(events, rows)
  // Until the heights are read (or if they cannot be), show everything on one sheet rather than nothing
  const whole: Chunk[][] = [events.map((event) => ({ event, rows: rows.filter((r) => r.event.id === event.id), continued: false }))]
  const pages = metrics && metrics.footer > 0 ? paginate(events, rows, metrics) : whole

  return (
    <>
      {/* The same list, drawn invisibly at the printed width to measure it */}
      <div ref={box} aria-hidden data-pdf-skip className="pointer-events-none invisible absolute left-0 top-0 -z-10 w-[186mm] overflow-hidden print:hidden" style={{ height: 0 }}>
        <div className="border-2 border-transparent text-[10pt] leading-snug">
          <div data-m="first">
            <h1 className="border-b-2 px-3 py-1.5 text-[15pt] font-bold">Event list: {competition.name}</h1>
            <dl className="grid grid-cols-2 gap-x-6 border-b-2 px-3 py-2.5">
              {['Date', 'Location'].map((label) => (
                <div key={label} className="flex flex-col">
                  <dt className="text-[8pt]">{label}</dt>
                  <dd className="font-medium">.</dd>
                </div>
              ))}
            </dl>
          </div>
          <p data-m="cont" className="border-b px-3 py-1.5 text-[8pt]">Event list: {competition.name}</p>
          <footer data-m="footer" className="flex justify-between px-3 pb-3 pt-1 font-semibold">
            <span>Totals</span>
            <span className="font-normal">Page 1 of 1</span>
          </footer>
          <div className="flex flex-col px-3">
            {events.map((event) => (
              <EventBlock key={event.id} event={event} rows={rows.filter((r) => r.event.id === event.id)} count={rows.filter((r) => r.event.id === event.id).length} continued={false} grade={ageGroupLabel(event.ageGroup)} />
            ))}
          </div>
        </div>
      </div>
      {pages.map((chunks, i) => (
        <div key={i} data-pdf-page className={`bg-white p-6 shadow-md sm:p-[12mm] print:p-0 print:shadow-none ${i < pages.length - 1 ? 'print-page-break mb-8 print:mb-0' : ''}`}>
          <article aria-label={`Page ${i + 1} of ${pages.length}`} className="flex flex-col border-[0.5px] border-neutral-500 text-[10pt] leading-snug text-neutral-900 sm:min-h-[273mm] print:min-h-0">
            {i === 0 ? (
              <>
                <h1 className="print-exact border-b-[0.5px] border-neutral-500 bg-neutral-200 px-3 py-1.5 text-[15pt] font-bold">Event list: {competition.name}</h1>
                <dl className="grid grid-cols-2 gap-x-6 border-b-[0.5px] border-neutral-500 px-3 py-2.5">
                  {[
                    ['Date', sheetDate(competition.date)],
                    ['Location', competition.venue],
                  ].map(([label, value]) => (
                    <div key={label} className="flex flex-col">
                      <dt className="text-[8pt] text-neutral-600">{label}</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="border-b border-neutral-300 px-3 py-1.5 text-[8pt] text-neutral-600">Event list: {competition.name}</p>
            )}

            <div className="flex flex-col gap-5 px-3 py-3">
              {rows.length === 0 && <p>No entries yet.</p>}
              {chunks.map(({ event, rows: chunk, continued }) => (
                <EventBlock key={`${event.id}-${continued}`} event={event} rows={chunk} count={rows.filter((r) => r.event.id === event.id).length} continued={continued} grade={ageGroupLabel(event.ageGroup)} />
              ))}
            </div>

            <footer className="mt-auto flex justify-between px-3 pb-3 pt-1 font-semibold">
              <span>
                {i === pages.length - 1 && `${totals(rows)} in ${plural(events.length, 'event')}.`}
              </span>
              <span className="font-normal text-neutral-600">
                Page {i + 1} of {pages.length}
              </span>
            </footer>
          </article>
        </div>
      ))}
    </>
  )
}
