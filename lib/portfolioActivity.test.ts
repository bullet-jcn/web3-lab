import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACTIVE_CHAINS } from './chains'
import { SEPOLIA_USDC_ASSET } from './assetRegistry'
import { loadTransfers, recentTransfers, HISTORY_LIMIT } from './portfolioActivity'

vi.mock('./rpc', async importOriginal => ({
  ...await importOriginal<typeof import('./rpc')>(),
  getRpcProviders: () => [{ id: 'alchemy', url: 'https://example.invalid' }],
}))

const [ethereum, base] = ACTIVE_CHAINS
const alice = '0x1111111111111111111111111111111111111111'
const bob = '0x2222222222222222222222222222222222222222'
const transfer = {
  hash: `0x${'a'.repeat(64)}`, blockNum: '0x10', uniqueId: 'event:1', from: bob, to: alice,
  category: 'erc20', asset: 'OTHER', value: 888,
  rawContract: { address: SEPOLIA_USDC_ASSET.address.toLowerCase(), value: '0x1312d0', decimal: '0x6' },
  metadata: { blockTimestamp: '2026-12-01T02:00:00.000Z' },
}
const eth = { ...transfer, category: 'external', rawContract: { address: null, value: '0x1', decimal: '0x12' } }

function reply(transfers: unknown[]) {
  const mock = vi.fn().mockImplementation(async () => Response.json({ result: { transfers } }))
  vi.stubGlobal('fetch', mock)
  return mock
}
const read = (side: 'fromAddress' | 'toAddress' = 'toAddress', chain = ethereum as typeof ACTIVE_CHAINS[number]) =>
  loadTransfers(chain, alice, side, new AbortController().signal)

afterEach(() => vi.unstubAllGlobals())

describe('account activity', () => {
  it('includes incoming transfers initiated outside this app and uses integer amounts', async () => {
    const mock = reply([transfer, eth])
    const [token, native] = await read()
    expect(token).toMatchObject({ amount: '1.25', symbol: 'USDC', direction: '转入', block: 16 })
    expect(native).toMatchObject({ amount: '0.000000000000000001', symbol: 'ETH' })
    expect(JSON.parse(mock.mock.calls[0][1].body)).toMatchObject({
      method: 'alchemy_getAssetTransfers', params: [{ toAddress: alice, order: 'desc', withMetadata: true }],
    })
  })

  it('filters spoofed tokens and never reuses a token identity on another chain', async () => {
    reply([{ ...transfer, asset: 'USDC', rawContract: { ...transfer.rawContract, address: bob } }, transfer])
    expect(await read()).toHaveLength(1)
    expect(await read('toAddress', base)).toEqual([])
  })

  it('deduplicates self transfers but keeps multiple logs of a single transaction', async () => {
    reply([{ ...transfer, from: alice }, { ...transfer, from: alice, uniqueId: 'event:2' }])
    const data = recentTransfers([...await read(), ...await read('fromAddress')])
    expect(data.map(item => item.direction)).toEqual(['自转', '自转'])
  })

  it('orders and bounds the combined results', async () => {
    reply(Array.from({ length: 30 }, (_, i) => ({ ...eth, from: alice, to: bob, blockNum: '0x' + i.toString(16), uniqueId: String(i) })))
    const data = recentTransfers(await read('fromAddress'))
    expect(data).toHaveLength(HISTORY_LIMIT)
    expect(data[0]).toMatchObject({ block: 29, direction: '转出' })
  })

  it.each([
    { ...eth, to: bob },
    { ...eth, hash: '0x1' },
    { ...transfer, rawContract: { ...transfer.rawContract, decimal: '0x12' } },
    { ...eth, metadata: {} },
    { ...eth, rawContract: { value: null } },
  ])('rejects mismatched or malformed evidence instead of showing a false empty history', async item => {
    reply([item])
    await expect(read()).rejects.toThrow()
  })

  it('distinguishes a provider failure from an empty result', async () => {
    const mock = reply([])
    mock.mockResolvedValueOnce(Response.json({ error: { code: -32000 } }))
    await expect(read()).rejects.toThrow('Invalid history response')
    expect(await read()).toEqual([])
  })
})
