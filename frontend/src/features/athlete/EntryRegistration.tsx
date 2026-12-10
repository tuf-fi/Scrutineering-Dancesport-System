import { PayMethod, entryBlock, type CompetitorDetails } from '@bis/shared'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Badge, Button, Dialog, EmptyState, IconButton, ErrorState, Pagination, Select, Skeleton, SkeletonList, Table, toast } from '../../components/ui/index.ts'
import {
  useCancelEntryRequest,
  useCompetitions,
  useEntryPaymentMethods,
  useEvents,
  useMyEntrants,
  useMyEntryRequests,
  useQuoteMyEntries,
  useSubmitEntryRequest,
  useStartedEventIds,
  useCatalog,
} from '../../hooks/index.ts'
import { usePagination } from '../../hooks/usePagination.ts'
import { cn } from '../../lib/cn.ts'
import { competitorName, eventCode, eventDances, formatDate, formatDateTime, formatPeso, todayIso, namesTitle } from '../../lib/format.ts'
import { screenshotImage } from '../../lib/image.ts'
import { AccountSection } from './AccountSection.tsx'
import { NewEntrant } from './NewEntrant.tsx'
import { NameList, NameStack } from '../../components/NameStack.tsx'
import { ScreenshotPanel } from '../../components/ScreenshotPanel.tsx'
import { WarningList } from '../../components/WarningList.tsx'

// The organizer names the ways to pay ("Bank transfer"); the entry stores one of GCash, Maya or bank
const payMethodOf = (name: string): PayMethod => (/gcash/i.test(name) ? PayMethod.GCash : /maya/i.test(name) ? PayMethod.Maya : PayMethod.Bank)

