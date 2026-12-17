import { useLayoutEffect, useState } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery.ts'
import { cn } from '../../lib/cn.ts'

// The columns that give the largest digits in the box; three mono digits are about 2.2em wide with padding
function fit(count: number, width: number, height: number, gap: number) {
  let best = { cols: 1, size: 0 }
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols)
    const size = Math.min((width - gap * (cols - 1)) / cols / 2.2, (height - gap * (rows - 1)) / rows / 1.3)
    if (size > best.size) best = { cols, size }
  }
  return best
}

// Back numbers as large as the space allows; on phones they are a plain scrolling grid
export function FitNumbers({ numbers, label, className, compact = false }: { numbers: number[]; label: string; className?: string; compact?: boolean }) {
  const wide = useMediaQuery('(min-width: 768px)')
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const [box, setBox] = useState({ width: 0, height: 0, gap: 0 })

  useLayoutEffect(() => {
    if (!list || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setBox({ width: list.clientWidth, height: list.clientHeight, gap: parseFloat(getComputedStyle(list).columnGap) || 0 }))
    observer.observe(list)
    return () => observer.disconnect()
  }, [list])

  const best = wide && box.width > 0 && box.height > 0 ? fit(numbers.length, box.width, box.height, box.gap) : undefined

  return (
    <div className={cn('relative md:flex-1', compact ? 'md:min-h-[8vmin]' : 'md:min-h-[14vmin]', className)}>
      <ul
        ref={setList}
        aria-label={label}
        style={best && { gridTemplateColumns: `repeat(${best.cols}, minmax(0, 1fr))`, fontSize: best.size }}
        className="grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-[max(1vmin,0.5rem)] text-[1.23rem] md:absolute md:inset-0"
      >
        {numbers.map((n) => (
          <li key={n} className="grid place-items-center rounded-[1vmin] bg-white/[0.06] py-[0.7rem] font-mono font-semibold leading-none tabular-nums text-white md:py-0">
            {String(n).padStart(3, '0')}
          </li>
        ))}
      </ul>
    </div>
  )
}
