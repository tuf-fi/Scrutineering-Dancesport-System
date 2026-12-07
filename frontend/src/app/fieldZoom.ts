// iPhone and iPad Safari zoom into a field when it is tapped and stay zoomed. A maximum scale of 1 stops that zoom, and
// Safari still lets people pinch to zoom. Android would block pinching with it, so it is set on Apple devices only.
export function stopFieldZoom(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints' | 'platform'> = navigator, doc: Document = document) {
  // An iPad asks for the desktop site and says it is a Mac, but a Mac has no touch screen
  const apple = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  const meta = doc.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (!apple || !meta || meta.content.includes('maximum-scale')) return
  meta.content = `${meta.content}, maximum-scale=1`
}
