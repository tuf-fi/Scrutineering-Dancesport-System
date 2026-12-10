import { ageGroupForBirthYear, memberCheckPath, type MemberCard } from '@bis/shared'
import { forwardRef, type ReactNode } from 'react'
import bgdtLogo from '../../assets/bgdt-logo.png'
import bossLogo from '../../assets/boss-logo.png'
import { QrCode } from '../../components/QrCode.tsx'
import { useCatalog } from '../../hooks/index.ts'
import { cn } from '../../lib/cn.ts'
import { formatDate, initials } from '../../lib/format.ts'
import { CARD_MM } from './cardSize.ts'

const MM_PX = 96 / 25.4

const KIND = { athlete: 'Athlete', coach: 'Coach' } as const

// "31 DEC 2026": when the membership on the card ends
const validUntil = (year: number | null) => (year ? `31 DEC ${year}` : 'NOT PAID')

const checkAddress = (card: MemberCard) => `${window.location.origin}${memberCheckPath(card.membershipId, card.checkCode)}`

// cut: on a sheet of cards, square corners that meet their neighbours along one cutting line
function Face({ children, label, cut }: { children: ReactNode; label: string; cut?: boolean }) {
  return (
    <article
      aria-label={label}
      data-pdf-page={cut ? undefined : true}
      style={{ width: `${CARD_MM.width}mm`, height: `${CARD_MM.height}mm` }}
      className={cn('print-exact relative flex shrink-0 flex-col overflow-hidden border-neutral-300 bg-white text-neutral-900', cut ? 'border-[0.2mm] border-dashed' : 'rounded-[2.5mm] border')}
    >
      {children}
    </article>
  )
}

function Label({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[4.6pt] font-medium uppercase leading-none tracking-[0.08em] text-neutral-500">{children}</span>
}

function Photo({ card }: { card: MemberCard }) {
  const box = 'h-[29mm] w-[23mm] shrink-0 rounded-[1.5mm] border border-neutral-200'
  if (card.photo) return <img src={card.photo} alt="" className={cn(box, 'object-cover')} />
  return <span className={cn(box, 'grid place-items-center bg-neutral-100 text-[14pt] font-semibold text-neutral-500')}>{initials(card.name)}</span>
}

export function CardFront({ card, cut }: { card: MemberCard; cut?: boolean }) {
  const { catalog, ageGroupLabel } = useCatalog()
  const born = card.birthDate ? Number(card.birthDate.slice(0, 4)) : null
  const group = born ? ageGroupForBirthYear(born, catalog.ageGroups) : null
  const dob = ['Born', card.birthDate ? formatDate(card.birthDate) : ''] as [string, string]
  const rows: Array<[string, string]> =
    card.kind === 'athlete'
      ? [
          dob,
          ['Age group', group ? ageGroupLabel(group) : ''],
          ['Team', card.teamName],
          ['Province', card.province],
          ['Coach', card.coachName],
        ]
      : [
          dob,
          ['Province', card.province],
        ]

  return (
    <Face label={`ID card front, ${card.name}`} cut={cut}>
      <header className="flex h-[11mm] shrink-0 items-center justify-between bg-black px-[4mm]">
        <span className="flex items-center gap-[2.5mm]">
          <img src={bossLogo} alt="BOSS" className="h-[7.5mm] w-auto select-none" />
          <img src={bgdtLogo} alt="Bicol Grassroot Dancesport Tournament" className="h-[7.5mm] w-auto select-none" />
        </span>
        <span className="text-[7pt] font-bold uppercase tracking-[0.2em] text-white">{KIND[card.kind]}</span>
      </header>

      <div className="flex min-h-0 flex-1 gap-[3.5mm] px-[4mm] py-[3mm]">
        <Photo card={card} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="max-h-[7.2mm] overflow-hidden text-[9.5pt] font-bold leading-[1.12] tracking-[-0.01em]">{card.name}</h2>
          <dl className="mt-[2mm] grid grid-cols-[auto_1fr] items-baseline gap-x-[2.2mm] gap-y-[1.3mm] text-[6pt] leading-tight">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="leading-none">
                  <Label>{label}</Label>
                </dt>
                <dd className="truncate text-[6pt] font-semibold leading-tight">{value || '–'}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex items-end justify-between gap-[2mm] border-t border-neutral-900 pt-[1.2mm]">
            <div className="flex flex-col gap-[0.6mm]">
              <Label>ID no.</Label>
              <span className="font-mono text-[11pt] font-semibold leading-none tabular-nums tracking-[-0.01em]">{card.membershipId}</span>
            </div>
            <div className="flex flex-col items-end gap-[0.6mm]">
              <Label>Valid until</Label>
              <span className="font-mono text-[6.5pt] font-semibold leading-none tabular-nums">{validUntil(card.memberYear)}</span>
            </div>
          </div>
        </div>
      </div>
    </Face>
  )
}

export function CardBack({ card, cut }: { card: MemberCard; cut?: boolean }) {
  const address = checkAddress(card)
  return (
    <Face label={`ID card back, ${card.name}`} cut={cut}>
      <div className="h-[3mm] shrink-0 bg-black" />
      <div className="flex min-h-0 flex-1 gap-[4mm] px-[4mm] pt-[3.5mm]">
        <QrCode value={address} label={`Check code for ${card.membershipId}`} size={Math.round(25 * MM_PX)} logo={bgdtLogo} />
        <div className="flex min-w-0 flex-1 flex-col gap-[1.4mm]">
          <h3 className="text-[8pt] font-bold leading-tight">Check this card</h3>
          <p className="text-[5.6pt] leading-snug text-neutral-600">Scan the code to see if this membership is active today and the competitions entered.</p>
          <p className="break-all font-mono text-[5pt] leading-snug text-neutral-700">
            {window.location.host}
            {memberCheckPath(card.membershipId)}
          </p>
        </div>
      </div>
      <footer className="flex items-end justify-between gap-[3mm] px-[4mm] pb-[3mm] pt-[2mm]">
        <span className="flex w-[36mm] flex-col">
          {card.signature && <img src={card.signature} alt="" className="print-exact h-[7mm] w-auto max-w-full select-none self-center object-contain" />}
          <span className="border-t border-neutral-900 pt-[0.8mm]">
            <Label>Member's signature</Label>
          </span>
        </span>
        <span className="max-w-[34mm] text-right text-[4.6pt] leading-snug text-neutral-500">Property of BOSS. If found, please return it to the BOSS secretariat.</span>
      </footer>
    </Face>
  )
}

export type CardSide = 'front' | 'back'

// Both sides of one card, front first: each side is a page of its own in the PDF. With onOpen, each side is a button.
export const MemberIdCard = forwardRef<HTMLDivElement, { card: MemberCard; className?: string; onOpen?: (side: CardSide) => void }>(function MemberIdCard({ card, className, onOpen }, ref) {
  const side = (which: CardSide, face: ReactNode) =>
    onOpen ? (
      <button
        type="button"
        aria-label={`Open the ${which} of the card`}
        onClick={() => onOpen(which)}
        className="cursor-zoom-in rounded-[2.5mm] text-left outline-offset-2 transition-[outline-color] [outline:2px_solid_transparent] hover:[outline-color:var(--color-gold-400)] focus-visible:[outline-color:var(--color-gold-500)]"
      >
        {face}
      </button>
    ) : (
      face
    )
  return (
    <div ref={ref} className={cn('flex flex-wrap gap-6', className)}>
      {side('front', <CardFront card={card} />)}
      {side('back', <CardBack card={card} />)}
    </div>
  )
})
