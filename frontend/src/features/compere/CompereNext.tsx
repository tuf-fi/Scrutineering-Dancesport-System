import type { ReactNode } from 'react'
import { ProgramKind, ProgramStatus, type Announcement, type Program } from '@bis/shared'
import { StatusDot } from '../../components/StatusDot.tsx'
import { useCatalog } from '../../hooks/index.ts'
import { cn } from '../../lib/cn.ts'
import { ROUND_TYPE_LABEL, eventDanceNames, formatClock } from '../../lib/format.ts'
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
export function HeatStrip({ item, items, onGo }: { item: Announcement; items: Announcement[]; onGo: (id: string) => void }) {
  const round = showRounds(items).find((r) => r.key === roundKey(item))
  const heats = round?.heats ?? []
  const recall = round?.recall
  if (heats.length < 2 && !recall) return null
  return (
    <nav aria-label="Heats" className="flex flex-wrap items-center gap-[max(1.2vmin,0.5rem)]">
      {heats.map((h) => {
        const here = item.kind === 'call' && h.heat === item.heat
        return (
          <button key={h.id} type="button" aria-current={here ? 'true' : undefined} onClick={() => onGo(h.id)} className={cn(CHIP, here ? 'bg-gold-400 text-brown-950' : 'bg-white/[0.07] text-white hover:bg-white/15')}>
            Heat {h.heat}
          </button>
        )
      })}
      {recall && (
        <button type="button" aria-current={item.kind === 'recall' ? 'true' : undefined} onClick={() => onGo(recall.id)} className={cn(CHIP, item.kind === 'recall' ? 'bg-gold-400 text-brown-950' : 'bg-white/[0.07] text-white hover:bg-white/15')}>
          Recalled
        </button>
      )}
    </nav>
  )
}

const TEXT = 'text-[max(3.4vmin,0.875rem)] font-medium text-brown-100'

// One event coming up: what it is, who is in it, and the way to it
function Upcoming({ status, state, event, meta, note, children }: { status: ProgramStatus; state: ReactNode; event: Announcement; meta: string; note?: string; children: ReactNode }) {
  const { eventGrade } = useCatalog()
  return (
    <div className="flex flex-col gap-[2.6vmin] md:min-h-0 md:flex-1">
      <div className="flex flex-col gap-[1vmin]">
        <p className={cn('flex items-center gap-[1.2vmin]', TEXT)}>
          <StatusDot status={status} className="size-[max(1.2vmin,0.5rem)] ring-2 ring-white/80" />
          {state}
        </p>
        <p className="text-balance text-[max(5vmin,1.25rem)] font-bold leading-[1.1] tracking-[-0.02em] text-white">
          <span className="mr-[1.6vmin] font-mono tracking-normal tabular-nums text-gold-400">E{event.eventNumber}</span>
          {eventGrade(event)}
        </p>
        <p className={TEXT}>{meta}</p>
        {note && <p className={TEXT}>{note}</p>}
      </div>
      {children}
    </div>
  )
}

function Details({ round, program }: { round: ShowRound; program: Program | undefined }) {
  const row = program?.rows.find((r) => r.kind === ProgramKind.Round && r.eventNumber === round.eventNumber && r.roundType === round.roundType)
  const sample = round.sample
  const status = row?.status ?? ProgramStatus.Upcoming
  const note = [sample.select !== null && `Select ${sample.select}`, row && row.entryCount > 0 && `${row.entryCount} entries`].filter(Boolean).join(' · ')
  return (
    <Upcoming
      status={status}
      state={
        <>
          <span>{STATE_LABEL[status]}</span>
          {row?.startTime && (
            <>
              <span aria-hidden>·</span>
              <span className="font-mono tabular-nums">{formatClock(row.startTime)}</span>
            </>
          )}
        </>
      }
      event={sample}
      meta={`${ROUND_TYPE_LABEL[round.roundType]} · ${eventDanceNames(sample)}`}
      note={note}
    >
      {round.heats.length > 0 ? (
        <ul aria-label="Heats of the next event" className="flex flex-col gap-[2vmin] md:min-h-0 md:flex-1">
          {round.heats.map((h) => (
            <li key={h.id} style={{ flexGrow: h.numbers.length }} className="flex flex-col gap-[1vmin] md:basis-0">
              <p className="flex items-center gap-[1.6vmin] font-mono text-[max(3.2vmin,0.75rem)] font-semibold uppercase tracking-[0.14em] text-brown-100">
                {round.heats.length > 1 ? `Heat ${h.heat}` : 'All entries'}
                <span aria-hidden className="h-px flex-1 bg-white/15" />
              </p>
              <FitNumbers label={`Back numbers, heat ${h.heat}`} numbers={h.numbers} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn('border-t border-white/15 pt-[1.6vmin]', TEXT)}>Who is in it is set once the round before is approved.</p>
      )}
    </Upcoming>
  )
}

const AFTER: Partial<Record<Announcement['kind'], string>> = { recall: 'Recalled', finalists: 'Finalists', results: 'Results', result: 'Results' }

// Past the calls the next one is a slide of another event, never a round still to dance
function NextResults({ next }: { next: Announcement }) {
  return (
    <Upcoming status={ProgramStatus.Next} state={AFTER[next.kind]} event={next} meta={`${ROUND_TYPE_LABEL[next.roundType]} · ${eventDanceNames(next)}`}>
      {next.numbers.length > 0 && <FitNumbers label="Back numbers up next" numbers={next.numbers} className="border-t border-white/15 pt-[1.6vmin]" />}
    </Upcoming>
  )
}

// The event after this one, on the right so it is there on a tablet too. Always under the red band.
export function NextPanel({ item, items, program }: { item: Announcement; items: Announcement[]; program: Program | undefined }) {
  const rounds = showRounds(items).filter((r) => r.heats.length > 0 || r.sample.kind === 'call')
  const at = rounds.findIndex((r) => r.key === roundKey(item))
  // Past the calls: the first later slide of another event or round
  const here = items.findIndex((a) => a.id === item.id)
  const next = item.kind === 'call' ? rounds[at + 1] : undefined
  const after = item.kind === 'call' ? undefined : items.slice(here + 1).find((a) => roundKey(a) !== roundKey(item))
  return (
    <aside
      aria-label="Up next event"
      className="flex min-w-0 flex-col gap-[2.6vmin] overflow-hidden rounded-[1.6vmin] border border-white/15 bg-brown-900 p-[max(3vmin,1rem)] shadow-overlay md:fixed md:bottom-0 md:right-0 md:top-14 md:z-20 md:w-[65vmin] md:overflow-y-auto md:rounded-none md:border-y-0 md:border-r-0 md:px-[4.5vmin] md:pb-[4.5vmin] md:pt-[4vmin]"
    >
      <h2 className="-mx-[max(3vmin,1rem)] -mt-[max(3vmin,1rem)] shrink-0 bg-crimson px-[max(3vmin,1rem)] py-[max(2.6vmin,0.875rem)] text-[max(5vmin,1.25rem)] font-bold uppercase leading-none tracking-[0.04em] text-white md:-mx-[4.5vmin] md:-mt-[4vmin] md:px-[4.5vmin]">
        Up next
      </h2>
      {next ? (
        <Details round={next} program={program} />
      ) : after ? (
        <NextResults next={after} />
      ) : (
        <p className="text-balance text-[max(5vmin,1.25rem)] font-medium leading-[1.2] text-white/70">None after this one</p>
      )}
    </aside>
  )
}
