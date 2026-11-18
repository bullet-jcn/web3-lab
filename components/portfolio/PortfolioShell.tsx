import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CircleDot, Command, ExternalLink, ShieldCheck } from 'lucide-react'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { PortfolioNav } from './PortfolioNav'

function Brand() {
  return (
    <Link href="/portfolio" aria-label="Bullet Portfolio 首页" className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
        <Command aria-hidden="true" className="size-5" />
      </span>
      <span>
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
        <div className="mt-11 rounded-2xl border bg-background p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Workspace</p>
          <p className="mt-2 text-sm font-medium">个人资产工作区</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">资产始终由你的外部钱包掌控。</p>
        </div>
        <div className="mt-7"><PortfolioNav /></div>
        <div className="mt-auto space-y-5 pt-10">
          <div className="rounded-2xl bg-muted/65 p-4">
            <ShieldCheck aria-hidden="true" className="size-5 text-emerald-700 dark:text-emerald-400" />
            <p className="mt-3 text-sm font-medium">每笔操作，由你确认</p>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">发送前核对账户、网络、收款人和金额。</p>
          </div>
          <Link href="/" className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            现有钱包工作台 <ExternalLink aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="border-b px-5 py-5 sm:px-8 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="lg:hidden"><Brand /></div>
            <div className="hidden lg:block">
              <p className="text-sm font-medium">资产工作区</p>
              <p className="mt-1 text-xs text-muted-foreground">查看资产，核对操作，追踪结果。</p>
            </div>
            <div className="ml-auto flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-2.5 py-1.5 text-[11px] font-medium">
                <CircleDot aria-hidden="true" className="size-3 text-emerald-600 dark:text-emerald-400" />
                Sepolia 测试环境
              </span>
              <ThemeToggle />
            </div>
          </div>
          <div className="mt-5 lg:hidden"><PortfolioNav compact /></div>
        </header>

        <main id="portfolio-content" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-8 outline-none sm:px-8 sm:py-10 lg:px-10">
          {children}
        </main>

        <footer className="mx-5 flex flex-wrap items-center justify-between gap-3 border-t py-5 text-[11px] text-muted-foreground sm:mx-8 lg:mx-10">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck aria-hidden="true" className="size-3.5" /> 非托管 · 测试资产不代表真实资金</span>
          <Link href="/risk-disclosure" className="inline-flex items-center gap-1 rounded-md hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            风险与使用说明 <ArrowUpRight aria-hidden="true" className="size-3" />
          </Link>
        </footer>
      </div>
    </div>
  )
}
