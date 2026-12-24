export const MARKETS = {
  ETHUSDT: { base: 'ETH', icon: 'Ξ' },
  BTCUSDT: { base: 'BTC', icon: '₿' },
} as const

export type MarketSymbol = keyof typeof MARKETS

// 同一份周期定义用于时间对齐、缺口检测和图表范围，切换周期后不能继续按一分钟判断。
export const INTERVAL_MINUTES = { '1m': 1, '5m': 5, '15m': 15, '1h': 60 } as const
export type MarketInterval = keyof typeof INTERVAL_MINUTES

export function intervalMs(interval: MarketInterval) {
  return INTERVAL_MINUTES[interval] * 60_000
}
