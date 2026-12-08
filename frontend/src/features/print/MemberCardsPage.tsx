import type { MemberCard } from '@bis/shared'
import { useParams, useSearchParams } from 'react-router'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/index.ts'
import { useMemberCards } from '../../hooks/index.ts'
import { CardBack, CardFront } from '../card/MemberIdCard.tsx'

// Each card is its front over its back with a small gap, 112 mm tall, so two rows of two fit on A4
const PER_SHEET = 4
const THIS_YEAR = new Date().getFullYear()

// Why a card is left off the sheet, or null when it prints
function skipReason(card: MemberCard): string | null {
  if (card.memberYear === null || card.memberYear < THIS_YEAR) return `membership not paid for ${THIS_YEAR}`
  if (!card.photo) return card.kind === 'coach' ? 'no photo (the coach adds one in their account)' : 'no photo (the athlete adds one in their account)'
  return null
}

function Sheet({ children, last }: { children: React.ReactNode; last: boolean }) {
  return (
    <div
      data-pdf-page
      style={{ width: '210mm', height: '297mm' }}
      className={`flex flex-wrap content-start justify-center gap-x-[6mm] gap-y-[8mm] bg-white px-[16mm] pt-[30mm] shadow-md print:shadow-none ${last ? '' : 'print-page-break mb-8 print:mb-0'}`}
    >
      {children}
    </div>
  )
}

// A4 sheets of ID cards, four to a page, each with its back just under its front: both sides are cut out and laminated
// back to back. Printed on one side only.
export function MemberCardsPage() {
  const { kind = 'athlete' } = useParams()
  const who = kind === 'coach' ? 'coach' : 'athlete'
  const ids = (useSearchParams()[0].get('ids') ?? '').split(',').filter(Boolean)
  const cards = useMemberCards(who, ids.length > 0 ? ids : undefined)

  if (cards.isError) return <ErrorState onRetry={() => void cards.refetch()} />
  if (!cards.data) return <Skeleton className="h-96 w-full" />

  const printable = cards.data.filter((c) => skipReason(c) === null)
  const skipped = cards.data.filter((c) => skipReason(c) !== null)
  const sheets: MemberCard[][] = []
  for (let i = 0; i < printable.length; i += PER_SHEET) sheets.push(printable.slice(i, i + PER_SHEET))
  const noun = who === 'coach' ? 'coach' : 'athlete'

  return (
    <div className="flex flex-col gap-6 text-neutral-900">
      <header data-pdf-skip className="flex flex-col gap-2 rounded-lg bg-white p-5 print:hidden">
        <h1 className="text-title font-semibold">ID cards: {who === 'coach' ? 'coaches' : 'athletes'}</h1>
        <p className="text-small text-neutral-600">
          <span className="font-mono tabular-nums">{printable.length}</span> card{printable.length === 1 ? '' : 's'} on{' '}
          <span className="font-mono tabular-nums">{sheets.length}</span> page{sheets.length === 1 ? '' : 's'}. Print on one side, cut out both sides of each card along the dashed lines, and
          laminate them back to back.
        </p>
        {skipped.length > 0 && (
          <details className="text-small text-neutral-600">
            <summary className="cursor-pointer font-semibold text-neutral-900">
              {skipped.length} {noun}
              {skipped.length === 1 ? '' : noun === 'coach' ? 'es' : 's'} left out
            </summary>
            <ul className="mt-2 flex flex-col gap-1">
              {skipped.map((c) => (
                <li key={c.id}>
                  <span className="font-mono tabular-nums">{c.membershipId}</span> {c.name}: {skipReason(c)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </header>

      {sheets.length === 0 ? (
        <EmptyState
          title="No cards to print"
          description={`A card prints once the ${noun} has a membership ID, is paid for ${THIS_YEAR} and has a photo in their account.`}
        />
      ) : (
        <div className="flex flex-col items-center">
          {sheets.map((sheet, i) => (
            <Sheet key={i} last={i === sheets.length - 1}>
              {sheet.map((c) => (
                <div key={c.id} className="flex flex-col gap-[4mm]">
                  <CardFront card={c} cut />
                  <CardBack card={c} cut />
                </div>
              ))}
            </Sheet>
          ))}
        </div>
      )}
    </div>
  )
}
