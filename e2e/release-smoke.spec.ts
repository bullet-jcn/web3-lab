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
