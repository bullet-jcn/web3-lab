import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CircleHelp, History, Wallet } from 'lucide-react'
import { SEPOLIA_USDC_ASSET } from '@/lib/assetRegistry'

// A layout's title template only applies to child route segments, not its own page.
export const metadata: Metadata = { title: { absolute: '资产总览 | Bullet Portfolio' } }

const supportedAssets = [
  { symbol: 'ETH', name: 'Ethereum', mark: 'Ξ', color: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300' },
  { symbol: SEPOLIA_USDC_ASSET.symbol, name: SEPOLIA_USDC_ASSET.name, mark: '$', color: 'bg-blue-500/10 text-blue-600 dark:text-blue-300' },
]

export default function PortfolioOverviewPage() {
  return (
    <div className="space-y-7">
      <section aria-labelledby="overview-title" className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Your workspace</p>
          <h1 id="overview-title" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">资产总览</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">先了解资产所在的网络，再决定下一步操作。</p>
        </div>
        <Link href="/portfolio/send" className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm font-medium text-background transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          发送资产 <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section aria-labelledby="balance-title" className="relative overflow-hidden rounded-3xl border bg-card p-6 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-emerald-500/8 blur-3xl" />
          <div className="relative">
            <div className="flex items-center justify-between gap-3">
              <h2 id="balance-title" className="text-sm font-medium text-muted-foreground">资产余额</h2>
              <span className="rounded-full border px-2.5 py-1 text-[10px] text-muted-foreground">尚未读取</span>
            </div>
            <p className="mt-6 text-6xl font-medium tracking-tight" aria-label="余额尚未读取">—</p>
            <p className="mt-4 max-w-md text-sm leading-6 text-muted-foreground">新版资产视图尚未开放。当前可在钱包工作台连接账户，查看余额并进行操作。</p>
            <Link href="/" className="mt-7 inline-flex items-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              <Wallet aria-hidden="true" className="size-4" /> 打开钱包工作台 <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </section>

        <section aria-labelledby="account-title" className="rounded-3xl border bg-card p-6 sm:p-7">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-muted"><Wallet aria-hidden="true" className="size-5" /></span>
          <h2 id="account-title" className="mt-5 text-lg font-semibold tracking-tight">从你的钱包开始</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">钱包负责保管密钥与确认签名，Bullet 帮你组织资产与交易信息。</p>
          <div className="mt-6 flex items-start gap-3 border-t pt-5">
            <ArrowDownLeft aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="text-xs leading-5 text-muted-foreground">还没有测试资产？先核对收款地址与 Sepolia 网络，再通过外部钱包接收测试币。</p>
          </div>
        </section>
      </div>

      <section aria-labelledby="assets-title" className="overflow-hidden rounded-3xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-6 py-5">
          <h2 id="assets-title" className="text-base font-semibold">支持的资产</h2>
          <span className="text-xs text-muted-foreground">Sepolia · 支持范围，不代表当前持仓</span>
        </div>
        <ul className="divide-y">
          {supportedAssets.map((asset) => (
            <li key={asset.symbol} className="flex items-center gap-3 px-6 py-5 sm:gap-4">
              <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-full text-xl font-semibold ${asset.color}`}>{asset.mark}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{asset.symbol}</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{asset.name}</p>
              </div>
              <span className="hidden rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground sm:inline">Sepolia</span>
              <div className="min-w-20 text-right">
                <p className="font-mono text-sm" aria-label={`${asset.symbol} 余额尚未读取`}>—</p>
                <p className="mt-1 text-[10px] text-muted-foreground">余额未读取</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="recent-title" className="rounded-3xl border bg-card p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="recent-title" className="text-base font-semibold">近期操作</h2>
          <Link href="/portfolio/activity" className="inline-flex items-center gap-1 rounded-md text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">查看记录 <ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>
        </div>
        <div className="flex flex-col items-center py-9 text-center">
          <History aria-hidden="true" className="size-6 text-muted-foreground/65" />
          <p className="mt-4 text-sm font-medium">交易记录视图尚未开放</p>
          <p className="mt-2 max-w-sm text-xs leading-5 text-muted-foreground">交易结果请以钱包或区块浏览器为准。这里不会把未读取的数据显示为零笔交易。</p>
        </div>
      </section>

      <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground"><CircleHelp aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" /> 本工作区使用 Sepolia 测试环境，不展示测试资产的美元估值。</p>
    </div>
  )
}
