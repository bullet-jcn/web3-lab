import type { ReactNode } from 'react'
import Link from 'next/link'
import { Command, ShieldCheck } from 'lucide-react'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { PortfolioNav } from './PortfolioNav'
import { PortfolioWalletEntry } from './PortfolioWalletEntry'

function Brand() {
  return (
    <Link href="/portfolio" aria-label="Bullet Portfolio 首页" className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
        <Command aria-hidden="true" className="size-5" />
      </span>
      <span className="hidden min-[360px]:block">
        <span className="block text-base font-semibold tracking-tight">Bullet<span className="text-emerald-600 dark:text-emerald-400">.</span></span>
        <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Portfolio</span>
      </span>
    </Link>
  )
}

export function PortfolioShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#portfolio-content" className="sr-only z-50 rounded-lg bg-foreground px-4 py-3 text-background focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        跳至主要内容
      </a>

      <aside aria-label="工作区侧栏" className="hidden border-r bg-card/50 px-5 py-7 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="px-2"><Brand /></div>
        <div className="mt-7"><PortfolioNav /></div>
        <div className="mt-auto pt-10">
          <p className="text-xs leading-6 text-muted-foreground">外部钱包 · 非托管<br />收发仅限测试网</p>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="border-b px-5 py-5 sm:px-8 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="lg:hidden"><Brand /></div>
            <div className="hidden lg:block">
              <p className="text-sm font-medium">资产工作区</p>
              <p className="mt-1 text-xs text-muted-foreground">Ethereum Sepolia · Base Sepolia</p>
            </div>
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
              <PortfolioWalletEntry />
              <ThemeToggle />
            </div>
          </div>
          <div className="mt-5 lg:hidden"><PortfolioNav /></div>
        </header>

        <main id="portfolio-content" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-8 outline-none sm:px-8 sm:py-10 lg:px-10">
          {children}
        </main>

        <footer className="mx-5 flex flex-wrap items-center justify-between gap-3 border-t py-5 text-[11px] text-muted-foreground sm:mx-8 lg:mx-10">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck aria-hidden="true" className="size-3.5" /> 非托管 · 测试资产不代表真实资金</span>
          <div className="flex gap-4"><Link href="/risk-disclosure" className="rounded-md hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">风险披露</Link><Link href="/support" className="rounded-md hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">支持</Link></div>
        </footer>
      </div>
    </div>
  )
}
