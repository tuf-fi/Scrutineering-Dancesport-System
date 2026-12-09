import { isMember, Role } from '@bis/shared'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../api/http.ts'
import { Avatars } from '../../components/Avatars.tsx'
import { formatDate } from '../../lib/format.ts'
import { Badge, EmptyState, ErrorState, Skeleton } from '../../components/ui/index.ts'
import { useDocumentTitle, useMemberCheck } from '../../hooks/index.ts'
import { useAuth } from '../../stores/auth.ts'
import { HeaderStat, HeaderStats, PublicHeader } from './PublicHeader.tsx'

const STAFF_LISTS: Partial<Record<Role, string>> = { [Role.Admin]: '/secretariat', [Role.Secretariat]: '/secretariat', [Role.Chairperson]: '/secretariat' }

// What a member ID card's QR code opens. Like WDSF's athlete list it shows only who the member is and whether the
// membership is active; the photo shows only when the page was opened from the card's own code.
export function CheckMemberPage() {
  const { membershipId = '' } = useParams()
  const code = useSearchParams()[0].get('c') ?? undefined
  const check = useMemberCheck(membershipId, code)
  const role = useAuth((s) => s.user?.role)
  useDocumentTitle(check.data ? `${check.data.membershipId} · ID check` : 'ID check')

  if (check.isError) {
    if (check.error instanceof ApiError && check.error.status === 404) {
      return <EmptyState title="No member has this ID" description={`${membershipId.toUpperCase()} is not a BOSS membership ID. Check the number on the card.`} />
    }
    return <ErrorState onRetry={() => void check.refetch()} />
  }

  if (!check.data) {
    return (
      <div aria-busy="true" className="flex flex-col gap-8">
        <div className="flex items-center gap-8 border-b border-neutral-900 pb-8">
          <Skeleton className="size-24 rounded-lg" />
          <div className="flex flex-col gap-3">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
        <Skeleton className="h-32 w-full max-w-xl" />
      </div>
    )
  }

  const m = check.data
  // An athlete who has entered goes to their own page, with every competition, result and standing
  if (m.competitorId) return <Navigate to={`/competitors/${m.competitorId}`} replace />
  const active = isMember(m.memberYear, m.year)
  const list = role ? STAFF_LISTS[role] : undefined
  const rows: Array<[string, string]> = [
    ['ID no.', m.membershipId],
    ['Member', m.kind === 'coach' ? 'Coach' : 'Athlete'],
    ...(m.kind === 'athlete' ? ([['Team', m.teamName || '–']] as Array<[string, string]>) : []),
    ['Membership', m.memberYear ? `${active ? 'Until' : 'Ended'} December 31, ${m.memberYear}` : 'Never paid'],
  ]

  return (
    <div className="flex flex-col gap-10">
      <PublicHeader
        back={m.kind === 'athlete' ? { to: '/athletes', label: 'Bicol Athletes' } : undefined}
        eyebrow={m.kind === 'coach' ? 'Coach' : 'Athlete'}
        title={m.name}
        description={<Badge tone={active ? 'success' : 'danger'}>{active ? 'Active member' : 'Not active'}</Badge>}
        leading={m.photo ? <img src={m.photo} alt={`Photo of ${m.name}`} className="size-24 shrink-0 rounded-lg border border-neutral-200 object-cover sm:size-28" /> : <Avatars names={[m.name]} size="xxl" />}
        aside={
          <HeaderStats>
            <HeaderStat value={<span className="font-mono">{m.memberYear ?? '–'}</span>} label="Paid for" />
          </HeaderStats>
        }
      />

      <dl className="divide-y divide-neutral-200 border-y border-neutral-200">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[8.5rem_1fr] gap-x-6 py-3.5 text-small sm:grid-cols-[11rem_1fr]">
            <dt className="text-neutral-600">{label}</dt>
            <dd className={label === 'ID no.' ? 'font-mono font-semibold tabular-nums text-neutral-900' : 'font-medium text-neutral-900'}>{value}</dd>
          </div>
        ))}
      </dl>

      {m.kind === 'athlete' &&
        ['Standings', 'Results'].map((title) => (
          <section key={title} aria-labelledby={title} className="flex flex-col gap-4">
            <h2 id={title} className="text-small font-bold uppercase tracking-wide text-neutral-900">
              {title}
            </h2>
            <EmptyState title={title === 'Standings' ? 'Not ranked yet' : 'No results yet'} description="Appears after the first competition." />
          </section>
        ))}

      {m.kind === 'coach' && !m.summits && <p className="max-w-xl text-small text-neutral-600">The Coaches Summits attended show when this page is opened by scanning the card's own QR code.</p>}

      {m.summits && (
        <section aria-labelledby="summits">
          <h2 id="summits" className="border-b border-neutral-900 pb-2 text-small font-bold uppercase tracking-wide">
            Coaches Summits attended
          </h2>
          {m.summits.length === 0 ? (
            <p className="py-3.5 text-small text-neutral-600">No Coaches Summit on record.</p>
          ) : (
            <ul className="divide-y divide-neutral-200">
              {m.summits.map((d) => (
                <li key={d} className="py-3.5 font-mono text-small tabular-nums text-neutral-900">
                  {formatDate(d)}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="max-w-xl text-small text-neutral-600">
        This shows the membership as it is today, whatever the card says. {m.photo ? 'Compare the photo with the person and the card.' : 'The photo shows when this page is opened by scanning the card.'}
        {list && (
          <>
            {' '}
            <Link to={`${list}/${m.kind === 'coach' ? 'coaches' : 'athletes'}`} className="font-semibold text-neutral-900 underline decoration-gold-500 decoration-2 underline-offset-4">
              Open the {m.kind === 'coach' ? 'coaches' : 'athletes'} list
            </Link>
            .
          </>
        )}
      </p>
    </div>
  )
}
