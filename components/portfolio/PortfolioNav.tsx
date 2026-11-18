'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowUpRight, History, LayoutDashboard } from 'lucide-react'
import { cn } from '@/lib/utils'

const destinations = [
  { href: '/portfolio', label: '总览', caption: 'Overview', icon: LayoutDashboard },
  { href: '/portfolio/send', label: '发送', caption: 'Send', icon: ArrowUpRight },
  { href: '/portfolio/activity', label: '交易记录', caption: 'Activity', icon: History },
] as const

export function PortfolioNav({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname()

  return (
    <nav aria-label="主要导航" className={cn('grid gap-1.5', compact && 'grid-cols-3 gap-2')}>
      {destinations.map(({ href, label, caption, icon: Icon }) => {
        const active = href === '/portfolio'
          ? pathname === href
          : pathname === href || pathname.startsWith(`${href}/`)

        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              active
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              compact && 'justify-center gap-2 px-2 py-2.5',
            )}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate font-medium">{label}</span>
            {!compact && <span className="ml-auto text-[10px] tracking-wide opacity-55">{caption}</span>}
          </Link>
        )
      })}
    </nav>
  )
}
