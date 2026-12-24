import { useEffect, useRef, useState } from 'react'
import type { MarketSymbol } from '@/lib/marketConfig'
import { fetchTicker, subscribeTicker, type Ticker } from '@/lib/marketTicker'

const STALE_MS = 10_000
type TickerState = {
  ticker: Ticker | null
  status: 'loading' | 'snapshot' | 'live' | 'interrupted' | 'unavailable'
}

// 订阅只属于当前行情页。重连保留最后有效值，离开页面则释放整轮请求和定时器。
export function useMarketTicker(symbol: MarketSymbol) {
  const [state, setState] = useState<TickerState>({ ticker: null, status: 'loading' })
  const retry = useRef<() => void>(undefined)

  useEffect(() => {
    let ticker: Ticker | null = null
    let request: AbortController | undefined
    let failures = 0
    let live = false
    let stopStream: (() => void) | undefined

    // 自动重连不打断仍在途的快照。即使推送通道不可用，用户也能看到带时间的参考价。
    async function loadSnapshot() {
      if (request) return
      const controller = new AbortController()
      request = controller
      try {
        const snapshot = await fetchTicker(symbol, controller.signal)
        if (controller.signal.aborted || snapshot.updatedAt > Date.now() + STALE_MS) return
        if (ticker && snapshot.updatedAt <= ticker.updatedAt) return
        ticker = snapshot
        setState({ ticker, status: live ? 'live' : failures ? 'interrupted' : 'snapshot' })
      } catch {
        // 快照失败时仍给实时通道一次机会，连接失败或超时后再显示错误。
      } finally {
        if (request === controller) request = undefined
      }
    }

    function connect() {
      stopStream?.()
      void loadSnapshot()
      let unsubscribe: (() => void) | undefined
      let timer: ReturnType<typeof setTimeout>
      let closed = false

      stopStream = () => {
        closed = true
        clearTimeout(timer)
        unsubscribe?.()
        unsubscribe = undefined
      }

      // error、close 和超时可能先后到达。每轮只安排一次重连，手动重试也复用同一入口。
      function disconnect() {
        if (closed) return
        stopStream?.()
        live = false
        setState({ ticker, status: ticker ? 'interrupted' : 'unavailable' })
        const delay = Math.min(30_000, 1000 * 2 ** failures + Math.random() * 500)
        failures++
        timer = setTimeout(connect, delay)
      }

      timer = setTimeout(disconnect, STALE_MS)
      try {
        unsubscribe = subscribeTicker(symbol, next => {
          if (closed || Math.abs(Date.now() - next.updatedAt) > STALE_MS) return
          if (ticker && (next.updatedAt < ticker.updatedAt || (live && next.updatedAt === ticker.updatedAt))) return
          // 价格不变也可能是有效更新，只有新的统计窗口才能持续延长连接有效期。
          ticker = next
          live = true
          failures = 0
          clearTimeout(timer)
          timer = setTimeout(disconnect, STALE_MS)
          setState({ ticker, status: 'live' })
        }, disconnect)
      } catch {
        disconnect()
      }
    }

    retry.current = () => {
      request?.abort()
      request = undefined
      connect()
    }
    connect()
    return () => {
      retry.current = undefined
      request?.abort()
      stopStream?.()
    }
  }, [symbol])

  return { ...state, retry: () => retry.current?.() }
}
