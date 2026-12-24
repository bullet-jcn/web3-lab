import type { MarketSymbol } from './marketConfig'

export type Ticker = {
  price: number
  changePercent: number
  high: number
  low: number
  volume: number
  updatedAt: number
}

function decimal(value: unknown) {
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : NaN
}

// 两个接口都是当前交易对的滚动 24h 统计。只用窗口结束时间比较新旧，不能拿推送时间 E 混比。
// 这里的 number 仅用于行情展示，不参与资产记账或兑换金额计算。
export function parseTicker(raw: unknown, source: 'snapshot' | 'stream', symbol: MarketSymbol): Ticker | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const stream = source === 'stream'
  if (stream ? data.e !== '24hrTicker' || data.s !== symbol : data.symbol !== symbol) return null

  const price = decimal(stream ? data.c : data.lastPrice)
  const changePercent = decimal(stream ? data.P : data.priceChangePercent)
  const high = decimal(stream ? data.h : data.highPrice)
  const low = decimal(stream ? data.l : data.lowPrice)
  const volume = decimal(stream ? data.v : data.volume)
  const updatedAt = stream ? data.C : data.closeTime
  if (typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt) || updatedAt <= 0
    || ![price, changePercent, high, low, volume].every(Number.isFinite)
    || low <= 0 || price < low || price > high || volume < 0) return null

  return { price, changePercent, high, low, volume, updatedAt }
}

export async function fetchTicker(symbol: MarketSymbol, signal: AbortSignal) {
  const response = await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${symbol}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    cache: 'no-store',
    credentials: 'omit',
  })
  if (!response.ok) throw new Error('行情快照请求失败')
  const ticker = parseTicker(await response.json(), 'snapshot', symbol)
  if (!ticker) throw new Error('行情快照无效')
  return ticker
}

// 单次订阅只传递完整行情。坏消息不续期，持续收不到有效数据由 Hook 统一处理。
export function subscribeTicker(symbol: MarketSymbol, onTicker: (ticker: Ticker) => void, onDisconnect: () => void) {
  const socket = new WebSocket(`wss://data-stream.binance.vision/ws/${symbol.toLowerCase()}@ticker`)
  socket.onmessage = ({ data }) => {
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      return
    }
    const ticker = parseTicker(payload, 'stream', symbol)
    if (ticker) onTicker(ticker)
  }
  socket.onclose = socket.onerror = onDisconnect
  return () => {
    socket.onmessage = socket.onclose = socket.onerror = null
    socket.close()
  }
}
