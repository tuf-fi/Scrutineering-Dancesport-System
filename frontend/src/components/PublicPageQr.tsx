import { useState } from 'react'
import { cn } from '../lib/cn.ts'
import bossLogo from '../assets/boss-logo.png'
import { qrPng } from '../lib/qrPng.ts'
import { QrCode } from './QrCode.tsx'
import { Button, toast } from './ui/index.ts'

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// The QR of a public page, with the Boss logo in the middle. The organizer sends the picture instead of the link.
// path: where the page lives on this site; what: "program" or "live program", for the labels and the file name
export function PublicPageQr({ path, name, what, stacked, printPath }: { path: string; name: string; what: string; stacked?: boolean; printPath?: string }) {
  const address = `${window.location.origin}${path}`
  const [saving, setSaving] = useState(false)

  async function download() {
    setSaving(true)
    try {
      const url = URL.createObjectURL(await qrPng(address, bossLogo))
      const a = document.createElement('a')
      a.href = url
      a.download = `${slug(name) || 'competition'}-${slug(what)}-qr.png`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error('Could not save the QR code. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      toast.success('Link copied')
    } catch {
      toast.error('Could not copy. Select the link and copy it.')
    }
  }

  return (
    <section aria-label={`QR code for the ${what}`} className={cn('flex items-center gap-6', stacked ? 'flex-col text-center' : 'flex-wrap')}>
      <QrCode value={address} label={`QR code for the ${what} of ${name}`} size={stacked ? 224 : 176} logo={bossLogo} />
      <div className={cn('flex min-w-0 flex-col gap-3', stacked ? 'items-center' : 'flex-1 basis-56')}>
        <p className="text-small text-neutral-600">Send this picture to athletes and coaches. Scanning it opens the {what}.</p>
        <p className="break-all font-mono text-small text-neutral-900">{address}</p>
        <div className={cn('flex flex-wrap gap-2', stacked && 'justify-center')}>
          <Button size="sm" onClick={() => void download()} disabled={saving}>
            Download PNG
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void copy()}>
            Copy link
          </Button>
          {printPath && (
            <Button size="sm" variant="secondary" onClick={() => window.open(printPath, '_blank')}>
              Print
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
