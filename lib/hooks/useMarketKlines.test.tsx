import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MarketInterval, MarketSymbol } from '@/lib/marketConfig'
import { useMarketKlines } from './useMarketKlines'

function marketPage(client: QueryClient, symbol: MarketSymbol = 'ETHUSDT', interval: MarketInterval = '1m') {
  return renderHook(() => useMarketKlines(symbol, interval), {
    wrapper: ({ children }: { children: ReactNode }) =>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
}

const minute = Date.UTC(2026, 0, 1)
const snapshot = (end = minute) => Response.json(Array.from({ length: 60 }, (_, i) => {
  const t = end - (59 - i) * 60_000
  return [t, '3000', '3020', '2990', '3000', '20', t + 59_999, '60000', 10]
}))

class Socket {
  static latest: Socket
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  close = vi.fn()
  constructor() { Socket.latest = this }

  push(t: number, close: number, n = 15, E = Date.now()) {
    const k = { s: 'ETHUSDT', i: '1m', t, T: t + 59_999, o: '3000', h: '3020', l: '2990', c: String(close), v: '25', n, x: false }
    this.onmessage?.({ data: JSON.stringify({ e: 'kline', s: k.s, k, E }) })
  }
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', Socket)
  vi.spyOn(Date, 'now').mockReturnValue(minute + 5000)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('离开行情页时取消在途的历史请求', () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() => new Promise(() => {}))
  vi.stubGlobal('fetch', fetch)
  const page = marketPage(new QueryClient())
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe('https://data-api.binance.vision/api/v3/klines?symbol=ETHUSDT&interval=1m&limit=60')
  expect(options?.signal?.aborted).toBe(false)
  page.unmount()
  expect(options?.signal?.aborted).toBe(true)
})

it('刚离开就返回行情页时复用快照，主动刷新才再次请求', async () => {
  const fetch = vi.fn(async () => Response.json([]))
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient()
  const first = marketPage(client)
  await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
  first.unmount()
  const second = marketPage(client)
  expect(second.result.current.data).toEqual([])
  expect(fetch).toHaveBeenCalledOnce()
  await second.result.current.refetch()
  expect(fetch).toHaveBeenCalledTimes(2)
  second.unmount()
  client.clear()
})

it('推送先到时暂存本分钟最新帧，HTTP 完成后合并，切走再回来读取同一份缓存', async () => {
  const pending = Promise.withResolvers<Response>()
  const fetch = vi.fn(() => pending.promise)
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient()
  const first = marketPage(client)
  const socket = Socket.latest
  act(() => {
    socket.push(minute, 3005, 12, minute + 2000)
    socket.push(minute, 3010)
  })
  expect(first.result.current.streamStatus).toBe('recovering')
  pending.resolve(snapshot())
  await waitFor(() => expect(first.result.current.data?.at(-1)?.close).toBe(3010))
  expect(first.result.current.streamStatus).toBe('live')
  first.unmount()
  expect(socket.close).toHaveBeenCalledOnce()
  const second = marketPage(client)
  expect(second.result.current.data?.at(-1)?.close).toBe(3010)
  expect(second.result.current.streamStatus).toBe('snapshot')
  expect(fetch).toHaveBeenCalledOnce()
  second.unmount()
  client.clear()
})

it('手动刷新过程中继续接收推送，旧 HTTP 响应不能让价格从 3010 退回 3000', async () => {
  const pending = Promise.withResolvers<Response>()
  const fetch = vi.fn().mockResolvedValueOnce(snapshot()).mockReturnValueOnce(pending.promise)
  vi.stubGlobal('fetch', fetch)
  const page = marketPage(new QueryClient())
  await waitFor(() => expect(page.result.current.isSuccess).toBe(true))
  act(() => {
    page.result.current.retry()
    Socket.latest.push(minute, 3010)
  })
  await waitFor(() => expect(page.result.current.data?.at(-1)?.close).toBe(3010))
  pending.resolve(snapshot())
  await waitFor(() => expect(page.result.current.isFetching).toBe(false))
  expect(page.result.current.data?.at(-1)?.close).toBe(3010)
})

it('断线后等待首帧并重新拉取 60 根，补齐期间不会用单根推送跨过缺失分钟', async () => {
  const pending = Promise.withResolvers<Response>()
  const fetch = vi.fn().mockResolvedValueOnce(snapshot()).mockReturnValueOnce(pending.promise)
  vi.stubGlobal('fetch', fetch)
  const page = marketPage(new QueryClient())
  await waitFor(() => expect(page.result.current.isSuccess).toBe(true))
  const old = Socket.latest
  act(() => old.push(minute, 3010))
  await waitFor(() => expect(page.result.current.streamStatus).toBe('live'))
  act(() => old.onclose?.())
  expect(page.result.current.streamStatus).toBe('interrupted')
  const next = minute + 4 * 60_000
  vi.mocked(Date.now).mockReturnValue(next + 5000)
  act(() => page.result.current.retry())
  expect(old.onmessage).toBeNull()
  act(() => Socket.latest.push(next, 3007))
  expect(page.result.current.streamStatus).toBe('recovering')
  expect(page.result.current.data?.at(-1)?.openTime).toBe(minute)
  const recovered = await snapshot(next).json()
  recovered[55][8] = 18
  pending.resolve(Response.json(recovered))
  await waitFor(() => expect(page.result.current.data?.at(-1)?.close).toBe(3007))
  expect(page.result.current.data?.[58].openTime).toBe(next - 60_000)
  expect(page.result.current.streamStatus).toBe('live')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('推送停滞会重连，晚到的旧连接回调和离页后的定时器不能改写缓存', async () => {
  const fetch = vi.fn(async () => snapshot())
  vi.stubGlobal('fetch', fetch)
  const page = marketPage(new QueryClient())
  await waitFor(() => expect(page.result.current.isSuccess).toBe(true))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const first = Socket.latest
  const oldMessage = first.onmessage
  act(() => first.push(minute, 3010))
  act(() => vi.advanceTimersByTime(10_000))
  expect(page.result.current.streamStatus).toBe('interrupted')
  expect(first.close).toHaveBeenCalledOnce()
  act(() => vi.advanceTimersByTime(1600))
  const second = Socket.latest
  expect(second).not.toBe(first)
  first.onmessage = oldMessage
  act(() => first.push(minute, 3015, 18, minute + 6000))
  expect(page.result.current.streamStatus).toBe('interrupted')
  page.unmount()
  vi.advanceTimersByTime(60_000)
  expect(second.close).toHaveBeenCalledOnce()
  expect(Socket.latest).toBe(second)
})

it('补齐快照仍有缺口时保留原图，继续推送不触发请求风暴，手动重试合并最新一帧', async () => {
  const next = minute + 3 * 60_000
  const fetch = vi.fn().mockResolvedValueOnce(snapshot()).mockResolvedValueOnce(snapshot()).mockResolvedValueOnce(snapshot(next))
  vi.stubGlobal('fetch', fetch)
  const page = marketPage(new QueryClient())
  await waitFor(() => expect(page.result.current.isSuccess).toBe(true))
  vi.mocked(Date.now).mockReturnValue(next + 5000)
  act(() => Socket.latest.push(next, 3010))
  await waitFor(() => expect(page.result.current.streamStatus).toBe('failed'))
  act(() => Socket.latest.push(next, 3012, 16, next + 6000))
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(page.result.current.data?.at(-1)?.openTime).toBe(minute)
  act(() => page.result.current.retry())
  await waitFor(() => expect(page.result.current.data?.at(-1)?.close).toBe(3012))
  expect(page.result.current.streamStatus).toBe('live')
})

it('快速从 ETH 切换到 BTC 再切回，已取消的 HTTP 和旧订阅回调都不能改写新缓存', async () => {
  const slow = Promise.withResolvers<Response>()
  const btc = (await snapshot().json()).map((row: unknown[]) =>
    [row[0], '90000', '90020', '89990', '90000', ...row.slice(5)])
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockReturnValueOnce(slow.promise)
    .mockResolvedValueOnce(Response.json(btc))
    .mockResolvedValueOnce(snapshot())
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient()
  const eth = marketPage(client)
  const oldSocket = Socket.latest
  const oldHandler = oldSocket.onmessage
  eth.unmount()
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(oldSocket.close).toHaveBeenCalledOnce()
  const bitcoin = marketPage(client, 'BTCUSDT')
  await waitFor(() => expect(bitcoin.result.current.data?.at(-1)?.close).toBe(90000))
  act(() => Socket.latest.push(minute, 3019))
  expect(bitcoin.result.current.streamStatus).toBe('snapshot')
  bitcoin.unmount()

  const again = marketPage(client)
  expect(again.result.current.data).toBeUndefined()
  await waitFor(() => expect(again.result.current.data?.at(-1)?.close).toBe(3000))
  act(() => Socket.latest.push(minute, 3010))
  await waitFor(() => expect(again.result.current.data?.at(-1)?.close).toBe(3010))
  await act(async () => {
    oldSocket.onmessage = oldHandler
    oldSocket.push(minute, 3019, 90, minute + 6000)
    slow.resolve(Response.json(btc))
  })
  expect(client.getQueryData(['market-klines', 'binance', 'ETHUSDT', '1m', 60])).toEqual(again.result.current.data)
  expect(again.result.current.data?.at(-1)?.close).toBe(3010)
  expect(fetch).toHaveBeenCalledTimes(3)
  again.unmount()
  client.clear()
})
