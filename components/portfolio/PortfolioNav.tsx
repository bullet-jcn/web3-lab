import Link from 'next/link'
import { LayoutDashboard } from 'lucide-react'

export function PortfolioNav() {
  return (
    <nav aria-label="主要导航">
      <Link href="/portfolio" aria-current="page" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm font-medium text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:flex">
        <LayoutDashboard aria-hidden="true" className="size-4" />总览
      </Link>
    </nav>
  )
}
