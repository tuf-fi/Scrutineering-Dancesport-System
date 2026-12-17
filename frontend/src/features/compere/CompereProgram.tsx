import { ProgramKind, ProgramStatus, type Program, type ProgramRow } from '@bis/shared'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { StatusDot } from '../../components/StatusDot.tsx'
import { Name } from './CompereProgramLine.tsx'
import { RoundDetail } from './CompereRoundDetail.tsx'
import type { Paging } from './Pager.tsx'
import type { ShowRound } from './rounds.ts'
import { cn } from '../../lib/cn.ts'
import { ROUND_TYPE_LABEL, eventDanceNames, formatClock, programAction } from '../../lib/format.ts'

// The wall is never blank: while the program loads these blocks hold its place
function Loading() {
  return (
    <div aria-busy="true" className="flex flex-1 flex-col gap-[5vmin]">
      {[10, 6].map((size) => (
        <div key={size} className="flex flex-col gap-[1.4vmin]">
          <div className="h-[2.8vmin] w-[16vmin] animate-pulse rounded-[0.6vmin] bg-white/10" />
          <div className="animate-pulse rounded-[1vmin] bg-white/10" style={{ height: `${size}vmin`, width: size === 10 ? '70%' : '50%' }} />
        </div>
      ))}
    </div>
  )
}

function Line({ row, round, open, onToggle }: { row: ProgramRow; round?: ShowRound; open?: boolean; onToggle?: () => void }) {
  const meta = [row.roundType ? ROUND_TYPE_LABEL[row.roundType] : '', row.kind === ProgramKind.Round ? eventDanceNames(row) : '', programAction(row)].filter(Boolean).join(' · ')
  const tone = cn(
    'grid w-full items-center gap-x-[max(3vmin,0.75rem)] rounded-[1vmin] px-[max(2vmin,0.75rem)] py-[max(1vmin,0.6rem)] text-left',
    round ? 'grid-cols-[max(1.8vmin,0.5rem)_max(17vmin,4.75rem)_minmax(0,1fr)_auto]' : 'grid-cols-[max(1.8vmin,0.5rem)_max(17vmin,4.75rem)_minmax(0,1fr)]',
    row.status === ProgramStatus.Completed ? 'text-white/45' : 'text-white',
    row.status === ProgramStatus.Current && 'bg-white/[0.06]',
  )
  const inner = (
    <>
      <StatusDot status={row.status} className="size-[max(1.8vmin,0.5rem)]" />
      <span className="whitespace-nowrap font-mono text-[max(3.6vmin,0.8125rem)] font-medium tabular-nums text-brown-100">{row.together ? '' : formatClock(row.startTime)}</span>
      <span className="flex min-w-0 flex-col gap-[0.3vmin]">
        <span className="truncate text-[max(4.6vmin,0.9375rem)] font-semibold leading-tight">
          <Name row={row} />
        </span>
        {meta && <span className="truncate text-[max(3vmin,0.75rem)] font-medium text-brown-100">{meta}</span>}
      </span>
      {round && <ChevronDown aria-hidden className={cn('size-[max(3.4vmin,1rem)] text-brown-100 transition-transform', open && 'rotate-180')} />}
    </>
  )
  return round ? (
    <button type="button" aria-expanded={open} onClick={onToggle} className={cn(tone, 'transition-colors hover:bg-white/10')}>
      {inner}
    </button>
  ) : (
    <div className={tone}>{inner}</div>
  )
}

// The whole program, opening on the page of the round on the floor; a round opens to show its heats and couples
function FullProgram({ rows, rounds, paging, onGo }: { rows: ProgramRow[]; rounds: ShowRound[]; paging: Paging; onGo: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section aria-label="Program" className="flex flex-col gap-[2vmin]">
      <ol className="flex flex-col gap-[1.8vmin]">
        {rows.slice(paging.from, paging.to).map((r) => {
          const round = r.kind === ProgramKind.Round ? rounds.find((x) => x.eventNumber === r.eventNumber && x.roundType === r.roundType) : undefined
          const isOpen = open === r.slotId
          return (
            <li key={r.slotId} className={cn(r.together && '-mt-[1.2vmin]')}>
              <Line row={r} round={round} open={isOpen} onToggle={() => setOpen(isOpen ? null : r.slotId)} />
              {round && isOpen && <RoundDetail round={round} onGo={onGo} />}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

// The running order. On the floor view this only holds the loading, error and empty states.
export function CompereProgram({ program, error, full = false, rounds = [], paging, onGo = () => {} }: { program: Program | undefined; error: boolean; full?: boolean; rounds?: ShowRound[]; paging?: Paging; onGo?: (id: string) => void }) {
  const rows = program?.rows ?? []
  if (error && !program) {
    return (
      <div className="flex flex-1 items-center">
        <h1 className="max-w-[20ch] text-balance text-[8vmin] font-semibold leading-[1.05] tracking-[-0.03em] text-white">
          The program could not load. Trying again.
        </h1>
      </div>
    )
  }
  if (!program) return <Loading />
  if (rows.length === 0) {
    return (
      <div className="flex flex-1 items-center">
        <h1 className="max-w-[18ch] text-balance text-[10vmin] font-semibold leading-[1.02] tracking-[-0.035em] text-white">No program yet</h1>
      </div>
    )
  }

  if (full && paging) return <FullProgram rows={rows} rounds={rounds} paging={paging} onGo={onGo} />

  return <h1 className="sr-only">Program</h1>
}
