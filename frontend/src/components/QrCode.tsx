import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { Skeleton } from './ui/index.ts'

// A QR code as a picture. It is drawn as SVG, so it stays sharp when printed and needs no canvas.
export function QrCode({ value, label, size = 128, logo }: { value: string; label: string; size?: number; logo?: string }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    void QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: logo ? 'H' : 'M' }).then((svg) => {
      if (current) setSrc(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`)
    })
    return () => {
      current = false
    }
  }, [value, logo])

  if (!src) return <Skeleton style={{ width: size, height: size }} />
  const qr = <img src={src} alt={label} width={size} height={size} className="print-exact bg-white" />
  if (!logo) return qr
  // The middle is covered by a logo on a black tile; level H still reads with it in place
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      {qr}
      <img
        src={logo}
        alt=""
        className="print-exact absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[8%] border-2 border-white bg-black object-contain p-[2%]"
        style={{ width: size * 0.3, height: size * 0.3 }}
      />
    </span>
  )
}
