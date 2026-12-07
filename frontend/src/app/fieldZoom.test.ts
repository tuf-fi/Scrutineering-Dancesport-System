import { afterEach, describe, expect, it } from 'vitest'
import { stopFieldZoom } from './fieldZoom.ts'

const VIEWPORT = 'width=device-width, initial-scale=1.0'

function page() {
  document.head.innerHTML = `<meta name="viewport" content="${VIEWPORT}">`
  return () => document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content
}

describe('stopping the zoom into a tapped field', () => {
  afterEach(() => {
    document.head.innerHTML = ''
  })

  it('stops it on an iPhone and on an iPad that says it is a Mac, once', () => {
    const content = page()
    stopFieldZoom({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 })
    stopFieldZoom({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 })
    expect(content()).toBe(`${VIEWPORT}, maximum-scale=1`)

    const ipad = page()
    stopFieldZoom({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })
    expect(ipad()).toBe(`${VIEWPORT}, maximum-scale=1`)
  })

  it('leaves Android and laptops alone, so pinching to zoom still works there', () => {
    const content = page()
    stopFieldZoom({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', platform: 'Linux armv8l', maxTouchPoints: 5 })
    stopFieldZoom({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })
    stopFieldZoom({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', maxTouchPoints: 0 })
    expect(content()).toBe(VIEWPORT)
  })
})
