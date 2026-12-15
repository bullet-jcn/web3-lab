import { expect, test } from '@playwright/test'
import { decodeFunctionData, encodeAbiParameters, encodeEventTopics, encodeFunctionData, encodeFunctionResult, erc20Abi, multicall3Abi, type Hex } from 'viem'
import { SEPOLIA_USDC_ASSET } from '../lib/assetRegistry'

const ALICE = '0x1111111111111111111111111111111111111111'
const BOB = '0x2222222222222222222222222222222222222222'

type FixtureWindow = Window & {
  __portfolioWallet: {
    setAccount(address: string): void
    setChain(chainId: string): void
    rejectConnection: boolean
    holdSend: boolean
    rejectSend: boolean
    finishSend(): void
    methods: string[]
    transactions: Array<Record<string, unknown>>
  }
}

test('connects, isolates account and chain data, restores after refresh, and never requests SIWE', async ({ page, context }) => {
  const authRequests: string[] = []
  let failRpc = false
  let receiptReady = false
  let incomingBalance = false
  let blockNumber = 16
  const tokenCalls: Array<{ to: string; from?: string; data: Hex }> = []
  let tokenMode = false
  let rejectOutgoingHistory = true
  let activityReceipts = 0
  const inboundHash = `0x${'c'.repeat(64)}`
  const tokenData = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [BOB, BigInt(1250000)] })
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname
    if (pathname.startsWith('/api/auth/')) authRequests.push(pathname)
  })

  // A deterministic test provider, not a real wallet or proof of wallet interoperability.
  await context.addInitScript(({ alice }) => {
    const hash = `0x${'a'.repeat(64)}`
    let finishSend: (() => void) | undefined
    const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
    const emit = (event: string, value: unknown) => listeners.get(event)?.forEach(listener => listener(value))
    const accounts = () => localStorage.getItem('fixture-permission') === 'yes' ? [localStorage.getItem('fixture-account') ?? alice] : []
    const fixture = {
      rejectConnection: false,
      holdSend: false,
      rejectSend: false,
      finishSend() { finishSend?.() },
      methods: [] as string[],
      transactions: [] as Array<Record<string, unknown>>,
      setAccount(address: string) { localStorage.setItem('fixture-account', address); emit('accountsChanged', [address]) },
      setChain(chainId: string) { localStorage.setItem('fixture-chain', chainId); emit('chainChanged', chainId) },
    }
    const provider = {
      isMetaMask: true,
      on(event: string, listener: (...args: unknown[]) => void) {
        if (!listeners.has(event)) listeners.set(event, new Set())
        listeners.get(event)!.add(listener)
        return provider
      },
      removeListener(event: string, listener: (...args: unknown[]) => void) { listeners.get(event)?.delete(listener); return provider },
      async request({ method, params }: { method: string; params?: Array<{ chainId?: string; to?: string; data?: string; value?: string; from?: string }> }) {
        fixture.methods.push(method)
        if (['eth_requestAccounts', 'wallet_requestPermissions'].includes(method)) {
          if (fixture.rejectConnection) throw Object.assign(new Error('User rejected the request'), { code: 4001 })
          localStorage.setItem('fixture-permission', 'yes')
          return method === 'eth_requestAccounts' ? accounts() : [{ parentCapability: 'eth_accounts' }]
        }
        if (method === 'eth_accounts') return accounts()
        if (method === 'eth_sendTransaction') {
          fixture.transactions.push(params?.[0] ?? {})
          if (fixture.rejectSend) throw Object.assign(new Error('User rejected the request'), { code: 4001 })
          if (fixture.holdSend) return new Promise<string>(resolve => { finishSend = () => resolve(hash) })
          return hash
        }
        if (method === 'eth_chainId') return localStorage.getItem('fixture-chain') ?? '0xaa36a7'
        if (method === 'wallet_getPermissions') return accounts().length ? [{ parentCapability: 'eth_accounts' }] : []
        if (method === 'wallet_switchEthereumChain') { fixture.setChain(params?.[0]?.chainId ?? '0xaa36a7'); return null }
        if (method === 'wallet_revokePermissions') { localStorage.removeItem('fixture-permission'); emit('accountsChanged', []); return null }
        throw Object.assign(new Error('Unsupported fixture method'), { code: 4200 })
      },
    }
    Object.assign(window, { ethereum: provider, __portfolioWallet: fixture })
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
      detail: { info: { uuid: '350670db-19fa-4704-a166-e52e178b59d2', name: 'Portfolio Test Wallet', icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFqkAAAAASUVORK5CYII=', rdns: 'dev.bullet.fixture' }, provider },
    }))
    window.addEventListener('eip6963:requestProvider', announce)
    announce()
  }, { alice: ALICE })

  await context.route('**/*', async route => {
    const request = route.request()
    if (request.method() !== 'POST' || new URL(request.url()).hostname === '127.0.0.1') return route.continue()
    let body: { id: number; method: string; params: unknown[] } | Array<{ id: number; method: string; params: unknown[] }>
    try { body = request.postDataJSON() } catch { return route.continue() }
    if (!body || (!Array.isArray(body) && !body.method)) return route.continue()
    const reply = (call: { id: number; method: string; params: unknown[] }) => {
      if (failRpc) return { jsonrpc: '2.0', id: call.id, error: { code: -32000, message: 'Fixture RPC unavailable' } }
      let result: unknown
      if (call.method === 'alchemy_getAssetTransfers') {
        const filter = call.params[0] as { fromAddress?: string; toAddress?: string }
        if (rejectOutgoingHistory && filter.fromAddress === ALICE) {
          return { jsonrpc: '2.0', id: call.id, error: { code: -32000, message: 'Unavailable' } }
        }
        const incoming = filter.toAddress === ALICE && new URL(request.url()).hostname === 'eth-sepolia.g.alchemy.com'
        result = { transfers: incoming ? [{
          from: BOB, to: ALICE, category: 'erc20', hash: inboundHash, blockNum: '0x10',
          uniqueId: inboundHash + ':log:1', metadata: { blockTimestamp: '2026-11-21T14:15:00Z' },
          rawContract: { address: SEPOLIA_USDC_ASSET.address, value: '0x1312d0', decimal: '0x6' },
        }] : [] }
      } else if (call.method === 'eth_getTransactionReceipt' && call.params[0] === inboundHash) {
        activityReceipts++
        result = { transactionHash: inboundHash, from: BOB, to: SEPOLIA_USDC_ASSET.address, blockNumber: '0x10', status: '0x1', logs: [] }
      } else if (call.method === 'eth_getBalance') result = call.params[0] === ALICE ? `0x${BigInt(incomingBalance ? '3000000000000000000' : '2000000000000000000').toString(16)}` : '0x0'
      else if (call.method === 'eth_call') {
        const transaction = call.params[0] as { to: string; from?: string; data: Hex }
        const data = transaction.data
        if (data.startsWith('0xa9059cbb')) tokenCalls.push(transaction)
        const read = (data: Hex): Hex => {
          if (data.startsWith('0x82ad56cb')) {
            const decoded = decodeFunctionData({ abi: multicall3Abi, data })
            if (decoded.functionName !== 'aggregate3') throw new Error('Unexpected fixture multicall')
            return encodeFunctionResult({ abi: multicall3Abi, functionName: 'aggregate3', result: decoded.args[0].map(item => ({ success: true, returnData: read(item.callData) })) })
          }
          if (data.startsWith('0x313ce567')) return encodeAbiParameters([{ type: 'uint8' }], [6])
          if (data.startsWith('0xa9059cbb')) return encodeAbiParameters([{ type: 'bool' }], [true])
          if (!data.startsWith('0x4d2301cc') && !data.startsWith('0x70a08231')) throw new Error('Unexpected fixture contract read')
          const alice = data.slice(-40).toLowerCase() === ALICE.slice(2)
          const value = data.startsWith('0x4d2301cc') ? alice ? BigInt(incomingBalance ? '3000000000000000000' : '2000000000000000000') : BigInt(0) : alice ? BigInt(incomingBalance ? 13500000 : 12500000) : BigInt(25000000)
          return encodeAbiParameters([{ type: 'uint256' }], [value])
        }
        result = read(data)
      } else if (call.method === 'eth_chainId') result = '0xaa36a7'
      else if (call.method === 'eth_blockNumber') result = `0x${(blockNumber++).toString(16)}`
      else if (call.method === 'eth_estimateGas') result = (call.params[0] as { to: string }).to.toLowerCase() === SEPOLIA_USDC_ASSET.address.toLowerCase() ? '0xc350' : '0x5208'
      else if (call.method === 'eth_maxPriorityFeePerGas') result = '0x3b9aca00'
      else if (call.method === 'eth_getBlockByNumber') result = { baseFeePerGas: '0x3b9aca00', number: '0x10', gasLimit: '0x1c9c380', gasUsed: '0x5208', timestamp: '0x1', transactions: [] }
      else if (call.method === 'eth_getTransactionByHash') result = { hash: call.params[0], from: ALICE, to: tokenMode ? SEPOLIA_USDC_ASSET.address : BOB, value: tokenMode ? '0x0' : `0x${BigInt('10000000000000000').toString(16)}`, nonce: '0x0', gas: '0x5208', input: tokenMode ? tokenData : '0x', type: '0x2', blockNumber: '0x10', transactionIndex: '0x0' }
      else if (call.method === 'eth_getTransactionReceipt') result = receiptReady ? {
        transactionHash: call.params[0], from: ALICE, to: tokenMode ? SEPOLIA_USDC_ASSET.address : BOB, status: '0x1', blockNumber: '0x10', transactionIndex: '0x0', gasUsed: '0x5208', cumulativeGasUsed: '0x5208', effectiveGasPrice: '0x77359400', type: '0x2',
        logs: tokenMode ? [{ address: SEPOLIA_USDC_ASSET.address, topics: encodeEventTopics({ abi: erc20Abi, eventName: 'Transfer', args: { from: ALICE, to: BOB } }), data: encodeAbiParameters([{ type: 'uint256' }], [BigInt(1250000)]), blockNumber: '0x10', transactionHash: call.params[0], transactionIndex: '0x0', logIndex: '0x0', removed: false }] : [],
      } : null
      else return { jsonrpc: '2.0', id: call.id, error: { code: -32601, message: 'Unsupported fixture RPC' } }
      return { jsonrpc: '2.0', id: call.id, result }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Array.isArray(body) ? body.map(reply) : reply(body)) })
  })

  await page.goto('/')
  await expect(page).toHaveURL(/\/portfolio$/)
  await expect(page.getByRole('link', { name: '交易记录' })).toBeVisible()
  await expect(page.getByRole('link', { name: /工作台/ })).toHaveCount(0)
  // 多钱包在矮屏下必须留在视口内，并能滚动访问完整列表。
  await page.evaluate(() => {
    for (let index = 3; index <= 6; index++) window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: {
      info: { uuid: `350670db-19fa-4704-a166-e52e178b59d${index}`, name: `Extra Wallet ${index}`, icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFqkAAAAASUVORK5CYII=', rdns: `dev.bullet.extra${index}` },
      provider: (window as unknown as { ethereum: unknown }).ethereum,
    } }))
  })
  await page.setViewportSize({ width: 844, height: 390 })
  await page.getByRole('button', { name: '连接钱包', exact: true }).click()
  const walletChoice = page.getByRole('dialog', { name: '连接钱包', exact: true })
  await expect(walletChoice.getByRole('button', { name: '连接 Extra Wallet 6', exact: true })).toHaveCount(1)
  await expect.poll(() => walletChoice.evaluate(element => { const rect = element.getBoundingClientRect(); return rect.top >= 15 && rect.bottom <= innerHeight - 15 && element.scrollHeight > element.clientHeight })).toBe(true)
  await expect(walletChoice.getByRole('button', { name: 'Close', exact: true })).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath('wallet-choice-landscape.png') })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: '连接钱包', exact: true }).click()
  await page.evaluate(() => { (window as unknown as FixtureWindow).__portfolioWallet.rejectConnection = true })
  await page.getByRole('button', { name: '连接 Portfolio Test Wallet', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('你取消了钱包连接')
  await expect(page.getByTestId('eth-balance')).toHaveCount(0)
  await page.evaluate(() => { (window as unknown as FixtureWindow).__portfolioWallet.rejectConnection = false })
  await page.getByRole('button', { name: '连接 Portfolio Test Wallet', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '当前钱包', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '管理钱包' })).toBeVisible()
  await expect(page.getByTestId('eth-balance')).toHaveText('2')
  await expect(page.getByTestId('usdc-balance')).toHaveText('12.5')
  await expect(page.getByTestId('base-eth-balance')).toHaveText('2')
  await page.getByLabel('筛选资产网络').selectOption('84532')
  await expect(page.getByTestId('eth-balance')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '收款' })).toHaveCount(0)
  await page.getByTestId('base-eth-balance').click()
  await expect(page.getByText('Base Sepolia · 84532')).toBeVisible()
  await page.getByLabel('筛选资产网络').selectOption('all')
  await page.getByTestId('usdc-balance').click()
  await expect(page.getByText(SEPOLIA_USDC_ASSET.address, { exact: true })).toBeVisible()
  await page.getByTestId('usdc-balance').click()
  incomingBalance = true
  await page.getByRole('button', { name: '刷新资产余额' }).click()
  await expect(page.getByTestId('eth-balance')).toHaveText('3')
  await expect(page.getByTestId('usdc-balance')).toHaveText('13.5')
  incomingBalance = false
  await expect(page.getByRole('button', { name: '刷新资产余额' })).toBeEnabled()
  await page.getByRole('button', { name: '刷新资产余额' }).click()
  await expect(page.getByTestId('eth-balance')).toHaveText('2')
  await expect(page.getByTestId('usdc-balance')).toHaveText('12.5')
  await page.screenshot({ path: test.info().outputPath('overview-desktop.png'), fullPage: true })

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: '收款', exact: true }).click()
  const receive = page.getByRole('dialog', { name: '接收资产', exact: true })
  await expect(receive.getByText(ALICE, { exact: true })).toBeVisible()
  await expect(receive.getByRole('img', { name: '收款地址二维码' })).toBeVisible()
  await receive.getByRole('button', { name: '复制地址', exact: true }).click()
  await expect(receive.getByRole('button', { name: '已复制地址', exact: true })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ALICE)
  await page.screenshot({ path: test.info().outputPath('receive-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 320, height: 640 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(receive.getByRole('button', { name: '已复制地址', exact: true })).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath('receive-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(address => (window as unknown as FixtureWindow).__portfolioWallet.setAccount(address), BOB)
  await expect(receive.getByText(BOB, { exact: true })).toBeVisible()
  await expect(receive.getByText(ALICE, { exact: true })).toHaveCount(0)
  await receive.getByRole('button', { name: '复制地址', exact: true }).click()
  await expect(receive.getByRole('button', { name: '已复制地址', exact: true })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(BOB)
  await page.keyboard.press('Escape')
  await expect(receive).toHaveCount(0)
  await expect(page.getByRole('button', { name: '收款', exact: true })).toBeFocused()
  await expect(page.getByTestId('eth-balance')).toHaveText('0')
  await expect(page.getByTestId('usdc-balance')).toHaveText('25')
  await page.reload()
  await expect(page.getByRole('button', { name: '管理钱包' })).toBeVisible()
  await expect(page.getByTestId('usdc-balance')).toHaveText('25')

  await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.setChain('0x1'))
  await expect(page.getByRole('status')).toContainText('Ethereum')
  await expect(page.getByTestId('eth-balance')).toHaveText('0')
  await expect(page.getByRole('button', { name: '收款' })).toHaveCount(0)
  await page.getByRole('button', { name: '切换到 Sepolia', exact: true }).click()
  await expect(page.getByTestId('usdc-balance')).toHaveText('25')

  failRpc = true
  await page.evaluate(address => (window as unknown as FixtureWindow).__portfolioWallet.setAccount(address), ALICE)
  // A full reload gives an uncached query, so failure cannot be confused with a cached zero.
  await page.reload()
  await expect(page.getByTestId('eth-balance')).toHaveText('—', { timeout: 10_000 })
  await expect(page.getByTestId('usdc-balance')).toHaveText('—', { timeout: 10_000 })
  failRpc = false
  await page.getByRole('button', { name: '重新读取 ETH 余额' }).click()
  await page.getByRole('button', { name: '重新读取 USDC 余额' }).click()
  await expect(page.getByTestId('eth-balance')).toHaveText('2')
  await expect(page.getByTestId('usdc-balance')).toHaveText('12.5')

  await page.getByRole('link', { name: '交易记录' }).click()
  await expect(page.getByRole('heading', { name: '交易记录' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ethereum Sepolia', exact: true })).toBeVisible()
  if (await page.getByText('当前环境未配置交易历史服务。').count()) {
    await expect(page.getByRole('link', { name: /查看完整账户记录/ })).toBeVisible()
  } else {
    await expect(page.getByText('转出记录读取失败', { exact: false })).toBeVisible()
    await expect(page.getByText('+1.25 USDC')).toBeVisible()
    expect(activityReceipts).toBe(0)
    rejectOutgoingHistory = false
    await page.getByRole('button', { name: '刷新记录' }).click()
    await expect(page.getByText('转出记录读取失败', { exact: false })).toHaveCount(0)
    await page.getByText('+1.25 USDC').click()
    await expect(page.getByText('执行成功', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: /查看交易/ })).toHaveAttribute('href', 'https://sepolia.etherscan.io/tx/' + inboundHash)
    await page.screenshot({ path: test.info().outputPath('activity-desktop.png'), fullPage: true })
    await page.setViewportSize({ width: 320, height: 640 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: test.info().outputPath('activity-mobile.png'), fullPage: true })
    await page.getByRole('button', { name: 'Base Sepolia', exact: true }).click()
    await expect(page.getByText(/暂无匹配记录/)).toBeVisible()
    await expect(page.getByText('+1.25 USDC')).toHaveCount(0)
    await page.getByRole('button', { name: 'Ethereum Sepolia', exact: true }).click()
    await expect(page.getByText('+1.25 USDC')).toBeVisible()
    await page.evaluate(address => (window as unknown as FixtureWindow).__portfolioWallet.setAccount(address), BOB)
    await expect(page.getByText(/暂无匹配记录/)).toBeVisible()
    await expect(page.getByText('+1.25 USDC')).toHaveCount(0)
    await page.evaluate(address => (window as unknown as FixtureWindow).__portfolioWallet.setAccount(address), ALICE)
    await page.setViewportSize({ width: 1280, height: 900 })
  }
  await expect(page.getByRole('link', { name: '发送资产', exact: true })).toBeVisible()
  await page.getByRole('link', { name: '发送资产', exact: true }).click()
  await expect(page).toHaveTitle('发送资产 | Bullet Portfolio')
  // USDC 第一批仅到复核：真实 ABI 编解码与模拟，禁止进入钱包提交。
  await page.getByRole('combobox', { name: '发送资产' }).selectOption('usdc')
  await expect(page.getByText('余额：12.5 USDC', { exact: true })).toBeVisible()
  await page.getByLabel('收款地址', { exact: true }).fill(BOB)
  await page.getByLabel('USDC 数量').fill('1.25')
  await page.getByRole('button', { name: '预览 USDC 转账' }).click()
  const usdcReview = page.getByRole('region', { name: '复核 USDC 转账' })
  await expect(usdcReview).toBeVisible()
  await expect(usdcReview).toContainText('1.25 USDC')
  await expect(usdcReview).toContainText(SEPOLIA_USDC_ASSET.address)
  await expect(usdcReview).toContainText(BOB)
  await expect(usdcReview.getByRole('button', { name: '前往钱包确认' })).toBeEnabled()
  expect(tokenCalls).toHaveLength(1)
  expect(tokenCalls[0].to.toLowerCase()).toBe(SEPOLIA_USDC_ASSET.address.toLowerCase())
  expect(tokenCalls[0].from?.toLowerCase()).toBe(ALICE)
  expect(decodeFunctionData({ abi: erc20Abi, data: tokenCalls[0].data })).toMatchObject({ functionName: 'transfer', args: [BOB, BigInt(1250000)] })
  expect(await page.evaluate(() => localStorage.getItem('bullet:eth-operation:v1'))).toBeNull()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.screenshot({ path: test.info().outputPath('usdc-review-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('link', { name: '总览', exact: true }).click()
  await page.getByRole('link', { name: '发送资产', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '发送资产' })).toHaveValue('usdc')
  await expect(page.getByLabel('USDC 数量')).toHaveValue('1.25')
  await expect(usdcReview).toHaveCount(0)
  await page.getByRole('combobox', { name: '发送资产' }).selectOption('eth')
  await expect(page.getByLabel('ETH 数量')).toHaveValue('')
  await expect(page.getByText('余额：2 ETH', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  await expect(page.getByLabel('收款地址', { exact: true })).toBeFocused()
  await page.getByLabel('收款地址', { exact: true }).fill(BOB)
  await page.getByLabel('ETH 数量').fill('0.01')
  await page.screenshot({ path: test.info().outputPath('send-form-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  const review = page.getByRole('region', { name: '复核 ETH 转账' })
  await expect(review).toBeVisible()
  await expect(review).toContainText(ALICE)
  await expect(review).toContainText('0.01 ETH')
  await expect(page.getByRole('form', { name: 'ETH 转账准备' })).toHaveCount(0)
  await expect(review.getByRole('heading', { name: '复核 ETH 转账' })).toBeFocused()
  expect((await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.methods)).some(method => /sign|sendTransaction/.test(method))).toBe(false)
  await page.screenshot({ path: test.info().outputPath('send-desktop.png'), fullPage: true })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.screenshot({ path: test.info().outputPath('send-desktop-dark.png'), fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).not.toHaveClass(/dark/)

  await page.evaluate(address => (window as unknown as FixtureWindow).__portfolioWallet.setAccount(address), BOB)
  await expect(review).toHaveCount(0)
  await expect(page.getByLabel('收款地址', { exact: true })).toHaveValue(BOB)
  await expect(page.getByLabel('ETH 数量')).toHaveValue('0.01')
  await expect(page.getByText('余额：0 ETH', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  await expect(page.getByRole('form', { name: 'ETH 转账准备' }).getByRole('alert')).toContainText('ETH 余额不足')
  await page.evaluate(address => (window as unknown as FixtureWindow).__portfolioWallet.setAccount(address), ALICE)
  await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.setChain('0x1'))
  await expect(page.getByRole('status')).toContainText('Ethereum')
  await page.getByRole('button', { name: '切换到 Sepolia', exact: true }).click()
  await expect(page.getByLabel('ETH 数量')).toHaveValue('0.01')
  await expect(review).toHaveCount(0)
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  await expect(review).toBeVisible()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.getByRole('button', { name: '前往钱包确认' })).toBeInViewport({ ratio: 1 })
    if (width === 390) {
      await page.screenshot({ path: test.info().outputPath('send-mobile.png'), fullPage: true })
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect(page.locator('html')).toHaveClass(/dark/)
      await page.screenshot({ path: test.info().outputPath('send-mobile-dark.png'), fullPage: true })
      await page.emulateMedia({ colorScheme: 'light' })
      await expect(page.locator('html')).not.toHaveClass(/dark/)
    }
  }
  await page.getByRole('link', { name: '总览', exact: true }).click()
  await page.getByRole('link', { name: '发送资产', exact: true }).click()
  await expect(page.getByLabel('ETH 数量')).toHaveValue('0.01')
  await expect(page.getByLabel('收款地址', { exact: true })).toHaveValue(BOB)
  await expect(review).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('ETH 数量')).toHaveValue('')
  await expect(review).toHaveCount(0)
  await page.getByRole('link', { name: '总览', exact: true }).click()

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.getByRole('link', { name: '总览', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('base-eth-balance')).toBeVisible()
    const dimensions = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }))
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport)
    if (width === 390) await page.screenshot({ path: test.info().outputPath('overview-mobile.png'), fullPage: true })
  }
  const methods = await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.methods)
  expect(methods.some(method => /sign|sendTransaction/.test(method))).toBe(false)
  expect(authRequests).toEqual([])
  await page.getByRole('link', { name: '发送资产', exact: true }).click()
  await page.getByLabel('收款地址', { exact: true }).fill(BOB)
  await page.getByLabel('ETH 数量').fill('0.01')
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  await expect(review).toBeVisible()
  await page.evaluate(() => { (window as unknown as FixtureWindow).__portfolioWallet.rejectSend = true })
  await page.getByRole('button', { name: '前往钱包确认' }).click()
  const status = page.getByRole('region', { name: '转账状态' })
  await expect(status).toContainText('你已取消钱包确认')
  expect(await page.evaluate(() => localStorage.getItem('bullet:eth-operation:v1'))).toBeNull()
  await page.evaluate(() => { const wallet = (window as unknown as FixtureWindow).__portfolioWallet; wallet.rejectSend = false; wallet.holdSend = true })
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  await page.getByRole('button', { name: '前往钱包确认' }).click()
  await expect(status).toContainText('等待钱包确认')
  // 真实浏览器锁与 storage 事件：另一标签页不能清掉仍在等待钱包的标记。
  const other = await context.newPage()
  await other.goto('/portfolio/send')
  const otherStatus = other.getByRole('region', { name: '转账状态' })
  await expect(otherStatus).toContainText('提交结果待核对')
  other.once('dialog', dialog => { void dialog.accept() })
  await other.getByRole('button', { name: '已核对钱包，清除本地记录' }).click()
  await expect(otherStatus).toContainText('另一个页面正在处理交易')
  expect(await other.evaluate(() => JSON.parse(localStorage.getItem('bullet:eth-operation:v1')!).stage)).toBe('awaiting-wallet')
  // 离开 Portfolio 布局再返回，原控制器和等待钱包的任务都应继续存在。
  await page.getByRole('link', { name: '支持', exact: true }).click()
  await expect(page).toHaveURL(/\/support$/)
  await page.goBack()
  await expect(status).toContainText('等待钱包确认')
  await page.getByRole('link', { name: '总览', exact: true }).click()
  await page.evaluate(() => { const wallet = (window as unknown as FixtureWindow).__portfolioWallet; wallet.setAccount('0x2222222222222222222222222222222222222222'); wallet.setChain('0x1'); wallet.finishSend() })
  await page.getByRole('link', { name: '发送资产', exact: true }).click()
  await expect(status).toContainText('等待链上确认')
  await expect(status).toContainText(ALICE)
  await expect(status).toContainText('Sepolia')
  await expect(otherStatus).toContainText('等待链上确认')
  await other.close()
  await page.reload()
  await expect(status).toContainText('等待链上确认')
  expect((await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.methods)).filter(method => method === 'eth_sendTransaction')).toHaveLength(0)
  receiptReady = true
  await expect(status).toContainText('链上执行成功')
  await page.getByRole('button', { name: '开始新的转账' }).click()
  await expect(status).toHaveCount(0)
  // 回归：钱包请求已发出但 Hash 尚未返回时立即刷新，不得永久锁死或自动重发。
  await page.evaluate(() => {
    const wallet = (window as unknown as FixtureWindow).__portfolioWallet
    wallet.setAccount('0x1111111111111111111111111111111111111111'); wallet.setChain('0xaa36a7'); wallet.holdSend = true
  })
  await page.getByLabel('收款地址', { exact: true }).fill(BOB)
  await page.getByLabel('ETH 数量').fill('0.01')
  await page.getByRole('button', { name: '预览转账', exact: true }).click()
  await page.getByRole('button', { name: '前往钱包确认' }).click()
  await expect(status).toContainText('等待钱包确认')
  await page.reload()
  await expect(status).toContainText('提交结果待核对')
  await expect(page.getByRole('form', { name: 'ETH 转账准备' })).toHaveCount(0)
  await page.getByLabel('本次交易 Hash', { exact: true }).fill(`0x${'b'.repeat(64)}`)
  await page.getByRole('button', { name: '核对并恢复查询' }).click()
  await expect(status).toContainText('链上执行成功')
  expect((await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.methods)).filter(method => method === 'eth_sendTransaction')).toHaveLength(0)
  await page.getByRole('button', { name: '开始新的转账' }).click()
  await expect(page.getByRole('form', { name: 'ETH 转账准备' })).toBeVisible()
  // 同一控制器的 USDC 路径：核对实际钱包参数、刷新后等待原链回执及 Transfer 事件。
  tokenMode = true
  receiptReady = false
  await page.evaluate(() => { (window as unknown as FixtureWindow).__portfolioWallet.holdSend = false })
  await page.getByRole('combobox', { name: '发送资产' }).selectOption('usdc')
  await page.getByLabel('收款地址', { exact: true }).fill(BOB)
  await page.getByLabel('USDC 数量').fill('1.25')
  await page.getByRole('button', { name: '预览 USDC 转账' }).click()
  await page.getByRole('button', { name: '前往钱包确认' }).click()
  await expect(status).toContainText('等待链上确认')
  await expect(status).toContainText('1.25 USDC')
  const sent = await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.transactions.at(-1))
  expect(String(sent?.to).toLowerCase()).toBe(SEPOLIA_USDC_ASSET.address.toLowerCase())
  expect(sent?.from).toBe(ALICE)
  expect(sent?.value).toBe('0x0')
  expect(sent?.data).toBe(tokenData)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bullet:eth-operation:v1')!))).toMatchObject({ version: 2, kind: 'erc20', amount: '1250000', tokenAddress: SEPOLIA_USDC_ASSET.address })
  await page.reload()
  await expect(status).toContainText('等待链上确认')
  await expect(page.getByRole('combobox', { name: '发送资产' })).toHaveValue('usdc')
  await expect(page.getByRole('combobox', { name: '发送资产' })).toBeDisabled()
  await page.evaluate(() => { const wallet = (window as unknown as FixtureWindow).__portfolioWallet; wallet.setAccount('0x2222222222222222222222222222222222222222'); wallet.setChain('0x1') })
  receiptReady = true
  await expect(status).toContainText('链上执行成功')
  await expect(status).toContainText(ALICE)
  await expect(status).toContainText('1.25 USDC')
  expect((await page.evaluate(() => (window as unknown as FixtureWindow).__portfolioWallet.methods)).filter(method => method === 'eth_sendTransaction')).toHaveLength(0)
  await page.getByRole('button', { name: '开始新的转账' }).click()
  await expect(status).toHaveCount(0)
  expect(authRequests).toEqual([])
  await page.getByRole('button', { name: '管理钱包' }).click()
  await page.getByRole('button', { name: '断开连接', exact: true }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('button', { name: '连接钱包', exact: true })).toBeVisible()
  await expect(page.getByTestId('eth-balance')).toHaveCount(0)
})
