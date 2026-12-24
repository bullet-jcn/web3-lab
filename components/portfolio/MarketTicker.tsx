'use client'

import { useMarketTicker } from '@/lib/hooks/useMarketTicker'
import { Button } from '@/components/ui/button'
import { MARKETS, type MarketSymbol } from '@/lib/marketConfig'
import { cn } from '@/lib/utils'

const number = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percent = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2, maximumFractionDigits: 3, signDisplay: 'exceptZero',
})
const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
})
const labels = {
  loading: '正在获取行情',
  snapshot: '行情快照',
  live: '实时更新',
  interrupted: '更新中断',
  unavailable: '行情暂不可用',
}

export function MarketTicker({ symbol }: { symbol: MarketSymbol }) {
  const { ticker, status, retry } = useMarketTicker(symbol)
  const offline = status === 'interrupted' || status === 'unavailable'

  return (
    <>
      <p role="status" className={cn('flex items-center gap-2 text-sm text-muted-foreground',
        status === 'live' && 'text-emerald-700 dark:text-emerald-400',
        offline && 'text-amber-700 dark:text-amber-400')}>
        <span aria-hidden="true" className="size-2 rounded-full bg-current" />{labels[status]}
      </p>
      {ticker && (
        <div className="w-full">
          <div className="mt-5 flex w-full flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">最新成交价</p>
              <p className="mt-1 text-sm"><strong className="text-3xl font-semibold tracking-tight sm:text-4xl">{number.format(ticker.price)}</strong> USDT</p>
            </div>
            <p className="text-xs leading-6 text-muted-foreground">
              {offline ? '最后更新' : '更新于'} <time dateTime={new Date(ticker.updatedAt).toISOString()}>{time.format(ticker.updatedAt)} UTC+8</time>
            </p>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-5 border-t pt-5 text-xs text-muted-foreground sm:grid-cols-4 [&_dd]:mt-1 [&_dd]:break-all [&_dd]:text-base [&_dd]:font-medium">
            <div>
              <dt>24h 涨跌幅</dt>
              <dd className={cn(ticker.changePercent > 0 && 'text-emerald-700 dark:text-emerald-400',
                ticker.changePercent < 0 && 'text-rose-700 dark:text-rose-400')}>
                {percent.format(ticker.changePercent)}%
              </dd>
            </div>
            <div><dt>24h 最高 (USDT)</dt><dd className="text-foreground">{number.format(ticker.high)}</dd></div>
            <div><dt>24h 最低 (USDT)</dt><dd className="text-foreground">{number.format(ticker.low)}</dd></div>
            <div><dt>24h 成交量 ({MARKETS[symbol].base})</dt><dd className="text-foreground">{number.format(ticker.volume)}</dd></div>
          </dl>
        </div>
      )}
      {offline && (
        <div className="mt-5 flex w-full flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">{ticker ? '价格可能已过期，正在尝试恢复实时更新。' : '未能获取行情，正在自动重试。'}</p>
          <Button variant="outline" className="min-h-11 px-4" onClick={retry}>重试</Button>
        </div>
      )}
    </>
  )
}
