import { intervalMs, type MarketInterval, type MarketSymbol } from './marketConfig'

export const KLINE_LIMIT = 60

export type Candle = {
  openTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  tradeCount: number
  // REST 快照没有收盘标记和推送时间。缺少标记时不能假设末根已经收盘。
  closed?: boolean
  eventTime?: number
}

export type LiveCandle = Candle & { closed: boolean; eventTime: number }

function decimal(value: unknown) {
  return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN
}

// Binance 按位置返回字段。业务层统一保留毫秒，OHLC 仅用于展示，不用于交易计算。
function parseCandle(row: unknown, duration: number): Candle {
  if (!Array.isArray(row)) throw new Error('K 线格式异常')
  const [openTime, o, h, l, c, v, closeTime, , tradeCount] = row
  const [open, high, low, close, volume] = [o, h, l, c, v].map(decimal)
  if (!Number.isSafeInteger(openTime) || openTime <= 0 || openTime % duration !== 0
    || closeTime !== openTime + duration - 1 || !Number.isFinite(new Date(closeTime).getTime())
    || !Number.isSafeInteger(tradeCount) || tradeCount < 0
    || ![open, high, low, close, volume].every(Number.isFinite)
    || low <= 0 || low > Math.min(open, close) || high < Math.max(open, close)) {
    throw new Error('K 线数据异常')
  }
  return { openTime, open, high, low, close, volume, tradeCount }
}

// 不能把缺根、重复或乱序的快照画成连续走势。
export function parseKlines(raw: unknown, interval: MarketInterval): Candle[] {
  if (!Array.isArray(raw)) throw new Error('K 线格式异常')
  if (raw.length === 0) return []
  if (raw.length !== KLINE_LIMIT) throw new Error('K 线数据不完整')
  const duration = intervalMs(interval)
  const candles = raw.map(row => parseCandle(row, duration))
  if (candles.some((bar, i) => i > 0 && bar.openTime - candles[i - 1].openTime !== duration)) {
    throw new Error('K 线时间不连续')
  }
  return candles
}

export async function fetchKlines(symbol: MarketSymbol, interval: MarketInterval, signal: AbortSignal) {
  const response = await fetch(
    `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${KLINE_LIMIT}`,
    { signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]), cache: 'no-store', credentials: 'omit' },
  )
  if (!response.ok) throw new Error('无法获取 K 线')
  return parseKlines(await response.json(), interval)
}

// 快照可能比推送晚到。按开盘时间和累计成交笔数判断进度，不能按价格大小判断新旧。
export function mergeSnapshot(cached: Candle[] = [], snapshot: Candle[]) {
  const last = cached.at(-1)
  if (!last) return snapshot
  const end = snapshot.at(-1)
  if (!end || end.openTime < last.openTime) throw new Error('快照未覆盖当前行情')
  if (end.openTime === last.openTime) {
    if (last.closed || last.tradeCount >= end.tradeCount) return cached
  } else {
    const previous = snapshot.find(bar => bar.openTime === last.openTime)
    if (previous && previous.tradeCount < last.tradeCount) throw new Error('快照成交记录不完整')
  }
  return snapshot
}

// 推送是整根 K 线，替换时无需累加成交量。上一根未确认收盘就跨到下一根，必须重新取快照。
export function mergePush(candles: Candle[], next: LiveCandle, interval: MarketInterval): Candle[] | 'gap' | 'ignore' {
  const last = candles.at(-1)
  if (!last) return 'gap'
  if (next.openTime < last.openTime) return 'ignore'
  if (next.openTime === last.openTime) {
    if (last.closed || next.tradeCount < last.tradeCount
      || next.eventTime <= (last.eventTime ?? 0)) return 'ignore'
    return [...candles.slice(0, -1), next]
  }
  if (!last.closed || next.openTime !== last.openTime + intervalMs(interval)) return 'gap'
  return [...candles.slice(1), next]
}

// 将币对、周期和时间不匹配的消息拦在入口，坏消息不能维持「实时」状态。
export function parseKlineEvent(message: string, symbol: MarketSymbol, interval: MarketInterval): LiveCandle | null {
  try {
    const { e, s, E, k } = JSON.parse(message)
    if (e !== 'kline' || s !== symbol || k?.s !== s || k.i !== interval
      || !Number.isSafeInteger(E) || typeof k.x !== 'boolean') return null
    const bar = parseCandle([k.t, k.o, k.h, k.l, k.c, k.v, k.T, k.q, k.n], intervalMs(interval))
    if (E < bar.openTime || E > k.T + 10_000 || (k.x && E < k.T)) return null
    return { ...bar, closed: k.x, eventTime: E }
  } catch {
    return null
  }
}