// Choose a competition, a dancer or couple and the events, see the fee, pay, and send it for the secretariat to approve
export function RegisterPage({ who }: { who: 'team' | 'athlete' }) {
  const { eventGrade, catalog } = useCatalog()
  const [params] = useSearchParams()
  const entrants = useMyEntrants()
  const competitions = useCompetitions()
  const methods = useEntryPaymentMethods()
  const submit = useSubmitEntryRequest()
  const [competitionId, setCompetitionId] = useState('')
  const [competitorId, setCompetitorId] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [method, setMethod] = useState('')
  const [receipt, setReceipt] = useState<string | null>(null)
  const [error, setError] = useState<string | undefined>()
  const [confirming, setConfirming] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const open = useMemo(() => (competitions.data ?? []).filter((c) => c.date >= todayIso()).sort((a, b) => a.date.localeCompare(b.date)), [competitions.data])
  // A link from a competition's page names the one to enter (?competition=)
  const wanted = params.get('competition')
  const activeCompetition = competitionId || (open.some((c) => c.id === wanted) ? wanted : open[0]?.id) || ''
  const list = entrants.data ?? []
  const dancer = list.find((r) => r.competitorId === competitorId) ?? list[0]
  const events = useEvents(activeCompetition || undefined)
  const started = useStartedEventIds(activeCompetition)
  // Every event is listed; those that do not apply are greyed out with why
  // Why an event does not apply to them: started, already entered, a request waiting, or the solo, age and province rules
  const blocked = useMemo(() => {
    const reasons = new Map<string, string>()
    if (!dancer) return reasons
    const details = { province: dancer.province, dancers: dancer.birthDates.map((birthDate) => ({ birthDate })) } as CompetitorDetails
    for (const e of events.data ?? []) {
      const rule = entryBlock({ names: dancer.names, ageGroup: dancer.ageGroup, details }, e, catalog)
      if (rule) reasons.set(e.id, rule.replace(/^E\d+: /, ''))
    }
    for (const id of started.data ?? []) reasons.set(id, 'Already started.')
    for (const id of dancer.waitingEventIds) reasons.set(id, 'A request for it is waiting for the secretariat.')
    for (const id of dancer.enteredEventIds) reasons.set(id, 'Already entered.')
    return reasons
  }, [dancer, events.data, started.data, catalog])
  // The ones they can enter come first, each group in event number order
  const eligible = useMemo(
    () => (dancer ? [...(events.data ?? [])].sort((a, b) => Number(blocked.has(a.id)) - Number(blocked.has(b.id)) || a.number - b.number) : []),
    [events.data, dancer, blocked],
  )
  const ids = chosen.filter((id) => !blocked.has(id) && eligible.some((e) => e.id === id))
  const quote = useQuoteMyEntries(dancer?.competitorId ?? '', ids)
  const { page, setPage, pageSize, total, pageItems } = usePagination(eligible, `${activeCompetition}|${dancer?.competitorId}`)
  // A free competition asks for no fee, payment method or screenshot
  const pays = open.find((c) => c.id === activeCompetition)?.paymentRequired !== false
  const payWith = method || methods.data?.[0]?.name || ''
  const selectedMethod = (methods.data ?? []).find((m) => m.name === payWith)
  const adder =
    who === 'team' ? (
      <NewEntrant
        entrants={list}
        onAdded={(id) => {
          setCompetitorId(id)
          setChosen([])
        }}
      />
    ) : undefined

  if (entrants.isError || competitions.isError) {
    return (
      <AccountSection title="Enter events" note={who === 'team' ? 'Pick a dancer or couple from your team, then the events.' : 'Pick yourself or a couple you dance in, then the events.'}>
        <ErrorState onRetry={() => void Promise.all([entrants.refetch(), competitions.refetch()])} />
      </AccountSection>
    )
  }
  if (entrants.isLoading || competitions.isLoading) return <SkeletonList rows={5} className="max-w-3xl" />

  const intro = who === 'team' ? 'Pick a dancer or couple from your team, or add a new one from your athletes, then the events.' : 'Pick yourself or a couple you dance in, then the events.'

  if (list.length === 0) {
    return (
      <AccountSection title="Enter events" note={intro}>
        <EmptyState
          title={who === 'team' ? 'No dancers to enter yet' : 'No dancer record with your name'}
          description={who === 'team' ? 'Add a dancer or couple from the athletes on your team. Athletes appear once they link their account to your team.' : 'The secretariat has no dancer or couple under your name yet.'}
          action={adder}
        />
      </AccountSection>
    )
  }
  if (open.length === 0) {
    return (
      <AccountSection title="Enter events" note={intro}>
        <EmptyState title="No competition is open for entries" description="Upcoming competitions appear here once they are announced." />
      </AccountSection>
    )
  }

  async function choose(file: File | undefined) {
    if (!file) return
    try {
      setReceipt(await screenshotImage(file))
      setError(undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that picture.')
    }
  }

  // Checks the form, then asks the sender to look it over before it goes to the secretariat
  function send(event: FormEvent) {
    event.preventDefault()
    if (!dancer) return
    if (ids.length === 0) return setError('Choose at least one event.')
    if (pays && !receipt) return setError('Send a screenshot of your payment.')
    setError(undefined)
    setConfirming(true)
  }

  function confirmSend() {
    if (!dancer) return
    submit.mutate(
      { competitorId: dancer.competitorId, eventIds: ids, method: pays ? payMethodOf(payWith) : PayMethod.Unpaid, reference: '', receipt: pays ? (receipt ?? '') : '' },
      {
        onSuccess: () => {
          toast.success('Sent to the secretariat')
          setConfirming(false)
          setChosen([])
          setReceipt(null)
        },
        onError: (e) => {
          setConfirming(false)
          setError(e.message)
        },
      },
    )
  }

  // A refusal the warnings already spell out ("E1: Juvenile 1 is for…") is not repeated word for word
  const listed = (message: string) => /^E\d+:/.test(message) || (quote.data?.warnings.includes(message) ?? false)

  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))

  return (
    <AccountSection title="Enter events" note={intro}>
      <div className="flex flex-col gap-10 lg:pr-[20rem]">
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Competition" required
              value={activeCompetition}
              onChange={(e) => {
                setCompetitionId(e.target.value)
                setChosen([])
              }}
            >
              {open.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {formatDate(c.date)}
                </option>
              ))}
            </Select>
            <Select
              label={who === 'team' ? 'Dancer or couple' : 'Entering as'} required
              value={dancer?.competitorId ?? ''}
              onChange={(e) => {
                setCompetitorId(e.target.value)
                setChosen([])
              }}
            >
              {list.map((r) => (
                <option key={r.competitorId} value={r.competitorId}>
                  {competitorName(r.names)}
                </option>
              ))}
            </Select>
          </div>
          {adder}

          {events.isLoading ? (
            <SkeletonList rows={5} />
          ) : eligible.length === 0 ? (
            <EmptyState title="No events for this dancer" description="This competition has no event for their age group and for a solo or couple entry." />
          ) : (
            <>
              <ul aria-label="Events" className="border-y border-neutral-200">
                {pageItems.map((e) => {
                  const on = ids.includes(e.id)
                  const note = blocked.get(e.id)
                  return (
                    <li key={e.id} className="border-t border-neutral-200 first:border-t-0">
                      <label className={cn('flex items-center gap-3 px-3 py-2.5 transition-colors', note ? 'cursor-not-allowed bg-neutral-50' : 'cursor-pointer hover:bg-gold-50', on && 'bg-gold-50')}>
                        <input type="checkbox" checked={on} disabled={Boolean(note)} onChange={() => toggle(e.id)} className="size-4 accent-neutral-900 disabled:cursor-not-allowed" aria-label={`Enter ${eventCode(e)}`} />
                        <span className={cn('w-9 font-mono text-xs font-medium tabular-nums', note ? 'text-neutral-400' : 'text-gold-700')}>{eventCode(e)}</span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className={cn('text-small font-semibold text-neutral-900', note && 'opacity-50')}>{eventGrade(e)}</span>
                          <span className={cn('text-xs text-neutral-600', note && 'opacity-50')}>{eventDances(e)}</span>
                          {note && <span className="text-xs font-medium text-neutral-700">{note}</span>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              {total > pageSize && <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} label="Events pagination" />}
            </>
          )}
        </div>

        <form
          onSubmit={send}
          noValidate
          className="flex flex-col border border-neutral-200 text-small lg:fixed lg:bottom-0 lg:right-0 lg:top-[var(--nav-h)] lg:z-20 lg:w-80 lg:border-y-0 lg:border-r-0 lg:bg-white"
        >
          {/* Only the middle scrolls, so the button is always in reach */}
          <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 lg:p-6">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="font-mono text-xs uppercase text-neutral-500">Fee</h3>
              {pays && quote.data && ids.length > 0 && <span className="font-mono text-body font-semibold tabular-nums text-neutral-900">{formatPeso(quote.data.total)}</span>}
            </div>
            {!pays ? (
              <div className="flex flex-col gap-2">
                <p className="text-neutral-600">No payment is needed for this competition.</p>
                {ids.length > 0 && quote.data && <WarningList warnings={quote.data.warnings} className="border-t border-neutral-200 pt-3" />}
              </div>
            ) : ids.length === 0 ? (
              <p className="text-neutral-600">Choose events to see the fee.</p>
            ) : quote.isLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : quote.data ? (
              <div className="flex flex-col gap-2">
                <ul className="flex flex-col gap-1">
                  {quote.data.lines.map((l, i) => (
                    <li key={i} className="flex justify-between gap-4">
                      <span className="text-neutral-600">{l.label}</span>
                      <span className="font-mono tabular-nums text-neutral-900">{formatPeso(l.amount)}</span>
                    </li>
                  ))}
                </ul>
                <WarningList warnings={quote.data.warnings} className="border-t border-neutral-200 pt-3" />
              </div>
            ) : (
              <p role="alert" className="text-danger">
                {quote.error?.message}
              </p>
            )}

            {pays && (
            <div className="flex flex-col gap-3 border-t border-neutral-200 pt-4">
              <Select label="Pay with" required value={payWith} onChange={(e) => setMethod(e.target.value)}>
                {(methods.data ?? []).map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </Select>
              {selectedMethod && (
                <p className="flex items-baseline justify-between gap-4 bg-neutral-50 px-3 py-2">
                  <span className="text-neutral-600">{selectedMethod.accountName}</span>
                  <span className="font-mono tabular-nums text-neutral-900">{selectedMethod.number}</span>
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-neutral-600">Payment screenshot</span>
                <div className="flex items-center gap-3">
                  {receipt && <img src={receipt} alt="Your payment screenshot" className="h-10 w-7 border border-neutral-200 object-cover object-top" />}
                  <Button type="button" variant="secondary" size="sm" onClick={() => picker.current?.click()}>
                    {receipt ? 'Change' : 'Choose'}
                  </Button>
                </div>
              </div>
              <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Payment screenshot" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
            </div>
            )}
            <p className="text-xs text-neutral-500">
              {pays ? 'The secretariat checks your payment, then enters you.' : 'The secretariat checks your entry, then enters you.'} Follow it under{' '}
              <Link to={`/${who}/requests`} className="font-semibold text-neutral-900 underline decoration-gold-500 decoration-2 underline-offset-4">
                My requests
              </Link>
              .
            </p>
          </div>

          <div className="flex flex-col gap-2 border-t border-neutral-200 p-5 lg:p-6">
            {error && (
              <p role="alert" className="text-danger">
                {listed(error) ? 'Some of these events cannot be entered. Untick the ones under Warnings.' : error}
              </p>
            )}
            <Button type="submit" size="lg" disabled={submit.isPending} className="w-full">
              {submit.isPending ? 'Sending…' : 'Send to the secretariat'}
            </Button>
          </div>
        </form>
      </div>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Send this entry?"
        description="Check the details. The secretariat will check your payment, then enter you."
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button disabled={submit.isPending} onClick={confirmSend}>
              {submit.isPending ? 'Sending…' : 'Confirm and send'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <dl className="divide-y divide-neutral-100 border-y border-neutral-200 text-small">
            {[
              ['Dancers', dancer ? competitorName(dancer.names) : ''],
              ['Competition', open.find((c) => c.id === activeCompetition)?.name ?? ''],
              ['Events', eligible.filter((e) => ids.includes(e.id)).map((e) => eventCode(e)).join(', ')],
              ...(pays ? [['Total', quote.data ? formatPeso(quote.data.total) : '–'], ['Paid with', payWith]] : [['Total', 'No payment needed']]),
            ].map(([label, value]) => (
              <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 py-2.5">
                <dt className="text-neutral-500">{label}</dt>
                <dd className="font-medium text-neutral-900">{value}</dd>
              </div>
            ))}
          </dl>
          {pays && receipt && <img src={receipt} alt="Your payment screenshot" className="h-28 w-auto max-w-full self-start border border-neutral-200 object-contain" />}
          {pays && quote.data && <WarningList warnings={quote.data.warnings} />}
        </div>
      </Dialog>
    </AccountSection>
  )
}

const TONE = { waiting: 'gold', approved: 'success', rejected: 'danger' } as const
const LABEL = { waiting: 'Waiting', approved: 'Approved', rejected: 'Not approved' } as const

// Every entry request sent, and what the secretariat decided
export function EntryRequestsList() {
  const requests = useMyEntryRequests()
  const cancel = useCancelEntryRequest()
  // A notification links straight to its request (?request=)
  const [params] = useSearchParams()

  return (
    <AccountSection title="My requests" note="What you sent to the secretariat, and what they decided.">
      <Table
        loading={requests.isLoading}
        rows={requests.data ?? []}
        rowKey={(r) => r.id}
        openKey={params.get('request')}
        minWidthClass="min-w-0"
        alignTop
        paginationLabel="Requests pagination"
        detailTitle={(r) => namesTitle(r.names)}
        detailExtra={(r) => (
          <div className="flex flex-col gap-5">
            <NameList names={r.names} />
            {r.rejectedReason && <p className="text-small text-danger">Not approved: {r.rejectedReason}</p>}
            <ScreenshotPanel url={r.receiptUrl} alt={`Payment screenshot for ${competitorName(r.names)}`} />
          </div>
        )}
        empty={{ title: 'No requests yet', description: 'Entries you send appear here.' }}
        columns={[
          { key: 'who', header: 'Dancers', bold: true, detail: false, cell: (r) => <NameStack names={r.names} /> },
          { key: 'competition', header: 'Competition', muted: true, truncate: true, hideBelow: 'md', cell: (r) => r.competitionName },
          { key: 'events', header: 'Events', truncate: true, mono: true, cell: (r) => r.eventNumbers.map((n) => `E${n}`).join(', ') },
          { key: 'sent', header: 'Sent', mono: true, muted: true, hideBelow: 'sm', cell: (r) => formatDateTime(r.createdAt) },
          { key: 'decided', header: 'Decided', detailOnly: true, cell: (r) => (r.decidedAt ? formatDateTime(r.decidedAt) : '–') },
          { key: 'total', header: 'Total', align: 'right', mono: true, hideBelow: 'sm', cell: (r) => formatPeso(r.total) },
          {
            key: 'status',
            header: 'Status',
            cell: (r) => (
              <span className="flex max-w-56 flex-col items-start gap-1">
                <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>
                {r.rejectedReason && <span className="line-clamp-2 text-small text-neutral-600">{r.rejectedReason}</span>}
              </span>
            ),
          },
          {
            key: 'actions',
            header: '',
            align: 'right',
            widthClass: 'w-28',
            cell: (r) =>
              r.status === 'waiting' ? (
                <IconButton icon={X} tone="danger" label="Cancel this request" disabled={cancel.isPending} onClick={() => cancel.mutate(r.id, { onError: (e) => toast.error(e.message) })} />
              ) : null,
          },
        ]}
      />
    </AccountSection>
  )
}
