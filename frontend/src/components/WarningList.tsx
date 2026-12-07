import { TriangleAlert } from 'lucide-react'
import { cn } from '../lib/cn.ts'

// What the entry rules flag about an entry, under a label so it reads as a problem and not as fine print
export function WarningList({ warnings, className }: { warnings: string[]; className?: string }) {
  if (warnings.length === 0) return null
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <h4 className="flex items-center gap-1.5 font-mono text-xs font-medium uppercase text-danger">
        <TriangleAlert aria-hidden className="size-3.5" />
        {warnings.length === 1 ? 'Warning' : `${warnings.length} warnings`}
      </h4>
      <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-neutral-700 marker:text-danger">
        {warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </div>
  )
}
