import type { ReactNode } from 'react'
import { ProgramKind, ProgramStatus, type Announcement, type Program } from '@bis/shared'
import { StatusDot } from '../../components/StatusDot.tsx'
import { useCatalog } from '../../hooks/index.ts'
import { cn } from '../../lib/cn.ts'
import { ROUND_TYPE_LABEL, eventDanceNames, formatClock, programDetail } from '../../lib/format.ts'
import { Name } from './CompereProgramLine.tsx'
import { FitNumbers } from './FitNumbers.tsx'
import { roundKey, showRounds, type ShowRound } from './rounds.ts'

const STATE_LABEL: Record<ProgramStatus, string> = {
  [ProgramStatus.Current]: 'On the floor',
  [ProgramStatus.Next]: 'Next to the floor',
  [ProgramStatus.Upcoming]: 'Not started',
  [ProgramStatus.Completed]: 'Done',
}

const CHIP = 'rounded-md px-[max(2.4vmin,0.625rem)] py-[max(1vmin,0.25rem)] text-[max(3.6vmin,0.875rem)] font-semibold tabular-nums transition-colors'

// Every heat of the round on screen, and its recalled slide, so the announcer sees them all and can jump to one
export function HeatStrip({ item, items, onGo, compact = false }: { item: Announcement; items: Announcement[]; onGo: (id: string) => void; compact?: boolean }) {
  const chip = cn(CHIP, compact && 'py-[max(0.4vmin,0.2rem)] text-[max(2.2vmin,0.8rem)]')
  const round = showRounds(items).find((r) => r.key === roundKey(item))
  const heats = round?.heats ?? []
  const recall = round?.recall
  if (heats.length < 2 && !recall) return null
  return (
    <nav aria-label="Heats" className="flex flex-wrap items-center gap-[max(1.2vmin,0.5rem)]">
      {heats.map((h) => {
        const here = item.kind === 'call' && h.heat === item.heat
        return (
          <button key={h.id} type="button" aria-current={here ? 'true' : undefined} onClick={() => onGo(h.id)} className={cn(chip, here ? 'bg-gold-400 text-brown-950' : 'bg-white/[0.07] text-white hover:bg-white/15')}>
            Heat {h.heat}
          </button>
        )
      })}
      {recall && (
        <button type="button" aria-current={item.kind === 'recall' ? 'true' : undefined} onClick={() => onGo(recall.id)} className={cn(chip, item.kind === 'recall' ? 'bg-gold-400 text-brown-950' : 'bg-white/[0.07] text-white hover:bg-white/15')}>
          Recalled
        </button>
      )}
    </nav>
  )
}

const TEXT = 'text-[max(3.4vmin,0.875rem)] font-medium text-brown-100'
const TEXT_SMALL = 'text-[max(2.4vmin,0.8rem)] font-medium text-brown-100'

// One event coming up: what it is, who is in it, and the way to it
function Upcoming({ status, state, title, meta, note, children, compact = true }: { status: ProgramStatus; state: ReactNode; title: ReactNode; meta?: string; note?: string; children?: ReactNode; compact?: boolean }) {
  const text = compact ? TEXT_SMALL : TEXT
  return (
    <div className={cn('flex flex-col md:min-h-0 md:flex-1', compact ? 'gap-[1.6vmin]' : 'gap-[2.6vmin]')}>
      <div className={cn('flex flex-col', compact ? 'gap-[0.6vmin]' : 'gap-[1vmin]')}>
        <p className={cn('flex items-center gap-[1.2vmin]', text)}>
          <StatusDot status={status} className="size-[max(1.2vmin,0.5rem)] ring-2 ring-white/80" />
          {state}
        </p>
        <p className={cn('text-balance font-bold leading-[1.1] tracking-[-0.02em] text-white', compact ? 'text-[max(3.4vmin,1.1rem)]' : 'text-[max(5vmin,1.25rem)]')}>
          {title}
        </p>
        {meta && <p className={text}>{meta}</p>}
        {note && <p className={text}>{note}</p>}
      </div>
      {children}
    </div>
  )
}

function EventTitle({ event }: { event: Announcement }) {
  const { eventGrade } = useCatalog()
  return (
    <>
      <span className="mr-[1.6vmin] font-mono tracking-normal tabular-nums text-gold-400">E{event.eventNumber}</span>
      {eventGrade(event)}
    </>
  )
}

// The status of a line in the program, with its start time
function State({ status, at }: { status: ProgramStatus; at?: string | null }) {
  return (
    <>
      <span>{STATE_LABEL[status]}</span>
      {at && (
        <>
          <span aria-hidden>·</span>
          <span className="font-mono tabular-nums">{formatClock(at)}</span>
        </>
      )}
    </>
  )
}

const WAITING = 'Who is in it is set once the round before is approved.'

