'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChartCandlestick, History, LayoutDashboard, Send } from 'lucide-react'
import { cn } from '@/lib/utils'

const links = [
  { href: '/portfolio', label: '总览', icon: LayoutDashboard },
  { href: '/portfolio/markets', label: '行情', icon: ChartCandlestick },
  { href: '/portfolio/send', label: '发送资产', icon: Send },
  { href: '/portfolio/activity', label: '交易记录', icon: History },
]

export function PortfolioNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="主要导航" className="flex gap-1 lg:flex-col lg:gap-2">
      {links.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}
          className={cn('inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-1 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-4 lg:flex-auto lg:justify-start',
            pathname === href ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}>
          <Icon aria-hidden="true" className="hidden size-4 min-[440px]:block" />{label}
        </Link>
      ))}
    </nav>
  )
}
