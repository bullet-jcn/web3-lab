'use client'

import { useEffect, useRef, useState } from 'react'
import { CandlestickSeries, createChart, type IChartApi, type ISeriesApi, type Time, type UTCTimestamp } from 'lightweight-charts'
import { useTheme } from 'next-themes'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMarketKlines } from '@/lib/hooks/useMarketKlines'
import type { Candle } from '@/lib/marketKlines'

const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
})
const price = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// 图表用 UTC 秒定位，只有显示文字时才转为 UTC+8，避免给原始时间戳重复加时差。
function formatTime(seconds: Time) {
  return typeof seconds === 'number' ? time.format(seconds * 1000) : ''
}

function chartTime(bar: Candle) {
  return (bar.openTime / 1000) as UTCTimestamp
}

function chartBar(bar: Candle) {
  return { time: chartTime(bar), open: bar.open, high: bar.high, low: bar.low, close: bar.close }
}

function CandlePlot({ candles }: { candles: Candle[] }) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const series = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const rendered = useRef<Candle[]>([])
  const { resolvedTheme } = useTheme()
  const [cursor, setCursor] = useState<number | null>(null)
  const selectedIndex = candles.findIndex(bar => bar.openTime === cursor)
  const index = selectedIndex < 0 ? candles.length - 1 : selectedIndex
  const current = candles[index]

  // 图表实例只跟随容器挂载。十字光标、主题和快照变化都不重建 Canvas。
  useEffect(() => {
    const instance = createChart(container.current!, {
      autoSize: true,
      layout: { attributionLogo: false, background: { color: 'transparent' } },
      handleScale: false,
      handleScroll: false,
      rightPriceScale: { borderVisible: false },
      localization: { timeFormatter: formatTime },
      timeScale: {
        timeVisible: true, secondsVisible: false, borderVisible: false,
        lockVisibleTimeRangeOnResize: true, tickMarkFormatter: formatTime,
      },
    })
    chart.current = instance
    series.current = instance.addSeries(CandlestickSeries, {
      upColor: '#059669', wickUpColor: '#059669', downColor: '#e84964', wickDownColor: '#e84964',
      borderVisible: false, priceLineVisible: false, lastValueVisible: false,
    })
    instance.subscribeCrosshairMove(event => {
      setCursor(typeof event.time === 'number' ? event.time * 1000 : null)
    })
    return () => {
      instance.remove()
      chart.current = null
      series.current = null
      rendered.current = []
    }
  }, [])

  useEffect(() => {
    const dark = resolvedTheme === 'dark'
    chart.current?.applyOptions({
      layout: { textColor: dark ? '#b4b4bd' : '#62626b' },
      grid: { vertLines: { visible: false }, horzLines: { color: dark ? '#2e2e31' : '#eeeeef' } },
    })
  }, [resolvedTheme])

  useEffect(() => {
    // Query 会复用未变化的对象。只有末根变化时局部更新，跨分钟裁掉最早一根时才重设窗口。
    const previous = rendered.current
    const last = candles[candles.length - 1]
    if (previous.at(-1)?.openTime === last.openTime && candles.slice(0, -1).every((bar, i) => bar === previous[i])) {
      series.current?.update(chartBar(last))
    } else {
      series.current?.setData(candles.map(chartBar))
      chart.current?.timeScale().fitContent()
    }
    rendered.current = candles
  }, [candles])

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:flex sm:flex-wrap">
        <time className="col-span-2 font-medium text-foreground" dateTime={new Date(current.openTime).toISOString()}>
          {time.format(current.openTime)} UTC+8
        </time>
        <span>开 {price.format(current.open)}</span><span>高 {price.format(current.high)}</span>
        <span>低 {price.format(current.low)}</span><span>收 {price.format(current.close)}</span>
      </div>
      <div ref={container} className="mt-2 h-60 focus-visible:outline-2 focus-visible:outline-ring sm:h-80"
        role="slider" tabIndex={0} aria-label="按分钟查看 ETH 价格"
        aria-valuemin={1} aria-valuemax={candles.length} aria-valuenow={index + 1}
        aria-valuetext={`${time.format(current.openTime)} 开 ${current.open} 高 ${current.high} 低 ${current.low} 收 ${current.close}`}
        onKeyDown={event => {
          const keys: Record<string, number> = {
            ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1,
            Home: 0, End: candles.length - 1,
          }
          if (!(event.key in keys)) return
          event.preventDefault()
          const next = candles[keys[event.key]]
          if (!next || !series.current) return
          setCursor(next.openTime)
          chart.current?.setCrosshairPosition(next.close, chartTime(next), series.current)
        }} />
    </>
  )
}

export function MarketChart() {
  const { data = [], dataUpdatedAt, isError, isFetching, isPaused, streamStatus, retry } = useMarketKlines()
  const last = data.at(-1)
  const waiting = isFetching || isPaused
  const labels = {
    snapshot: '历史快照', live: 'K 线实时更新', interrupted: '更新中断，正在重连',
    recovering: '正在补齐行情', failed: '补齐失败，保留上次行情',
  }
  const label = isPaused ? '离线，保留上次行情'
    : isError && (streamStatus === 'snapshot' || streamStatus === 'live') ? '刷新失败，保留上次快照' : labels[streamStatus]
  const forming = last && (last.closed === undefined ? last.openTime + 60_000 > dataUpdatedAt : !last.closed)
  const refresh = last && streamStatus !== 'interrupted' && streamStatus !== 'failed'
  return (
    <section aria-labelledby="chart-heading" className="mt-5 rounded-2xl border bg-card p-5 tabular-nums sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="chart-heading" className="text-lg font-semibold tracking-tight">近 1 小时走势</h2>
        <span className="text-xs text-muted-foreground">每根 1 分钟 · USDT</span>
      </div>
      {last ? <CandlePlot candles={data} /> : (
        <p role="status" className="grid h-60 place-items-center text-sm text-muted-foreground sm:h-80">
          {isPaused ? '网络已断开，等待恢复' : isFetching ? '正在获取 K 线…' : isError ? 'K 线暂不可用' : '暂无 K 线数据'}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {last && <p className="text-xs leading-5 text-muted-foreground" role="status">
          {label} · {time.format(last.eventTime ?? dataUpdatedAt)} UTC+8
          {forming && ' · 末根未收盘'}
        </p>}
        <Button variant="outline" className="ml-auto min-h-11 px-3" disabled={waiting} onClick={retry}>
          <RefreshCw aria-hidden="true" />{isPaused ? '等待网络' : isFetching ? '读取中…' : refresh ? '刷新快照' : '重试'}
        </Button>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        <a className="underline underline-offset-2" href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">
          TradingView Lightweight Charts™
        </a> · Copyright (с) 2025 TradingView, Inc.
      </p>
    </section>
  )
}
