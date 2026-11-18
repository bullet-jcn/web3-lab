import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRight, History, Info } from 'lucide-react'

export const metadata: Metadata = { title: '交易记录' }

export default function PortfolioActivityPage() {
  return (
    <section aria-labelledby="activity-title" className="space-y-7">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Activity</p>
        <h1 id="activity-title" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">交易记录</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">关注已提交的交易，以及它们最终发生了什么。</p>
      </div>
      <div className="rounded-3xl border bg-card px-6 py-16 text-center sm:py-24">
        <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-muted"><History aria-hidden="true" className="size-7" /></span>
        <h2 className="mt-6 text-xl font-semibold tracking-tight">交易记录视图尚未开放</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">当前请在钱包工作台追踪进行中的转账，或使用交易 Hash 在对应网络的区块浏览器核对结果。</p>
        <Link href="/" className="mt-7 inline-flex items-center gap-2 rounded-xl border bg-background px-5 py-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
          打开钱包工作台 <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <div className="flex items-start gap-3 rounded-2xl bg-muted/60 p-5">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="text-xs leading-6 text-muted-foreground">新版记录范围将限定为本应用提交的交易，不等同于这个钱包在所有网站、设备和网络上的完整交易历史。</p>
      </div>
    </section>
  )
}