function Details({ round, program, compact = true }: { round: ShowRound; program: Program | undefined; compact?: boolean }) {
  const row = program?.rows.find((r) => r.kind === ProgramKind.Round && r.eventNumber === round.eventNumber && r.roundType === round.roundType)
  const sample = round.sample
  const status = row?.status ?? ProgramStatus.Upcoming
  const note = [sample.select !== null && `Select ${sample.select}`, row && row.entryCount > 0 && `${row.entryCount} entries`].filter(Boolean).join(' · ')
  return (
    <Upcoming
      status={status}
      state={<State status={status} at={row?.startTime} />}
      title={<EventTitle event={sample} />}
      meta={`${ROUND_TYPE_LABEL[round.roundType]} · ${eventDanceNames(sample)}`}
      note={note}
      compact={compact}
    >
      {round.heats.length > 0 ? (
        <ul aria-label="Heats of the next event" className="flex flex-col gap-[2vmin] md:min-h-0 md:flex-1">
          {round.heats.map((h) => (
            <li key={h.id} style={{ flexGrow: h.numbers.length }} className="flex flex-col gap-[1vmin] md:basis-0">
              <p className="flex items-center gap-[1.6vmin] font-mono text-[max(3.2vmin,0.75rem)] font-semibold uppercase tracking-[0.14em] text-brown-100">
                {round.heats.length > 1 ? `Heat ${h.heat}` : 'All entries'}
                <span aria-hidden className="h-px flex-1 bg-white/15" />
              </p>
              <FitNumbers label={`Back numbers, heat ${h.heat}`} numbers={h.numbers} compact={compact} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn('border-t border-white/15 pt-[1.6vmin]', TEXT)}>{WAITING}</p>
      )}
    </Upcoming>
  )
}

const AFTER: Partial<Record<Announcement['kind'], string>> = { recall: 'Recalled', finalists: 'Finalists', results: 'Results', result: 'Results' }

// Past the calls the next one is a slide of another event, never a round still to dance
function NextResults({ next }: { next: Announcement }) {
  return (
    <Upcoming status={ProgramStatus.Next} state={AFTER[next.kind]} title={<EventTitle event={next} />} meta={`${ROUND_TYPE_LABEL[next.roundType]} · ${eventDanceNames(next)}`}>
      {next.numbers.length > 0 && <FitNumbers label="Back numbers up next" numbers={next.numbers} className="border-t border-white/15 pt-[1.6vmin]" />}
    </Upcoming>
  )
}

// The column on the right, always under the red band
function Panel({ children, compact = true }: { children: ReactNode; compact?: boolean }) {
  return (
    <aside
      aria-label="Up next event"
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-[1.6vmin] border border-white/15 bg-brown-900 p-[max(3vmin,1rem)] shadow-overlay md:fixed md:bottom-0 md:right-0 md:top-14 md:z-20 md:w-[min(65vmin,34vw)] md:overflow-y-auto md:rounded-none md:border-y-0 md:border-r-0',
        compact ? 'gap-[1.8vmin] md:px-[4.5vmin] md:pb-[3vmin] md:pt-[2.6vmin]' : 'gap-[2.6vmin] md:px-[4.5vmin] md:pb-[4.5vmin] md:pt-[4vmin]',
      )}
    >
      <h2
        className={cn(
          '-mx-[max(3vmin,1rem)] -mt-[max(3vmin,1rem)] shrink-0 bg-crimson px-[max(3vmin,1rem)] font-bold uppercase leading-none tracking-[0.04em] text-white',
          compact ? 'py-[max(1.6vmin,0.6rem)] text-[max(3.4vmin,1.1rem)] md:-mx-[4.5vmin] md:-mt-[2.6vmin] md:px-[4.5vmin]' : 'py-[max(2.6vmin,0.875rem)] text-[max(5vmin,1.25rem)] md:-mx-[4.5vmin] md:-mt-[4vmin] md:px-[4.5vmin]',
        )}
      >
        Up next
      </h2>
      {children}
    </aside>
  )
}

function Nothing({ children = 'None after this one' }: { children?: ReactNode }) {
  return <p className="text-balance text-[max(3.6vmin,1.1rem)] font-medium leading-[1.2] text-white/70">{children}</p>
}

// The event after the one on screen
export function NextPanel({ item, items, program, floor = [], compact = true }: { item: Announcement; items: Announcement[]; program: Program | undefined; floor?: string[]; compact?: boolean }) {
  const rounds = showRounds(items).filter((r) => r.heats.length > 0 || r.sample.kind === 'call')
  const at = rounds.findIndex((r) => r.key === roundKey(item))
  // Past the calls: the first later slide of another event or round
  const here = items.findIndex((a) => a.id === item.id)
  // Rounds already on the floor with this one are on the sheet, so they are not up next
  const next = item.kind === 'call' ? rounds.slice(at + 1).find((r) => !floor.includes(r.sample.roundId)) : undefined
  const after = item.kind === 'call' ? undefined : items.slice(here + 1).find((a) => roundKey(a) !== roundKey(item))
  return (
    <Panel compact={compact}>
      {next ? <Details round={next} program={program} compact={compact} /> : after ? <NextResults next={after} /> : <Nothing />}
    </Panel>
  )
}

// On the floor view the next one is the program's next line, which can be a break
export function FloorNext({ items, program }: { items: Announcement[]; program: Program }) {
  const row = program.rows.find((r) => r.status === ProgramStatus.Next)
  const round = row?.kind === ProgramKind.Round ? showRounds(items).find((r) => r.eventNumber === row.eventNumber && r.roundType === row.roundType) : undefined
  const finished = program.rows.every((r) => r.status === ProgramStatus.Completed)
  return (
    <Panel>
      {round ? (
        <Details round={round} program={program} />
      ) : row ? (
        <Upcoming status={row.status} state={<State status={row.status} at={row.startTime} />} title={<Name row={row} />} meta={programDetail(row)}>
          {row.kind === ProgramKind.Round && <p className={cn('border-t border-white/15 pt-[1.6vmin]', TEXT)}>{WAITING}</p>}
        </Upcoming>
      ) : (
        <Nothing>{finished ? 'The program is complete' : 'Nothing queued'}</Nothing>
      )}
    </Panel>
  )
}
