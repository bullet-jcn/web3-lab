import { expect, test } from '@playwright/test'

test.describe('release smoke', () => {
  test('serves a non-cacheable liveness response with request evidence', async ({ request }) => {
    const response = await request.get('/api/health/live')

    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe('no-store')
    expect(response.headers()['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
    await expect(response.json()).resolves.toEqual({ status: 'alive' })
  })

  test('renders the non-custodial product shell and an explicit wallet boundary', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveTitle(/Web3 Sentinel/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('你的链上能力')
    await expect(page.getByText('非托管 · 所有交易均由你的钱包确认')).toBeVisible()

    await page.getByRole('button', { name: '选择钱包' }).click()

    const selector = page.getByRole('region', { name: '钱包选择' })
    await expect(selector).toBeVisible()
    await expect(selector.getByText('连接只授权读取账户；每笔交易仍需在钱包中单独确认。')).toBeVisible()
    await expect(selector.getByRole('button', { name: /连接 浏览器扩展钱包/ })).toBeVisible()
  })

  test('publishes navigable risk and support boundaries', async ({ page }) => {
    await page.goto('/')

    await page.getByRole('link', { name: '风险披露' }).click()
    await expect(page).toHaveURL(/\/risk-disclosure$/)
    await expect(page.getByRole('heading', { level: 1, name: '链上操作风险披露' })).toBeVisible()
    await expect(page.getByText('钱包返回 Hash 只表示已获得广播标识，不表示成功。')).toBeVisible()

    await page.getByRole('link', { name: '返回 Web3 Sentinel' }).click()
    await page.getByRole('link', { name: '支持' }).click()
    await expect(page).toHaveURL(/\/support$/)
    await expect(page.getByRole('heading', { level: 1, name: '支持与安全事件' })).toBeVisible()
    await expect(page.getByText('绝不要发送')).toBeVisible()
  })
})
