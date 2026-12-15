import { ProgramStatus, SubmissionStatus, type RoundRow } from '@bis/shared'
import { StatusDot } from '../../components/StatusDot.tsx'
import { ErrorState } from '../../components/ui/index.ts'
import { useCatalog, useCompetitionRounds, useLiveSubmissions } from '../../hooks/index.ts'
import { cn } from '../../lib/cn.ts'
import { ROUND_TYPE_LABEL, eventDanceNames } from '../../lib/format.ts'

// One round on the floor: how many adjudicators have sent their marks, never the marks themselves
const LOOK = {
  solo: { label: 'text-[4.2vmin]', dances: 'text-[9vmin]', grade: 'text-[5vmin]', count: 'text-[16vmin]', of: 'text-[6vmin]', note: 'text-[5vmin]', bar: 'h-[1.8vmin]' },
  mid: { label: 'text-[3.4vmin]', dances: 'text-[6vmin]', grade: 'text-[3.8vmin]', count: 'text-[10vmin]', of: 'text-[4.2vmin]', note: 'text-[3.8vmin]', bar: 'h-[1.2vmin]' },
  small: { label: 'text-[2.8vmin]', dances: 'text-[4.2vmin]', grade: 'text-[3.2vmin]', count: 'text-[6.5vmin]', of: 'text-[3.4vmin]', note: 'text-[3.2vmin]', bar: 'h-[1vmin]' },
} as const
type Size = keyof typeof LOOK

function Card({ row, size }: { row: RoundRow; size: Size }) {
  const look = LOOK[size]
  const { eventGrade } = useCatalog()
  const submissions = useLiveSubmissions(row.roundId)
  const total = submissions.length
  const sent = submissions.filter((s) => s.status === SubmissionStatus.Submitted).length
  const done = total > 0 && sent === total

  return (
    <section aria-label={`E${row.eventNumber}`} className="flex min-w-0 flex-col justify-between gap-[3.6vmin] border-t border-white/20 pt-[3vmin]">
      <div className="flex flex-col gap-[2vmin]">
        <p className={cn('flex items-baseline gap-[1.4vmin] font-mono font-medium uppercase tracking-[0.12em] text-brown-100', look.label)}>
          <span className="tabular-nums text-gold-400">E{row.eventNumber}</span>
          {ROUND_TYPE_LABEL[row.type]}
        </p>
        <h2 className={cn('text-balance font-semibold leading-[1.05] tracking-[-0.03em] text-white', look.dances)}>{eventGrade({ ageGroup: row.ageGroup, class: row.class, discipline: row.discipline })}</h2>
        <p className={cn('font-medium text-brown-100', look.grade)}>{eventDanceNames(row)}</p>
      </div>

      <div className="flex flex-col gap-[2.6vmin]">
        <p className="flex items-baseline gap-[1.4vmin] text-white" role="status">
          <span className={cn('font-mono font-semibold tabular-nums', look.count, done && 'text-gold-400')}>{sent}</span>
          <span className={cn('font-medium text-brown-100', look.of)}>of {total} adjudicators</span>
        </p>
        <div aria-hidden className="flex gap-[0.8vmin]">
          {submissions.map((s) => (
            <span key={s.adjudicatorId} className={cn('flex-1 rounded-full', look.bar, 'transition-colors duration-500', s.status === SubmissionStatus.Submitted ? 'bg-gold-400' : 'bg-white/15')} />
          ))}
        </div>
        <p className={cn('font-medium', look.note, done ? 'text-gold-400' : 'text-brown-100')}>{done ? 'All marks in. Results coming.' : 'Adjudicators are marking'}</p>
      </div>
    </section>
  )
}

// The rounds on the floor side by side, for the wall while the announcer waits for the results
export function CompereLive({ competitionId }: { competitionId: string }) {
  const rounds = useCompetitionRounds(competitionId)
  const onFloor = (rounds.data ?? []).filter((r) => r.onFloor)

  if (rounds.isError && !rounds.data) return <ErrorState tone="dark" onRetry={() => void rounds.refetch()} />
  if (onFloor.length === 0) {
    return (
      <div className="flex flex-1 items-center">
        <h1 className="max-w-[18ch] text-balance text-[8vmin] font-semibold leading-[1.05] tracking-[-0.02em] text-white">{rounds.data ? 'No round is on the floor' : ''}</h1>
      </div>
    )
  }

  const grid = (
    <div className={cn('grid flex-1 content-center gap-x-[4vmin]', onFloor.length >= 5 ? 'gap-y-[5vmin]' : 'gap-y-[9vmin]', onFloor.length <= 2 ? 'grid-cols-1' : 'grid-cols-2')}>
      {onFloor.map((row) => (
        <Card key={row.roundId} row={row} size={onFloor.length === 1 ? 'solo' : onFloor.length === 2 ? 'mid' : 'small'} />
      ))}
    </div>
  )
  return (
    <section aria-label="On the floor" className="flex flex-1 flex-col gap-[2vmin]">
      <h2 className="flex items-center gap-[1.2vmin] font-mono text-[3.2vmin] font-semibold uppercase tracking-[0.12em] text-brown-100">
        <StatusDot status={ProgramStatus.Current} className="size-[2vmin]" />
        On the floor
      </h2>
      {grid}
    </section>
  )
}
