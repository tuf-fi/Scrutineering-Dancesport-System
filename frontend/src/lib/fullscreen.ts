// Full screen across browsers: Safari before 16.4 has only the webkit-prefixed calls
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void }

const doc = () => document as WebkitDocument

export const isFullscreen = (): boolean => Boolean(doc().fullscreenElement ?? doc().webkitFullscreenElement)

export const FULLSCREEN_EVENTS = ['fullscreenchange', 'webkitfullscreenchange'] as const

// Resolves false when the browser refuses or has no full screen at all
export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (isFullscreen()) {
      if (doc().exitFullscreen) await doc().exitFullscreen()
      else doc().webkitExitFullscreen?.()
      return true
    }
    const root = document.documentElement as WebkitElement
    if (root.requestFullscreen) await root.requestFullscreen()
    else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen()
    else return false
    return true
  } catch {
    return false
  }
}
