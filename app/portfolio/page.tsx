import type { Metadata } from 'next'
import { PortfolioBalances } from '@/components/portfolio/PortfolioBalances'

// A layout's title template does not apply to its own route segment's page.
export const metadata: Metadata = { title: { absolute: '资产总览 | Bullet Portfolio' } }

export default function PortfolioOverviewPage() {
  return (
    <section aria-labelledby="overview-title" className="mx-auto max-w-4xl">
      <h1 id="overview-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">资产总览</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">查看两个测试网的余额。收发仅支持 Ethereum Sepolia。</p>
      <PortfolioBalances />
    </section>
  )
}
