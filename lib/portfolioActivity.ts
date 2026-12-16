import { formatUnits, isAddress, isHash, type Address, type Hash } from 'viem'
import { getSupportedErc20Asset } from './assetRegistry'
import type { PortfolioChain } from './chains'
import { getRpcProviders } from './rpc'

export type ActivitySide = 'fromAddress' | 'toAddress'
export type TransferEntry = {
  id: string
  hash: Hash
  block: number
  timestamp: number
  from: Address
  to: Address
  direction: '转入' | '转出' | '自转'
  amount: string
  symbol: string
  token?: Address
}

export const HISTORY_WINDOW = 50
export const HISTORY_LIMIT = 20

export function historyEndpoint(chainId: number) {
  return getRpcProviders(chainId).find(provider => provider.id === 'alchemy')?.url
}

function record(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input)
}

function quantity(input: unknown) {
  if (typeof input !== 'string' || !/^0x[0-9a-f]{1,64}$/i.test(input)) throw new Error('Invalid raw quantity')
  return BigInt(input)
}

// 索引服务的 symbol 和浮点 value 都不作为资产凭据。只认链、登记合约与整数金额。
function parseEntry(input: unknown, chainId: number, account: Address, side: ActivitySide): TransferEntry | null {
  if (!record(input) || !record(input.rawContract)) throw new Error('Invalid transfer')
  const raw = input.rawContract
  const token = getSupportedErc20Asset(chainId, 'usdc')
  const native = input.category === 'external'
  if (!native && (input.category !== 'erc20' || !token || typeof raw.address !== 'string'
      || raw.address.toLowerCase() !== token.address.toLowerCase())) return null
  // 部署合约时没有普通收款地址。
  if (native && input.to === null) return null
  if ((native && raw.address != null) || typeof input.hash !== 'string' || !isHash(input.hash)
    || typeof input.uniqueId !== 'string' || !input.uniqueId || input.uniqueId.length > 200
    || typeof input.from !== 'string' || !isAddress(input.from)
    || typeof input.to !== 'string' || !isAddress(input.to)
    || !record(input.metadata) || typeof input.metadata.blockTimestamp !== 'string') throw new Error('Invalid transfer identity')
  const from = input.from.toLowerCase()
  const to = input.to.toLowerCase()
  if ((side === 'fromAddress' ? from : to) !== account.toLowerCase()) throw new Error('Wrong account')
  const block = Number(quantity(input.blockNum))
  const timestamp = Date.parse(input.metadata.blockTimestamp)
  const asset = native ? undefined : token
  const decimals = asset?.decimals ?? 18
  if (!Number.isSafeInteger(block) || !Number.isFinite(timestamp)
    || (raw.decimal != null && quantity(raw.decimal) !== BigInt(decimals))) throw new Error('Invalid transfer metadata')
  const amount = quantity(raw.value)
  if (!amount) return null
  return {
    id: `${chainId}:${input.uniqueId}`, hash: input.hash, block, timestamp, from: input.from, to: input.to,
    direction: from === to ? '自转' : side === 'fromAddress' ? '转出' : '转入',
    amount: formatUnits(amount, decimals), symbol: asset?.symbol ?? 'ETH', token: asset?.address,
  }
}

export async function loadTransfers(chain: PortfolioChain, account: Address, side: ActivitySide, signal: AbortSignal) {
  const url = historyEndpoint(chain.chainId)
  if (!url) throw new Error('History unavailable')
  const response = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'alchemy_getAssetTransfers',
      params: [{
        [side]: account, fromBlock: '0x0', toBlock: 'latest', order: 'desc',
        category: getSupportedErc20Asset(chain.chainId, 'usdc') ? ['external', 'erc20'] : ['external'],
        withMetadata: true, excludeZeroValue: true, maxCount: `0x${HISTORY_WINDOW.toString(16)}`,
      }],
    }),
  })
  if (!response.ok) throw new Error('History request failed')
  const body: unknown = await response.json()
  if (!record(body) || body.error || !record(body.result) || !Array.isArray(body.result.transfers)) {
    throw new Error('Invalid history response')
  }
  const entries: TransferEntry[] = []
  for (const item of body.result.transfers) {
    const entry = parseEntry(item, chain.chainId, account, side)
    if (entry) entries.push(entry)
  }
  return entries
}

// 同一笔交易可能有多条 Transfer 日志。仅将转入、转出两次读到的同一事件合并。
export function recentTransfers(entries: TransferEntry[]) {
  const unique = new Map(entries.map(item => [item.id, item]))
  return [...unique.values()].sort((a, b) => b.block - a.block).slice(0, HISTORY_LIMIT)
}
