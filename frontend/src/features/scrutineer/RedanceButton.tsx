import { RoundStatus, type RoundRow } from '@bis/shared'
import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '../../components/ui/index.ts'
import { eventCode } from '../../lib/format.ts'
import { RedanceDialog } from './RedanceDialog.tsx'

// A redance can be called for an event whose round is being marked or reviewed
const canRedance = (row: RoundRow) => row.status === RoundStatus.Marking || row.status === RoundStatus.Review

// The redance control: opens the couples of this event to choose from, as an icon or as a labelled button
export function RedanceButton({ row, className, labelled = false }: { row: RoundRow; className?: string; labelled?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!canRedance(row)) return null
  return (
    <>
      {labelled ? (
        <Button variant="secondary" className={className} aria-label={`Redance ${eventCode({ number: row.eventNumber })}`} onClick={() => setOpen(true)}>
          <RotateCcw aria-hidden size={16} strokeWidth={2} />
          Redance
        </Button>
      ) : (
        <IconButton icon={RotateCcw} label={`Redance ${eventCode({ number: row.eventNumber })}`} className={className} onClick={() => setOpen(true)} />
      )}
      {open && <RedanceDialog round={row} onClose={() => setOpen(false)} />}
    </>
  )
}
