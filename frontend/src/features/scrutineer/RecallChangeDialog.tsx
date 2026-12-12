import type { RecallRow } from '@bis/shared'
import { useState } from 'react'
import { Button, Dialog, Textarea, toast } from '../../components/ui/index.ts'
import { useSetRecallOverride } from '../../hooks/index.ts'
import { competitorName } from '../../lib/format.ts'

// The chairperson takes a couple out of the recall, or puts one in, and says why
export function RecallChangeDialog({ roundId, row, onClose }: { roundId: string; row: RecallRow | null; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const change = useSetRecallOverride()
  const adding = row?.outcome !== 'recalled'
  const who = row ? `${row.backNumber ?? '–'} ${competitorName(row.names)}` : ''

  return (
    <Dialog
      open={row !== null}
      onClose={onClose}
      title={adding ? 'Add to the recall?' : 'Take out of the recall?'}
      description={adding ? `${who} goes through to the next round, although the marks did not put them there.` : `${who} does not go through, although the marks put them there.`}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={change.isPending || reason.trim().length < 3}
            onClick={() =>
              row &&
              change.mutate(
                { roundId, competitorId: row.competitorId, action: adding ? 'add' : 'remove', reason },
                {
                  onSuccess: () => {
                    toast.success(adding ? 'Added to the recall' : 'Taken out of the recall')
                    setReason('')
                    onClose()
                  },
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          >
            {change.isPending ? 'Saving…' : adding ? 'Add to recall' : 'Take out'}
          </Button>
        </>
      }
    >
      <Textarea label="Reason" required rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} hint="For example: two votes only, or next highest on votes. It is kept in the audit log." />
    </Dialog>
  )
}
