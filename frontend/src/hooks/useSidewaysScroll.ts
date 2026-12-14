import { useEffect, useState } from 'react'

// Says whether a table is wider than its box, and where to hold its first `lead` columns while it scrolls
export function useSidewaysScroll(lead: number) {
  const [box, attach] = useState<HTMLDivElement | null>(null)
  const [state, setState] = useState('')

  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      if (box.scrollWidth <= box.clientWidth + 1) return setState('')
      let width = 0
      const lefts = [...box.querySelectorAll<HTMLElement>('thead th')].slice(0, lead).map((th) => {
        const at = width
        width += th.offsetWidth
        return at
      })
      // Columns that would cover most of a small screen are left to scroll
      setState(width <= box.clientWidth * 0.6 ? lefts.join() : 'scroll')
    }
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    if (box.firstElementChild) observer.observe(box.firstElementChild)
    return () => observer.disconnect()
  }, [box, lead])

  return { attach, overflows: state !== '', lefts: state && state !== 'scroll' ? state.split(',').map(Number) : null }
}
