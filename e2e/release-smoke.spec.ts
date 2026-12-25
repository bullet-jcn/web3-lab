import { expect, test } from '@playwright/test'

test.describe('release smoke', () => {
  test('does not expose the retired copilot endpoint', async ({ request }) => {
    const response = await request.post('/api/risk-copilot', { data: { findings: [] } })
    expect(response.status()).toBe(404)
  })

  test('serves a non-cacheable liveness response with request evidence', async ({ request }) => {
    const response = await request.get('/api/health/live')

    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe('no-store')
    expect(response.headers()['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
    await expect(response.json()).resolves.toEqual({ status: 'alive' })
  })

  test('renders the non-custodial product shell and an explicit wallet boundary', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveURL(/\/portfolio$/)
    await expect(page).toHaveTitle(/Bullet Portfolio/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('资产总览')
    await expect(page.getByText('非托管 · 测试资产不代表真实资金')).toBeVisible()

    await page.getByRole('button', { name: '连接钱包', exact: true }).click()

    const selector = page.getByRole('dialog', { name: '连接钱包', exact: true })
    await expect(selector).toBeVisible()
    await expect(selector.getByText('连接用于访问所选账户。签名和转账仍需在钱包中另行确认。')).toBeVisible()
    await expect(selector.getByRole('button', { name: /连接 浏览器扩展钱包/ })).toBeVisible()
  })

  test('opens a public market snapshot and receives a live price without connecting a wallet', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 })
    const start = Date.now()
    const minute = Math.floor(start / 60_000) * 60_000
    const candles = Array.from({ length: 60 }, (_, i) => {
      const t = minute - (59 - i) * 60_000
      return [t, '3000', '3100', '2900', String(3000 + i), '120', t + 59_999, '360000', 15, '60', '180000', '0']
    })
    await page.route('https://data-api.binance.vision/api/v3/klines?*', route => route.fulfill({ json: candles }))
    await page.route('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=ETHUSDT', route =>
      route.fulfill({ json: {
        symbol: 'ETHUSDT', lastPrice: '3000', priceChangePercent: '1.25', highPrice: '3100',
        lowPrice: '2900', volume: '120000', closeTime: start,
      } }))
    const connected = Promise.withResolvers<() => void>()
    const kline = Promise.withResolvers<() => void>()
    await page.routeWebSocket('wss://data-stream.binance.vision/ws/ethusdt@kline_1m', socket => {
      kline.resolve(() => socket.send(JSON.stringify({
        e: 'kline', s: 'ETHUSDT', E: start,
        k: { s: 'ETHUSDT', i: '1m', t: minute, T: minute + 59_999, x: false,
          o: '3000', h: '3100', l: '2900', c: '3062', n: 17, v: '125' },
      })))
    })
    await page.routeWebSocket('wss://data-stream.binance.vision/ws/ethusdt@ticker', socket => {
      connected.resolve(() => socket.send(JSON.stringify({
        e: '24hrTicker', s: 'ETHUSDT', c: '3005', P: '1.5', h: '3100', l: '2900', v: '120001', C: Date.now(),
      })))
    })
    await page.goto('/portfolio')
    await page.getByRole('link', { name: '行情' }).click()
    await expect(page.getByText('行情快照')).toBeVisible()
    await expect(page.getByText('3,000.00', { exact: true })).toBeVisible()
    const push = await connected.promise
    push()
    await expect(page.getByText('实时更新')).toBeVisible()
    await expect(page.getByText('3,005.00', { exact: true })).toBeVisible()
    const chart = page.getByRole('slider', { name: '按分钟查看 ETH 价格' })
    await expect(chart.locator('canvas').first()).toBeVisible()
    await expect(page.getByText('收 3,059.00')).toBeVisible()
    await chart.press('ArrowLeft')
    await expect(page.getByText('收 3,058.00')).toBeVisible()
    await chart.press('Home')
    await expect(page.getByText('收 3,000.00')).toBeVisible()
    await chart.hover()
    await expect(chart).toHaveAttribute('aria-valuenow', /^(2|3|4)\d$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

    // 刷新失败仍保留已验证的图表，不能把缺失的时段补为零或影响实时摘要。
    await page.route('https://data-api.binance.vision/api/v3/klines?*', route =>
      route.fulfill({ json: candles.slice(1) }))
    await page.getByRole('button', { name: '刷新快照' }).click()
    await expect(page.getByText(/刷新失败，保留上次快照/)).toBeVisible()
    await expect(chart.locator('canvas').first()).toBeVisible()
    await expect(page.getByText('实时更新')).toBeVisible()

    // 键盘正在查看历史分钟时，实时更新不应强制把光标挪回最右端。
    await chart.press('Home')
    const pushCandle = await kline.promise
    pushCandle()
    await expect(page.getByText(/K 线实时更新/)).toBeVisible()
    await expect(page.getByText('收 3,000.00')).toBeVisible()
    await chart.press('End')
    await expect(page.getByText('收 3,062.00')).toBeVisible()
    await expect(page.getByText('3,005.00', { exact: true })).toBeVisible()
  })

  test('keeps the ticker on period changes and isolates candles by pair and period', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 })
    const streams: string[] = []
    const requests: string[] = []
    await page.routeWebSocket('wss://data-stream.binance.vision/ws/*', socket => {
      streams.push(new URL(socket.url()).pathname.slice(4))
    })
    await page.route('https://data-api.binance.vision/api/v3/ticker/24hr?*', route => {
      const symbol = new URL(route.request().url()).searchParams.get('symbol')
      const price = symbol === 'BTCUSDT' ? '90000' : '3000'
      return route.fulfill({ json: { symbol, lastPrice: price, priceChangePercent: '0', highPrice: price,
        lowPrice: price, volume: '150', closeTime: Date.now() } })
    })
    await page.route('https://data-api.binance.vision/api/v3/klines?*', route => {
      const params = new URL(route.request().url()).searchParams
      const symbol = params.get('symbol')
      const interval = params.get('interval')
      requests.push(`${symbol}:${interval}`)
      const duration = interval === '5m' ? 300_000 : 60_000
      const price = symbol === 'BTCUSDT' ? '90005' : interval === '5m' ? '3005' : '3001'
      const end = Math.floor(Date.now() / duration) * duration
      const json = Array.from({ length: 60 }, (_, i) => {
        const t = end - (59 - i) * duration
        return [t, price, price, price, price, '10', t + duration - 1, '0', 2]
      })
      return route.fulfill({ json })
    })
    await page.goto('/portfolio/markets')
    await expect(page.getByText('收 3,001.00')).toBeVisible()
    await page.getByRole('button', { name: '5m', exact: true }).click()
    await expect(page.getByText('收 3,005.00')).toBeVisible()
    await expect(page.getByText('近 5 小时走势')).toBeVisible()
    await expect.poll(() => streams).toContain('ethusdt@kline_5m')
    expect(streams.filter(stream => stream.endsWith('@ticker'))).toEqual(['ethusdt@ticker'])

    const pair = page.getByRole('combobox', { name: '交易对' })
    await pair.selectOption('BTCUSDT')
    await expect(page.getByText('24h 成交量 (BTC)')).toBeVisible()
    await expect(page.getByText('收 90,005.00')).toBeVisible()
    await expect(page.getByRole('button', { name: '5m', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => streams).toContain('btcusdt@kline_5m')
    await expect.poll(() => streams).toContain('btcusdt@ticker')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await pair.selectOption('ETHUSDT')
    await expect(page.getByText('收 3,005.00')).toBeVisible()
    expect(requests).toEqual(['ETHUSDT:1m', 'ETHUSDT:5m', 'BTCUSDT:5m'])
  })

  test('distinguishes unavailable candles from an empty snapshot without hiding the ticker', async ({ page }) => {
    await page.routeWebSocket('wss://data-stream.binance.vision/ws/ethusdt@kline_1m', () => {})
    await page.routeWebSocket('wss://data-stream.binance.vision/ws/ethusdt@ticker', () => {})
    await page.route('https://data-api.binance.vision/api/v3/ticker/24hr?*', route =>
      route.fulfill({ json: {
        symbol: 'ETHUSDT', lastPrice: '3000', priceChangePercent: '1.25', highPrice: '3100',
        lowPrice: '2900', volume: '120000', closeTime: Date.now(),
      } }))
    const klines = 'https://data-api.binance.vision/api/v3/klines?*'
    await page.route(klines, route => route.fulfill({ status: 503, body: '' }))
    await page.goto('/portfolio/markets')
    const plot = page.getByRole('region', { name: '近 1 小时走势' })
    await expect(plot.getByText('K 线暂不可用')).toBeVisible()
    await expect(page.getByText('3,000.00', { exact: true })).toBeVisible()

    await page.route(klines, route => route.fulfill({ json: [] }))
    await plot.getByRole('button', { name: '重试' }).click()
    await expect(plot.getByText('暂无 K 线数据')).toBeVisible()
    await expect(plot.locator('canvas')).toHaveCount(0)
  })

  test('publishes navigable risk and support boundaries', async ({ page }) => {
    await page.goto('/')

    await page.getByRole('link', { name: '风险披露' }).click()
    await expect(page).toHaveURL(/\/risk-disclosure$/)
    await expect(page.getByRole('heading', { level: 1, name: '链上操作风险披露' })).toBeVisible()
    await expect(page.getByText('钱包返回 Hash 只表示已获得广播标识，不表示成功。')).toBeVisible()

    await page.getByRole('link', { name: '返回资产总览' }).click()
    await page.getByRole('link', { name: '支持' }).click()
    await expect(page).toHaveURL(/\/support$/)
    await expect(page.getByRole('heading', { level: 1, name: '支持与安全事件' })).toBeVisible()
    await expect(page.getByText('绝不要发送')).toBeVisible()
  })
})
