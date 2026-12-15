import { ProgramKind, type ProgramRow } from '@bis/shared'
import { useCatalog } from '../../hooks/index.ts'

// What a line is, in the wall's two sizes: a round names its event, a break or the awarding names itself
export function Name({ row }: { row: ProgramRow }) {
  const { eventGrade } = useCatalog()
  if (row.kind !== ProgramKind.Round || row.eventNumber === null) return <>{row.label}</>
  return (
    <>
      <span className="mr-[1.2vmin] font-mono font-medium tabular-nums text-gold-400">E{row.eventNumber}</span>
      {row.ageGroup && row.class && row.discipline && eventGrade({ ageGroup: row.ageGroup, class: row.class, discipline: row.discipline })}
    </>
  )
}
