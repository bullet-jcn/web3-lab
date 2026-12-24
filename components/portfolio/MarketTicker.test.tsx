import { StrictMode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MarketTicker } from './MarketTicker'

const now = Date.parse('2026-01-01T02:00:00Z')
const snapshot = {
  symbol: 'ETHUSDT', lastPrice: '3000.00', highPrice: '3100.00', lowPrice: '2900.00',
  priceChangePercent: '1.25', volume: '142345.67', closeTime: now,
}
const push = {
  e: '24hrTicker', s: 'ETHUSDT', c: '3005', h: '3100', l: '2900',
  P: '-0.123', v: '142350.32', C: now + 1000,
}

class Socket {
  static instances: Socket[] = []
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  close = vi.fn()

  constructor() { Socket.instances.push(this) }

  sendFrame(data: unknown) {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) })
  }
}

const request = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  Socket.instances = []
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('fetch', request.mockReset().mockImplementation(async () => Response.json(snapshot)))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('先展示快照，收到正确交易对的完整推送后才标记实时', async () => {
  render(<MarketTicker symbol="ETHUSDT" />)
  expect(screen.getByRole('status')).toHaveTextContent('正在获取行情')
  await act(async () => {})
  expect(screen.getByText('3,000.00')).toBeVisible()
  expect(screen.getByText('+1.25%')).toBeVisible()
  expect(screen.getByText('142,345.67')).toBeVisible()
  expect(screen.getByText('10:00:00 UTC+8')).toBeVisible()
  const socket = Socket.instances[0]
  act(() => {
    socket.sendFrame('bad json')
    socket.sendFrame({ ...push, s: 'BTCUSDT' })
    socket.sendFrame({ ...push, c: '3001oops' })
    socket.sendFrame({ ...push, h: '2900' })
    socket.sendFrame({ ...push, C: now + 60_000 })
  })
  expect(screen.getByRole('status')).toHaveTextContent('行情快照')
  act(() => socket.sendFrame(push))
  expect(screen.getByRole('status')).toHaveTextContent('实时更新')
  expect(screen.getByText('3,005.00')).toBeVisible()
  expect(screen.getByText('-0.123%')).toBeVisible()
  expect(screen.getByText('142,350.32')).toBeVisible()
})

it('晚到的快照和乱序推送不会导致行情倒退', async () => {
  const pending = Promise.withResolvers<Response>()
  request.mockReturnValueOnce(pending.promise)
  render(<MarketTicker symbol="ETHUSDT" />)
  act(() => Socket.instances[0].sendFrame(push))
  await act(async () => pending.resolve(Response.json(snapshot)))
  act(() => Socket.instances[0].sendFrame({ ...push, c: '2999', C: now }))
  expect(screen.getByText('3,005.00')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('实时更新')
})

it('相同价格的新窗口会续期，重复旧窗口不会掩盖停滞，重连保留原值', async () => {
  render(<MarketTicker symbol="ETHUSDT" />)
  const socket = Socket.instances[0]
  act(() => socket.sendFrame(push))
  act(() => {
    vi.advanceTimersByTime(8000)
    socket.sendFrame({ ...push, C: Date.now() })
    vi.advanceTimersByTime(8000)
    socket.sendFrame({ ...push, C: now + 8000 })
  })
  expect(screen.getByRole('status')).toHaveTextContent('实时更新')
  await act(async () => vi.advanceTimersByTime(2000))
  expect(screen.getByRole('status')).toHaveTextContent('更新中断')
  expect(screen.getByText('3,005.00')).toBeVisible()
  expect(socket.close).toHaveBeenCalledOnce()
  await act(async () => vi.advanceTimersByTime(1500))
  const next = Socket.instances[1]
  act(() => next.sendFrame(push))
  expect(screen.getByRole('status')).toHaveTextContent('更新中断')
  act(() => next.sendFrame({ ...push, C: Date.now(), c: '3008' }))
  expect(screen.getByText('3,008.00')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('实时更新')
})

it('断线重连不会反复取消慢快照，也不会把快照当成实时行情', async () => {
  const pending = Promise.withResolvers<Response>()
  request.mockReturnValueOnce(pending.promise)
  render(<MarketTicker symbol="ETHUSDT" />)
  act(() => {
    Socket.instances[0].onclose?.()
    vi.advanceTimersByTime(1500)
  })
  expect(Socket.instances).toHaveLength(2)
  expect(request).toHaveBeenCalledOnce()
  await act(async () => pending.resolve(Response.json(snapshot)))
  expect(screen.getByText('3,000.00')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('更新中断')
})

it('快照无效时仍可通过实时订阅恢复', async () => {
  request.mockResolvedValueOnce(Response.json({ ...snapshot, symbol: 'BTCUSDT' }))
  render(<MarketTicker symbol="ETHUSDT" />)
  await act(async () => {})
  expect(screen.queryByText('3,000.00')).toBeNull()
  act(() => Socket.instances[0].sendFrame(push))
  expect(screen.getByRole('status')).toHaveTextContent('实时更新')
})

it('首次获取失败不显示零，手动重试取消旧重连任务，快照本身不能恢复实时标识', async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 503 }))
  render(<MarketTicker symbol="ETHUSDT" />)
  const socket = Socket.instances[0]
  const lateMessage = socket.onmessage
  const lateClose = socket.onclose
  await act(async () => {
    socket.onerror?.()
    lateClose?.()
  })
  expect(screen.getByRole('status')).toHaveTextContent('行情暂不可用')
  expect(screen.queryByText('0.00')).toBeNull()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '重试' })) })
  act(() => {
    lateMessage?.({ data: JSON.stringify(push) })
    vi.advanceTimersByTime(2000)
  })
  expect(Socket.instances).toHaveLength(2)
  expect(screen.getByText('3,000.00')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('更新中断')
  act(() => Socket.instances[1].sendFrame(push))
  expect(screen.getByRole('status')).toHaveTextContent('实时更新')
})

it('Strict Mode 和页面卸载会清理请求、旧订阅和重连定时器', async () => {
  const { unmount } = render(<StrictMode><MarketTicker symbol="ETHUSDT" /></StrictMode>)
  const [old, current] = Socket.instances
  expect(old.close).toHaveBeenCalledOnce()
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(current.close).not.toHaveBeenCalled()
  act(() => current.onclose?.())
  unmount()
  expect(current.close).toHaveBeenCalledOnce()
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(Socket.instances).toHaveLength(2)
})
