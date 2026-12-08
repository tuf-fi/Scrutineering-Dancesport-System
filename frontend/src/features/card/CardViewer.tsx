import type { MemberCard } from '@bis/shared'
import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { CARD_MM } from './cardSize.ts'
import { CardBack, CardFront, type CardSide } from './MemberIdCard.tsx'

const CARD_PX = (CARD_MM.width * 96) / 25.4
// As wide as the screen allows, up to 720px
const fitScale = () => Math.min(window.innerWidth * 0.9, 720) / CARD_PX

// The card on its own, large over the dimmed page; a click turns it over, Esc or a click beside it closes it
export function CardViewer({ card, open, side, onTurn, onClose }: { card: MemberCard; open: boolean; side: CardSide; onTurn: () => void; onClose: () => void }) {
  const [scale, setScale] = useState(fitScale)
  useEffect(() => {
    const fit = () => setScale(fitScale())
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  const flipped = side === 'back'
  const face = 'absolute inset-0 [backface-visibility:hidden]'
  const sized = (node: ReactNode) => (
    <span className="block w-max origin-top-left" style={{ transform: `scale(${scale})` }}>
      {node}
    </span>
  )
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[60] grid animate-fade-in place-items-center bg-black/75 p-4 data-[state=closed]:animate-fade-out">
          <RadixDialog.Content aria-describedby={undefined} className="flex animate-dialog-in flex-col items-center gap-4 outline-none data-[state=closed]:animate-dialog-out">
            <RadixDialog.Title className="sr-only">ID card of {card.name}</RadixDialog.Title>
            <RadixDialog.Close
              aria-label="Close"
              className="fixed right-4 top-4 grid size-11 cursor-pointer place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 hover:text-gold-300"
            >
              <X aria-hidden size={22} strokeWidth={2} />
            </RadixDialog.Close>
            <button
              type="button"
              onClick={onTurn}
              aria-label={flipped ? 'Show the front' : 'Show the back'}
              style={{ width: CARD_PX * scale, height: (CARD_PX * scale * CARD_MM.height) / CARD_MM.width }}
              className="relative block cursor-pointer text-left [perspective:2000px]"
            >
              <span
                className="absolute inset-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [transform-style:preserve-3d]"
                style={{ transform: flipped ? 'rotateY(180deg)' : undefined }}
              >
                <span aria-hidden={flipped} className={face}>
                  {sized(<CardFront card={card} />)}
                </span>
                <span aria-hidden={!flipped} className={face} style={{ transform: 'rotateY(180deg)' }}>
                  {sized(<CardBack card={card} />)}
                </span>
              </span>
            </button>
            <p className="text-balance text-center text-small text-white/75">Click the card to turn it over. Press Esc or click outside to close.</p>
          </RadixDialog.Content>
        </RadixDialog.Overlay>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
