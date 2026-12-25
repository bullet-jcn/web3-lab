'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { MARKETS, type MarketSymbol } from '@/lib/marketConfig'
import { MarketTicker } from './MarketTicker'
import { MarketChart } from './MarketChart'

const symbols = Object.keys(MARKETS) as MarketSymbol[]

export function MarketView() {
  const [symbol, setSymbol] = useState<MarketSymbol>('ETHUSDT')
  const { base, icon } = MARKETS[symbol]

  return (
    <>
      <section aria-label={`${base}/USDT 现货行情`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl border bg-card p-5 tabular-nums sm:p-7">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-foreground text-xl text-background">{icon}</span>
          <div>
            <div className="relative">
              <select aria-label="交易对" value={symbol} onChange={event => setSymbol(event.target.value as MarketSymbol)}
                className="h-11 cursor-pointer appearance-none rounded-md bg-card pr-7 text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring">
                {symbols.map(pair => <option key={pair} value={pair}>{MARKETS[pair].base} / USDT</option>)}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-1 size-4 -translate-y-1/2" />
            </div>
            <p className="text-xs text-muted-foreground">Binance 现货</p>
          </div>
        </div>
        {/* 换币时立即清除旧摘要。周期由下方图表管理，切周期不会重连 24h 行情。 */}
        <MarketTicker key={symbol} symbol={symbol} />
      </section>
      <MarketChart symbol={symbol} />
    </>
  )
}
