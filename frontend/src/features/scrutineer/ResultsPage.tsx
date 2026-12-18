import { RoundStatus } from '@bis/shared'
import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { SkatingTables } from '../../components/SkatingTables.tsx'
import { RoundStatusBadge } from '../../components/RoundStatusBadge.tsx'
import { Button, ButtonLink, Dialog, ErrorState, PageHeader, Select, SkeletonList, Toolbar, ToolbarActions, toast } from '../../components/ui/index.ts'
import { useApproveRound, useFinalTie, usePublishRound, usePublishRounds, useRequestRoundApproval, useSkatingTable } from '../../hooks/index.ts'
import { ExcusePanel } from './ExcusePanel.tsx'
import { FinalTieSection } from './FinalTieSection.tsx'
import { ResultsRelease } from './ResultsRelease.tsx'
import { NoRounds } from './NoRounds.tsx'
import { RoundSelect } from './RoundSelect.tsx'
import { useRoundChoice } from './useRoundChoice.ts'

export function ResultsPage() {
  const { competitionId, competitions, setCompetitionId, rounds, list, roundId, row, setRoundId, readOnly, isAdmin, isChairperson, noRounds } = useRoundChoice(true, true)
  const skating = useSkatingTable(roundId)
  const undecided = row?.status === RoundStatus.Marking || row?.status === RoundStatus.Review
  const finalTie = useFinalTie(roundId, Boolean(row) && row?.recallNumber === null && undecided)
  const approve = useApproveRound()
  const send = useRequestRoundApproval()
  const publish = usePublishRound()
  const publishAll = usePublishRounds()
  const [publishingAll, setPublishingAll] = useState(false)
  const [includeEarlier, setIncludeEarlier] = useState(false)
  const [confirming, setConfirming] = useState<'approve' | 'send' | 'publish' | null>(null)

  if (rounds.isError || skating.isError) return <ErrorState onRetry={() => void Promise.all([rounds.refetch(), skating.refetch()])} />
  const all = rounds.data ?? []
  const approved = all.filter((r) => r.status === RoundStatus.Approved)
  const approvedFinals = approved.filter((r) => r.recallNumber === null).length
  const approvedEarlier = approved.length - approvedFinals
  const competitionFilter = (
    <Select label="Competition" value={competitionId} onChange={(e) => setCompetitionId(e.target.value)}>
      {competitions.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  )
  if (noRounds) {
    return (
      <NoRounds title="Results" description="Each adjudicator's marks and how the round works out." canPlan={!readOnly}>
        <Toolbar>{competitionFilter}</Toolbar>
      </NoRounds>
    )
  }

  const status = row?.status
  // The scrutineer sends the round over; only the chairperson approves it
  const sent = row?.approvalRequested === true
  const action = status === RoundStatus.Review && !readOnly ? (isChairperson ? 'approve' : 'send') : status === RoundStatus.Approved && isAdmin ? 'publish' : null
  const isFinal = row?.recallNumber === null
  const decided = status === RoundStatus.Approved || status === RoundStatus.Published
  const busy = approve.isPending || send.isPending || publish.isPending

  function run() {
    const mutation = confirming === 'approve' ? approve : confirming === 'send' ? send : publish
    mutation.mutate(roundId, {
      onSuccess: () => {
        toast.success(confirming === 'approve' ? 'Results approved' : confirming === 'send' ? 'Sent to the chairperson' : 'Results published')
        setConfirming(null)
      },
      onError: (e) => {
        setConfirming(null)
        toast.error(e.message)
      },
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Results"
        description="Each adjudicator's marks and how the round works out."
        actions={
          status ? (
            <>
              <span className="text-small font-medium text-neutral-600">Status</span>
              <RoundStatusBadge status={status} />
            </>
          ) : undefined
        }
      />
      <ResultsRelease competitionId={competitionId} />
      <Toolbar>
        {competitionFilter}
        <RoundSelect label="Event" rounds={list} value={roundId} onChange={setRoundId} />
        <ToolbarActions>
          {row && isFinal && !decided && status !== RoundStatus.Pending ? (
            <Button variant="secondary" className="rounded-lg" onClick={() => toast.info('The final results can be printed once the chairperson has approved them.')}>
              Print summary
              <ArrowUpRight aria-hidden size={16} strokeWidth={2} />
            </Button>
          ) : row && status !== RoundStatus.Pending ? (
            <ButtonLink
              variant="secondary" className="rounded-lg"
              to={row.recallNumber === null ? `/print/results/${row.eventId}` : `/print/recall/${row.eventId}?round=${roundId}`}
              target="_blank"
            >
              Print summary
              <ArrowUpRight aria-hidden size={16} strokeWidth={2} />
            </ButtonLink>
          ) : (
            <Button variant="secondary" className="rounded-lg" disabled>
              Print summary
              <ArrowUpRight aria-hidden size={16} strokeWidth={2} />
            </Button>
          )}
          {row && !isFinal && decided && (
            <ButtonLink variant="secondary" className="rounded-lg" to={`/print/scores/${row.eventId}?round=${roundId}`} target="_blank">
              Print scores
              <ArrowUpRight aria-hidden size={16} strokeWidth={2} />
            </ButtonLink>
          )}
          {row && isFinal && decided && (
            <ButtonLink variant="secondary" className="rounded-lg" to={`/print/certificates/${row.eventId}`} target="_blank">
              Print certificates
              <ArrowUpRight aria-hidden size={16} strokeWidth={2} />
            </ButtonLink>
          )}
          {row && isFinal && !decided && status !== RoundStatus.Pending && (
            <Button variant="secondary" className="rounded-lg" onClick={() => toast.info('Certificates can be printed once the chairperson has approved the final.')}>
              Print certificates
              <ArrowUpRight aria-hidden size={16} strokeWidth={2} />
            </Button>
          )}
          {isAdmin && approvedFinals + approvedEarlier > 0 && (
            <Button onClick={() => setPublishingAll(true)}>
              Publish all ({approvedFinals + (includeEarlier ? approvedEarlier : 0)})
            </Button>
          )}
          {action && (
            <Button disabled={action === 'send' && sent} onClick={() => setConfirming(action)}>
              {action === 'approve' ? 'Approve results' : action === 'send' ? (sent ? 'Sent to chairperson' : 'Send to chairperson') : 'Publish results'}
            </Button>
          )}
        </ToolbarActions>
      </Toolbar>
      {status === RoundStatus.Review && !readOnly && (
        <p className="text-small text-neutral-600">
          {isChairperson
            ? sent
              ? 'The scrutineer has sent this round for your approval.'
              : 'Check the results, then approve them. The recall list can be changed on the Recall page.'
            : sent
              ? 'Sent. Waiting for the chairperson to approve it.'
              : 'Only the chairperson approves a round. Send it over when it is ready.'}
        </p>
      )}
      {status === RoundStatus.Approved && !isAdmin && <p className="text-small text-neutral-600">Approved. Only the admin can publish it.</p>}

      {isFinal && <ExcusePanel eventId={row?.eventId ?? ''} roundId={roundId} canExcuse={isChairperson && row !== undefined && row.status !== RoundStatus.Approved && row.status !== RoundStatus.Published} />}

      {finalTie.data && finalTie.data.groups.length > 0 && undecided && (
        <FinalTieSection key={JSON.stringify(finalTie.data.decision)} tie={finalTie.data} readOnly={readOnly} isChairperson={isChairperson} />
      )}

      {!skating.data ? (
        <SkeletonList rows={5} />
      ) : (
        <>
          <SkatingTables table={skating.data} />
          {!skating.data.complete && (
            <p className="text-xs text-neutral-500">Provisional until every adjudicator has submitted.</p>
          )}
        </>
      )}

      <Dialog
        open={publishingAll}
        onClose={() => setPublishingAll(false)}
        title="Publish all approved results?"
        description={`${approvedFinals} approved ${approvedFinals === 1 ? 'final becomes' : 'finals become'} public on the website and the compere screen, with everyone’s place and the standings points. Rounds that are not approved yet are left as they are.`}
        actions={
          <>
            <Button variant="ghost" onClick={() => setPublishingAll(false)}>
              Cancel
            </Button>
            <Button
              disabled={publishAll.isPending || approvedFinals + (includeEarlier ? approvedEarlier : 0) === 0}
              onClick={() =>
                publishAll.mutate(
                  { competitionId, includeEarlier },
                  {
                    onSuccess: ({ published }) => {
                      toast.success(`Published ${published} ${published === 1 ? 'round' : 'rounds'}`)
                      setPublishingAll(false)
                    },
                    onError: (e) => {
                      setPublishingAll(false)
                      toast.error(e.message)
                    },
                  },
                )
              }
            >
              {publishAll.isPending ? 'Publishing…' : 'Publish all'}
            </Button>
          </>
        }
      >
        {approvedEarlier > 0 && (
          <label className="flex cursor-pointer items-start gap-3 text-small text-neutral-900">
            <input type="checkbox" checked={includeEarlier} onChange={(e) => setIncludeEarlier(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-neutral-900" />
            <span className="flex flex-col">
              Also publish {approvedEarlier} approved earlier {approvedEarlier === 1 ? 'round' : 'rounds'}
              <span className="text-neutral-600">This makes every adjudicator’s marks for those rounds public.</span>
            </span>
          </label>
        )}
      </Dialog>

      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={confirming === 'approve' ? 'Approve these results?' : confirming === 'send' ? 'Send to the chairperson?' : 'Publish these results?'}
        description={
          confirming === 'approve'
            ? 'The marks are locked. The admin can then publish the round.'
            : confirming === 'send'
              ? 'The chairperson checks the results and approves them. Nothing is official until then.'
              : isFinal
              ? 'The final results become public on the website and the compere screen, with everyone’s place. Marks from earlier rounds stay private unless you publish those rounds.'
              : 'Every adjudicator’s marks for this round become public on the website. To give a copy to only the person asking, use Print scores instead.'
        }
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={run}>
              {busy ? 'Saving…' : confirming === 'approve' ? 'Approve' : confirming === 'send' ? 'Send' : 'Publish'}
            </Button>
          </>
        }
      />
    </div>
  )
}
