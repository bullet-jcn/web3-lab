import type { Metadata } from 'next'
import { MarketTicker } from '@/components/portfolio/MarketTicker'
import { MarketChart } from '@/components/portfolio/MarketChart'

export const metadata: Metadata = { title: 'ETH/USDT 行情' }

export default function MarketsPage() {
  return (
    <section aria-labelledby="market-title" className="mx-auto max-w-4xl">
      <h1 id="market-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">市场行情</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">公开现货行情，无需连接钱包。</p>
      <MarketTicker />
      <MarketChart />
      <p className="mt-4 text-xs leading-6 text-muted-foreground">
        最新价为 Binance 最近一笔成交的单价，仅供参考。链上兑换需单独报价，测试网资产不计入真实估值。
      </p>
    </section>
  )
}
