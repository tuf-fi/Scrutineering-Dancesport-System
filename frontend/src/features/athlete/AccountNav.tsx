import { ArrowLeft, type LucideIcon } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router'
import { useScrollActive } from '../../hooks/useScrollActive.ts'
import { cn } from '../../lib/cn.ts'

export type NavSection = { to: string; label: string; icon: LucideIcon; end?: boolean }
export type NavGroup = { label: string; items: NavSection[] }

// The black sidebar of an account (athlete, coach, team): a strip of tabs on phones, fixed under the navbar from laptop width
export function AccountNav({ groups }: { groups: NavGroup[] }) {
  const { pathname } = useLocation()
  // The strip and the sidebar can scroll, so the current page is scrolled into view after a reload
  const navRef = useScrollActive<HTMLElement>(pathname)
  return (
    <nav ref={navRef} aria-label="Account" className="no-scrollbar fixed inset-x-0 top-[var(--nav-h)] z-20 flex gap-1 overflow-x-auto bg-black px-3 py-2 sm:px-7 lg:inset-x-auto lg:left-0 lg:px-0 lg:fixed lg:bottom-0 lg:left-0 lg:top-[var(--nav-h)] lg:z-20 lg:w-60 lg:flex-col lg:overflow-y-auto lg:rounded-none lg:p-4">
      {/* The site's links are not in the navbar on an account page; this is the way back */}
      <Link
        to="/"
        className="group flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-small font-semibold text-white/65 transition-colors hover:text-white lg:mb-4 lg:border-b lg:border-white/10 lg:rounded-none lg:px-4 lg:pb-4 lg:pt-2"
      >
        <ArrowLeft aria-hidden className="size-4 transition-colors group-hover:text-gold-400" strokeWidth={1.75} />
        Back to home
      </Link>
      {groups.map((group) => (
        <div key={group.label} role="group" aria-label={group.label} className="flex gap-1 lg:flex-col lg:pb-5">
          <p aria-hidden className="hidden px-4 pb-2 font-mono text-xs uppercase tracking-wide text-white/40 lg:block">
            {group.label}
          </p>
          {group.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex shrink-0 items-center gap-3 whitespace-nowrap rounded-md px-3.5 py-2 text-small font-semibold transition-colors lg:border-l-2 lg:px-4 lg:py-3',
                  isActive ? 'bg-white/10 text-white lg:border-gold-400' : 'text-white/65 hover:bg-white/5 hover:text-white lg:border-transparent',
                )
              }
            >
              <Icon aria-hidden className="hidden size-4 lg:block" strokeWidth={1.75} />
              {label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}
