import { expect, it } from 'vitest'
import { mergePush, mergeSnapshot, parseKlineEvent, parseKlines } from './marketKlines'

const start = Date.UTC(2026, 0, 1, 1)
const rows = Array.from({ length: 60 }, (_, i) => {
  const time = start + i * 60_000
  return [time, '3000', '3015', '2995', '3005', '128.50', time + 59_999, '386000', 326, '65', '195600', '0']
})

it('保留毫秒时间和成交笔数，区分 ETH 成交量与 USDT 成交额', () => {
  const candles = parseKlines(rows, '1m')
  expect(candles).toHaveLength(60)
  expect(candles[0]).toEqual({
    openTime: start, open: 3000, high: 3015, low: 2995, close: 3005, volume: 128.5, tradeCount: 326,
  })
  expect(candles.at(-1)?.openTime).toBe(start + 59 * 60_000)
})

it('区分没有成交数据与不完整的快照', () => {
  expect(parseKlines([], '1m')).toEqual([])
  expect(() => parseKlines(rows.slice(1), '1m')).toThrow()
  expect(() => parseKlines({ code: -1 }, '1m')).toThrow()
})

it('拒绝连续但超出 JavaScript 日期范围的时间戳，避免图表格式化时间时抛错', () => {
  const invalid = rows.map((row, i) => {
    const t = 8_640_000_000_000_000 + i * 60_000
    return [t, ...row.slice(1, 6), t + 59_999, ...row.slice(7)]
  })
  expect(() => parseKlines(invalid, '1m')).toThrow()
})

it('拒绝时间缺口、重复分钟与倒序', () => {
  expect(() => parseKlines([...rows.slice(0, 59), rows[58]], '1m')).toThrow()
  expect(() => parseKlines([...rows].reverse(), '1m')).toThrow()
  const next = start + 60 * 60_000
  expect(() => parseKlines([...rows.slice(0, 59), [next, '1', '1', '1', '1', '0', next + 59_999, '0', 0]], '1m')).toThrow()
})

it.each([
  [0, start / 1000], [1, ''], [2, '3001'], [3, '3006'], [4, '3000oops'], [5, '-1'], [6, start], [8, 3.5],
] as const)('拒绝不合法的字段 %i', (index, value) => {
  const invalid = [...rows[0]]
  invalid[index] = value
  expect(() => parseKlines([invalid, ...rows.slice(1)], '1m')).toThrow()
})

const history = parseKlines(rows, '1m')
const last = history[59]
const current = { ...last, tradeCount: 330, close: 3010, closed: false, eventTime: last.openTime + 5000 }

it('同一分钟按成交进度更新，价格可以下跌，迟到的快照和推送不能覆盖进度', () => {
  const live = [...history.slice(0, -1), current]
  expect(mergeSnapshot(live, history)).toBe(live)
  expect(mergeSnapshot(live, [...live.slice(0, -1), { ...last, tradeCount: 340 }]).at(-1)?.close).toBe(3005)
  expect(mergePush(live, current, '1m')).toBe('ignore')
  expect(mergePush(live, { ...current, eventTime: current.eventTime + 1, tradeCount: 320 }, '1m')).toBe('ignore')
  expect(() => mergeSnapshot(live, [])).toThrow()
})

it('只允许已收盘的末根接上下一分钟，滚动后仍有 60 根，旧帧不能重新打开收盘线', () => {
  const closed = { ...current, closed: true, eventTime: last.openTime + 60_000 }
  const bars = [...history.slice(0, -1), closed]
  const next = { ...current, openTime: last.openTime + 60_000, eventTime: closed.eventTime + 2000 }
  expect(mergePush(history, next, '1m')).toBe('gap')
  expect(mergePush(bars, next, '1m')).toEqual([...bars.slice(1), next])
  expect(mergePush(bars, { ...current, eventTime: closed.eventTime + 1 }, '1m')).toBe('ignore')
  expect(mergePush(bars, { ...next, openTime: next.openTime + 60_000 }, '1m')).toBe('gap')
  expect(() => mergeSnapshot(bars, [...history.slice(1), next])).toThrow()
})

it('解析 Binance 分钟推送，过滤错误交易对、周期、时间、价格和收盘标记', () => {
  const k = { s: 'ETHUSDT', t: last.openTime, T: last.openTime + 59_999, i: '1m', x: false,
    o: '3000', h: '3015', l: '2995', c: '3010', v: '128.5', n: 330 }
  const frame = { e: 'kline', s: k.s, E: current.eventTime, k }
  expect(parseKlineEvent(JSON.stringify(frame), 'ETHUSDT', '1m')).toEqual(current)
  expect(parseKlineEvent('bad json', 'ETHUSDT', '1m')).toBeNull()
  for (const change of [{ s: 'BTCUSDT' }, { i: '5m' }, { x: 'false' }, { x: true }, { c: '3100' }, { t: k.t / 1000 }]) {
    expect(parseKlineEvent(JSON.stringify({ ...frame, k: { ...k, ...change } }), 'ETHUSDT', '1m')).toBeNull()
  }
})

it.each([['5m', 300_000], ['15m', 900_000], ['1h', 3_600_000]] as const)(
  '%s 按实际周期校验快照与推送，收盘后只接收紧邻的下一根', (interval, duration) => {
    const raw = rows.map((row, i) => {
      const t = start + duration * i
      return [t, ...row.slice(1, 6), t + duration - 1, ...row.slice(7)]
    })
    const bars = parseKlines(raw, interval)
    expect(() => parseKlines(raw, '1m')).toThrow()
    const t = start + duration * 60
    const k = { s: 'BTCUSDT', i: interval, t, T: t + duration - 1, o: '90000', h: '90010', l: '89950',
      c: '90001', v: '3', n: 15, x: false }
    const frame = JSON.stringify({ e: 'kline', s: k.s, E: t + 1000, k })
    expect(parseKlineEvent(frame, 'ETHUSDT', interval)).toBeNull()
    expect(parseKlineEvent(frame, 'BTCUSDT', '1m')).toBeNull()
    const next = parseKlineEvent(frame, 'BTCUSDT', interval)!
    expect(next.close).toBe(90001)
    expect(mergePush(bars, next, interval)).toBe('gap')
    bars[59].closed = true
    expect(mergePush(bars, next, interval)).toEqual([...bars.slice(1), next])
    expect(mergePush(bars, { ...next, openTime: t + duration }, interval)).toBe('gap')
  },
)
