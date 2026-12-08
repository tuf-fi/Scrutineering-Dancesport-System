import { Role } from '@bis/shared'
import { Download, Printer } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button, ErrorState, Skeleton, toast } from '../../components/ui/index.ts'
import { useMyMemberCard } from '../../hooks/index.ts'
import { downloadPdf } from '../../lib/pdf.ts'
import { useAuth } from '../../stores/auth.ts'
import { AccountSection } from '../athlete/AccountSection.tsx'
import { CARD_MM } from './cardSize.ts'
import { CardViewer } from './CardViewer.tsx'
import { MemberIdCard, type CardSide } from './MemberIdCard.tsx'

const NOTE = 'Your BOSS member card. Click a side to see it large. Print both sides, or keep the PDF on your phone. Scanning its code shows whether your membership is active.'

const PRINT_CSS = `@media print {
  @page { margin: 12mm; }
  body * { visibility: hidden; }
  .member-card-print, .member-card-print * { visibility: visible; }
  .member-card-print { position: absolute; left: 0; top: 0; gap: 6mm; }
}`

function Notice({ children, to, action }: { children: ReactNode; to?: string; action?: string }) {
  return (
    <p className="max-w-xl text-small text-neutral-600">
      {children}
      {to && action && (
        <>
          {' '}
          <Link to={to} className="font-semibold text-neutral-900 underline decoration-gold-500 decoration-2 underline-offset-4">
            {action}
          </Link>
          .
        </>
      )}
    </p>
  )
}

// The signed-in athlete's or coach's ID card, to look at and download
export function MyCardPage() {
  const role = useAuth((s) => s.user?.role)
  const base = role === Role.Coach ? '/coach' : '/athlete'
  const query = useMyMemberCard()
  const sides = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)
  const [viewing, setViewing] = useState<{ open: boolean; side: CardSide }>({ open: false, side: 'front' })

  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />
  if (!query.data) {
    return (
      <AccountSection title="ID card" note={NOTE}>
        <div aria-busy="true" className="flex flex-wrap gap-6">
          <Skeleton style={{ width: `${CARD_MM.width}mm`, height: `${CARD_MM.height}mm` }} className="rounded-[2.5mm]" />
          <Skeleton style={{ width: `${CARD_MM.width}mm`, height: `${CARD_MM.height}mm` }} className="rounded-[2.5mm]" />
        </div>
        <Skeleton className="h-10 w-36" />
      </AccountSection>
    )
  }

  const { card, year } = query.data
  if (!card) {
    return (
      <AccountSection title="ID card" note={NOTE}>
        {role === Role.Coach ? (
          <Notice to="/coach/link" action="Check your link">
            Your card appears once your account is linked to your coach record and the secretariat has recorded your membership payment.
          </Notice>
        ) : (
          <Notice to="/athlete/membership" action="Pay your membership">
            Your card appears once your first membership payment is confirmed. That is when your ID number is given.
          </Notice>
        )}
      </AccountSection>
    )
  }

  const expired = card.memberYear === null || card.memberYear < year
  const blocked = !card.photo ? 'photo' : expired ? 'expired' : null

  async function save() {
    if (!sides.current || !card) return
    setSaving(true)
    try {
      await downloadPdf(sides.current, `boss-id-${card.membershipId}`, CARD_MM)
    } catch {
      toast.error('The PDF could not be made. Try again in a moment.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AccountSection title="ID card" note={NOTE}>
      {/* On paper only the two sides print, at their real size */}
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap gap-2">
        <Button disabled={blocked !== null || saving} onClick={() => void save()}>
          <Download aria-hidden size={16} strokeWidth={2} />
          {saving ? 'Preparing…' : 'Download PDF'}
        </Button>
        <Button variant="secondary" disabled={blocked !== null} onClick={() => window.print()}>
          <Printer aria-hidden size={16} strokeWidth={2} />
          Print
        </Button>
      </div>
      {blocked === 'photo' && (
        <Notice to={`${base}/edit`} action="Add a photo">
          A card needs your photo: a clear picture of your face on a plain background.
        </Notice>
      )}
      {blocked === 'expired' && (
        <Notice to={role === Role.Coach ? undefined : '/athlete/membership'} action="Renew your membership">
          {card.memberYear ? `Your membership ended on December 31, ${card.memberYear}.` : 'Your membership is not paid.'} The card can be downloaded again once it is renewed
          {role === Role.Coach ? ' with the secretariat.' : '.'}
        </Notice>
      )}
      <MemberIdCard ref={sides} card={card} className="member-card-print" onOpen={(side) => setViewing({ open: true, side })} />
      <CardViewer
        card={card}
        open={viewing.open}
        side={viewing.side}
        onTurn={() => setViewing((v) => ({ ...v, side: v.side === 'front' ? 'back' : 'front' }))}
        onClose={() => setViewing((v) => ({ ...v, open: false }))}
      />
    </AccountSection>
  )
}
