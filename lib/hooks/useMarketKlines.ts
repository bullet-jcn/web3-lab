import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { MarketInterval, MarketSymbol } from '@/lib/marketConfig'
import {
  fetchKlines, KLINE_LIMIT, mergePush, mergeSnapshot, parseKlineEvent,
  type Candle, type LiveCandle,
} from '@/lib/marketKlines'

function klineKey(symbol: MarketSymbol, interval: MarketInterval) {
  return ['market-klines', 'binance', symbol, interval, KLINE_LIMIT] as const
}

const STALE_MS = 10_000
type StreamStatus = 'snapshot' | 'live' | 'interrupted' | 'recovering' | 'failed'

export function useMarketKlines(symbol: MarketSymbol, interval: MarketInterval) {
  const client = useQueryClient()
  const [status, setStatus] = useState<StreamStatus>('snapshot')
  const retry = useRef<() => void>(undefined)
  const query = useQuery({
    queryKey: klineKey(symbol, interval),
    queryFn: async ({ signal, queryKey }) => {
      const snapshot = await fetchKlines(symbol, interval, signal)
      // 等响应回来再读缓存。请求发出后，WebSocket 可能已经推进了末根。
      return mergeSnapshot(client.getQueryData<Candle[]>(queryKey), snapshot)
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
  })
  const { refetch } = query

  useEffect(() => {
    // 每轮订阅捕获自己的缓存键，旧请求即使晚到也不能覆盖新交易对或新周期。
    const key = klineKey(symbol, interval)
    let stop: () => void
    let failures = 0

    function connect(reconnecting: boolean) {
      let socket: WebSocket | undefined
      let stopped = false
      let timer: ReturnType<typeof setTimeout>
      let lastEvent = 0
      let needsSnapshot = reconnecting
      let syncing = false
      let retryAfter = 0
      let pending: LiveCandle[] = []

      stop = () => {
        stopped = true
        clearTimeout(timer)
        if (socket) {
          socket.onmessage = socket.onerror = socket.onclose = null
          socket.close()
        }
      }

      function disconnect() {
        if (stopped) return
        stop()
        setStatus('interrupted')
        const delay = Math.min(30_000, 1000 * 2 ** failures + Math.random() * 500)
        failures++
        timer = setTimeout(() => connect(true), delay)
      }

      // 只把连续的 60 根写回同一个 Query，导航回来也能读到上次推送的价格。
      function apply(updates: LiveCandle[]) {
        const cached = client.getQueryData<Candle[]>(key)
        let candles = cached ?? []
        for (const bar of updates) {
          const next = mergePush(candles, bar, interval)
          if (next === 'gap') return false
          if (next !== 'ignore') candles = next
        }
        if (candles !== cached && candles.length) client.setQueryData(key, candles)
        if (candles.at(-1)?.eventTime === lastEvent) setStatus('live')
        else if (needsSnapshot) setStatus('snapshot')
        return true
      }

      // 首次加载复用在途请求。断线后即使只过去几秒，也要重新核对上一根的收盘结果。
      async function recover() {
        syncing = true
        setStatus('recovering')
        const result = await refetch({ cancelRefetch: false })
        if (stopped) return
        syncing = false
        if (result.isError || !apply(pending)) {
          retryAfter = Date.now() + STALE_MS
          setStatus('failed')
          return
        }
        needsSnapshot = false
        pending = []
      }

      timer = setTimeout(disconnect, STALE_MS)
      try {
        socket = new WebSocket(`wss://data-stream.binance.vision/ws/${symbol.toLowerCase()}@kline_${interval}`)
        socket.onerror = socket.onclose = disconnect
        socket.onmessage = ({ data }) => {
          if (stopped) return
          const bar = parseKlineEvent(data, symbol, interval)
          if (!bar || bar.eventTime <= lastEvent || Math.abs(Date.now() - bar.eventTime) > STALE_MS) return
          lastEvent = bar.eventTime
          failures = 0
          clearTimeout(timer)
          timer = setTimeout(disconnect, STALE_MS)
          if (!needsSnapshot && apply([bar])) return
          needsSnapshot = true
          // 只暂存当前 K 线最新帧和上一根的收盘帧，慢请求期间不堆积消息。
          if (pending.at(-1)?.openTime === bar.openTime) {
            if (mergePush(pending, bar, interval) === 'ignore') return
            pending.pop()
          }
          pending = [...pending.slice(-1), bar]
          if (!syncing && Date.now() >= retryAfter) void recover()
        }
      } catch {
        disconnect()
      }

      retry.current = () => {
        if (stopped) {
          stop()
          connect(true)
        } else if (needsSnapshot && !syncing) {
          void recover()
          return
        }
        void refetch({ cancelRefetch: false })
      }
    }

    connect(false)
    return () => stop()
  }, [client, refetch, symbol, interval])

  return { ...query, streamStatus: status, retry: () => retry.current?.() }
}
