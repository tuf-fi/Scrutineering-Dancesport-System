import { Role, RoundStatus } from '@bis/shared'
import { useState } from 'react'
import { Button, Dialog, Select } from '../../components/ui/index.ts'
import { useCompetitionRounds } from '../../hooks/index.ts'
import { ROUND_TYPE_LABEL, eventCode, eventDances } from '../../lib/format.ts'
import { useAuth } from '../../stores/auth.ts'
import { RedanceDialog } from './RedanceDialog.tsx'

// Adds a redance from the program: choose the event being marked, then the couples and where it goes
export function AddRedanceButton({ competitionId }: { competitionId: string }) {
  const role = useAuth((s) => s.user?.role)
  const rounds = useCompetitionRounds(competitionId)
  const [choosing, setChoosing] = useState(false)
  const [roundId, setRoundId] = useState('')
  const [redancing, setRedancing] = useState('')

  if (role !== Role.Admin && role !== Role.Scrutineer && role !== Role.Chairperson) return null
  const choices = (rounds.data ?? []).filter((r) => r.status === RoundStatus.Marking || r.status === RoundStatus.Review).sort((a, b) => a.eventNumber - b.eventNumber)
  const chosen = choices.find((r) => r.roundId === (roundId || choices[0]?.roundId))
  const target = choices.find((r) => r.roundId === redancing)

  function open() {
    if (choices.length === 1) setRedancing(choices[0]!.roundId)
    else setChoosing(true)
  }

  return (
    <>
      <Button
        variant="secondary"
        disabled={!competitionId || choices.length === 0}
        title={choices.length === 0 ? 'A redance can be added while an event is being marked' : undefined}
        onClick={open}
      >
        Add redance
      </Button>
      <Dialog
        open={choosing}
        onClose={() => setChoosing(false)}
        className="max-w-md"
        title="Add a redance"
        description="Choose the event that dances again. You then choose the couples and where it goes in the program."
        actions={
          <>
            <Button variant="secondary" onClick={() => setChoosing(false)}>
              Cancel
            </Button>
            <Button
              disabled={!chosen}
              onClick={() => {
                setChoosing(false)
                setRedancing(chosen!.roundId)
              }}
            >
              Next
            </Button>
          </>
        }
      >
        <Select label="Event" value={chosen?.roundId ?? ''} onChange={(e) => setRoundId(e.target.value)}>
          {choices.map((r) => (
            <option key={r.roundId} value={r.roundId}>
              {eventCode({ number: r.eventNumber })} {eventDances(r)} · {ROUND_TYPE_LABEL[r.type]}
            </option>
          ))}
        </Select>
      </Dialog>
      {target && <RedanceDialog key={target.roundId} round={target} onClose={() => setRedancing('')} />}
    </>
  )
}
