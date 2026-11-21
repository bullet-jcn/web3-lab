import { isAddress, isHash, zeroAddress, type Address, type Hash } from 'viem'
import { WRITE_CHAIN } from './chains'
import { getSupportedErc20Asset } from './assetRegistry'

// 保留历史键名，同时也是 Web Lock 名，防止新旧页面使用两把锁重复发送。
export const TRANSFER_OPERATION_KEY = 'bullet:eth-operation:v1'
interface OperationBase {
  version: 2
  id: string
  account: Address
  chainId: typeof WRITE_CHAIN.id
  recipient: Address
  amount: string
  createdAt: number
}
export type TransferOperation = OperationBase & (
  | { kind: 'native' }
  | { kind: 'erc20'; assetId: string; tokenAddress: Address; decimals: number }
) & (
  | { stage: 'awaiting-wallet' }
  | {
    stage: 'submitted' | 'confirmed' | 'reverted' | 'cancelled' | 'replaced'
    hash: Hash
    replacement?: { originalHash: Hash; nonce: number; reason: 'repriced' | 'cancelled' | 'replaced' }
  }
)

export function readTransferOperation(storage: Pick<Storage, 'getItem'>): TransferOperation | null {
  const raw = storage.getItem(TRANSFER_OPERATION_KEY)
  if (!raw) return null
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object') throw new Error('Invalid ETH operation record')
  let item = value as Record<string, unknown>
  // 旧 ETH 记录只在读取时归一化，不覆盖或丢弃正在等待的交易。
  if (item.version === 1 && item.kind === undefined) {
    const { value: amount, ...legacy } = item
    item = { ...legacy, version: 2, kind: 'native', amount }
  }
  if (item.version !== 2 || typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 100
    || typeof item.account !== 'string' || !isAddress(item.account)
    || item.chainId !== WRITE_CHAIN.id || typeof item.recipient !== 'string' || !isAddress(item.recipient)
    || item.recipient.toLowerCase() === zeroAddress
    || typeof item.amount !== 'string' || !/^[1-9]\d{0,77}$/.test(item.amount) || BigInt(item.amount) >= BigInt(2) ** BigInt(256)
    || typeof item.createdAt !== 'number' || !Number.isSafeInteger(item.createdAt) || item.createdAt < 0
    || !['awaiting-wallet', 'submitted', 'confirmed', 'reverted', 'cancelled', 'replaced'].includes(String(item.stage))
    || (item.stage !== 'awaiting-wallet' && (typeof item.hash !== 'string' || !isHash(item.hash)))
    || (item.stage === 'awaiting-wallet' && item.hash !== undefined)) throw new Error('Invalid ETH operation record')
  if (item.kind === 'erc20') {
    const asset = typeof item.assetId === 'string' ? getSupportedErc20Asset(WRITE_CHAIN.id, item.assetId) : undefined
    if (!asset || typeof item.tokenAddress !== 'string' || item.tokenAddress.toLowerCase() !== asset.address.toLowerCase()
      || item.decimals !== asset.decimals) throw new Error('Unsupported transfer asset')
  } else if (item.kind !== 'native' || item.tokenAddress !== undefined || item.assetId !== undefined || item.decimals !== undefined) {
    throw new Error('Invalid transfer asset')
  }
  const replacement = item.replacement as Record<string, unknown> | undefined
  if (replacement !== undefined && (!replacement || typeof replacement !== 'object'
    || item.stage === 'awaiting-wallet'
    || typeof replacement.originalHash !== 'string' || !isHash(replacement.originalHash)
    || replacement.originalHash.toLowerCase() === String(item.hash).toLowerCase()
    || typeof replacement.nonce !== 'number' || !Number.isSafeInteger(replacement.nonce) || replacement.nonce < 0
    || !['repriced', 'cancelled', 'replaced'].includes(String(replacement.reason)))) throw new Error('Invalid ETH replacement record')
  if ((['cancelled', 'replaced'].includes(String(item.stage)) && replacement?.reason !== item.stage)
    || (['confirmed', 'reverted'].includes(String(item.stage)) && replacement && replacement.reason !== 'repriced')) throw new Error('Invalid ETH replacement stage')
  return item as unknown as TransferOperation
}

export function writeTransferOperation(storage: Pick<Storage, 'setItem' | 'removeItem'>, operation: TransferOperation | null) {
  // 阶段和 Hash 存在同一条记录；不按时间直接丢弃未决交易。
  if (operation) storage.setItem(TRANSFER_OPERATION_KEY, JSON.stringify(operation))
  else storage.removeItem(TRANSFER_OPERATION_KEY)
}
