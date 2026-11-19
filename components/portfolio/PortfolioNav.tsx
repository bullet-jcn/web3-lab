'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Send } from 'lucide-react'
import { cn } from '@/lib/utils'

export function PortfolioNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="主要导航" className="flex gap-2 lg:flex-col">
      {[{ href: '/portfolio', label: '总览', icon: LayoutDashboard }, { href: '/portfolio/send', label: '发送 ETH', icon: Send }].map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} className={cn('inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring', pathname === href ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}>
        <Icon aria-hidden="true" className="size-4" />{label}
      </Link>)}
    </nav>
  )
}
