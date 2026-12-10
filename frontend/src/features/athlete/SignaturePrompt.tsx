import { Role } from '@bis/shared'
import { useState } from 'react'
import { Button, Dialog, toast } from '../../components/ui/index.ts'
import { useMyAthlete, useMyMember, useSaveMyIdSignature } from '../../hooks/index.ts'
import { useAuth } from '../../stores/auth.ts'
import { SignaturePad } from '../adjudicator/SignaturePad.tsx'

// The box to draw the signature printed on the ID card in; closing it keeps the old signature
export function SignatureDialog({ open, onClose, cancelLabel = 'Cancel' }: { open: boolean; onClose: () => void; cancelLabel?: string }) {
  const save = useSaveMyIdSignature()
  const [drawn, setDrawn] = useState<string | null>(null)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Sign your ID card"
      description="Your signature is printed on the back of your ID card. Sign in the box with your finger or a stylus."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            disabled={!drawn || save.isPending}
            onClick={() =>
              drawn &&
              save.mutate(drawn, {
                onSuccess: () => {
                  setDrawn(null)
                  toast.success('Signature saved')
                  onClose()
                },
                onError: (e) => toast.error(e.message),
              })
            }
          >
            {save.isPending ? 'Saving…' : 'Save signature'}
          </Button>
        </>
      }
    >
      <SignaturePad onChange={setDrawn} />
    </Dialog>
  )
}

// Asked once, at the first sign-in of an athlete or coach
export function SignaturePrompt() {
  const role = useAuth((s) => s.user?.role)
  const athlete = useMyAthlete()
  const member = useMyMember()
  const [later, setLater] = useState(false)

  const known = role === Role.Athlete ? athlete.data : role === Role.Coach ? member.data : undefined
  const signature = role === Role.Athlete ? athlete.data?.profile.signature : member.data?.signature
  return <SignatureDialog open={Boolean(known) && !signature && !later} onClose={() => setLater(true)} cancelLabel="Later" />
}

// On the account page: the saved signature, and a way to draw it again
export function SignatureField({ signature }: { signature: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-center gap-5">
      <div className="grid h-20 w-40 shrink-0 place-items-center rounded-lg border border-neutral-200 bg-white">
        {signature ? <img src={signature} alt="Your signature" className="max-h-16 max-w-36 object-contain" /> : <span className="text-small text-neutral-600">Not signed yet</span>}
      </div>
      <div className="flex flex-col items-start gap-2">
        <p className="text-small text-neutral-600">Printed on the back of your ID card.</p>
        <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
          {signature ? 'Redraw signature' : 'Draw signature'}
        </Button>
      </div>
      <SignatureDialog open={open} onClose={() => setOpen(false)} />
    </div>
  )
}
