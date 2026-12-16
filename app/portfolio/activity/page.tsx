import type { Metadata } from 'next'
import { PortfolioActivity } from '@/components/portfolio/PortfolioActivity'

export const metadata: Metadata = { title: '交易记录' }

export default function ActivityPage() {
  return (
    <section aria-labelledby="activity-title" className="mx-auto max-w-4xl">
      <h1 id="activity-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">交易记录</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">查看当前账户的近期转入和转出，包含从其他钱包发起的转账。</p>
      <PortfolioActivity />
    </section>
  )
}
