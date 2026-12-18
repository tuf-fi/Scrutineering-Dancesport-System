import QRCode from 'qrcode'

const SIZE = 1024
// The logo tile covers 24% of the width; level H still reads with it in place
const TILE = 0.24

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load the logo'))
    img.src = src
  })

// A QR code as a PNG with the logo on a black tile in the middle, ready to send or print
export async function qrPng(value: string, logo: string): Promise<Blob> {
  const canvas = document.createElement('canvas')
  await QRCode.toCanvas(canvas, value, { width: SIZE, margin: 2, errorCorrectionLevel: 'H' })
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not draw the code')

  const image = await load(logo)
  const tile = SIZE * TILE
  const x = (SIZE - tile) / 2
  const border = tile * 0.06
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.roundRect(x - border, x - border, tile + border * 2, tile + border * 2, tile * 0.1)
  ctx.fill()
  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.roundRect(x, x, tile, tile, tile * 0.08)
  ctx.fill()

  const pad = tile * 0.06
  const fit = Math.min((tile - pad * 2) / image.width, (tile - pad * 2) / image.height)
  const w = image.width * fit
  const h = image.height * fit
  ctx.drawImage(image, (SIZE - w) / 2, (SIZE - h) / 2, w, h)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the image'))), 'image/png'))
}
