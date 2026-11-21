import { isAddress, isHash, zeroAddress, type Address, type Hash } from 'viem'
import { WRITE_CHAIN } from './chains'

export const NATIVE_OPERATION_KEY = 'bullet:eth-operation:v1'
interface OperationBase {
  version: 1
  id: string
  account: Address
  chainId: typeof WRITE_CHAIN.id
  recipient: Address
  value: string
  createdAt: number
}
export type NativeTransferOperation = OperationBase & (
  | { stage: 'awaiting-wallet' }
  | {
    stage: 'submitted' | 'confirmed' | 'reverted' | 'cancelled' | 'replaced'
    hash: Hash
    replacement?: { originalHash: Hash; nonce: number; reason: 'repriced' | 'cancelled' | 'replaced' }
  }
)

export function readNativeTransferOperation(storage: Pick<Storage, 'getItem'>): NativeTransferOperation | null {
  const raw = storage.getItem(NATIVE_OPERATION_KEY)
  if (!raw) return null
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object') throw new Error('Invalid ETH operation record')
  const item = value as Record<string, unknown>
  if (item.version !== 1 || typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 100
    || typeof item.account !== 'string' || !isAddress(item.account)
    || item.chainId !== WRITE_CHAIN.id || typeof item.recipient !== 'string' || !isAddress(item.recipient)
    || item.recipient.toLowerCase() === zeroAddress
    || typeof item.value !== 'string' || !/^[1-9]\d{0,77}$/.test(item.value) || BigInt(item.value) >= BigInt(2) ** BigInt(256)
    || typeof item.createdAt !== 'number' || !Number.isSafeInteger(item.createdAt) || item.createdAt < 0
    || !['awaiting-wallet', 'submitted', 'confirmed', 'reverted', 'cancelled', 'replaced'].includes(String(item.stage))
    || (item.stage !== 'awaiting-wallet' && (typeof item.hash !== 'string' || !isHash(item.hash)))
    || (item.stage === 'awaiting-wallet' && item.hash !== undefined)) throw new Error('Invalid ETH operation record')
  const replacement = item.replacement as Record<string, unknown> | undefined
  if (replacement !== undefined && (!replacement || typeof replacement !== 'object'
    || item.stage === 'awaiting-wallet'
    || typeof replacement.originalHash !== 'string' || !isHash(replacement.originalHash)
    || replacement.originalHash.toLowerCase() === String(item.hash).toLowerCase()
    || typeof replacement.nonce !== 'number' || !Number.isSafeInteger(replacement.nonce) || replacement.nonce < 0
    || !['repriced', 'cancelled', 'replaced'].includes(String(replacement.reason)))) throw new Error('Invalid ETH replacement record')
  if ((['cancelled', 'replaced'].includes(String(item.stage)) && replacement?.reason !== item.stage)
    || (['confirmed', 'reverted'].includes(String(item.stage)) && replacement && replacement.reason !== 'repriced')) throw new Error('Invalid ETH replacement stage')
  return value as NativeTransferOperation
}

export function writeNativeTransferOperation(storage: Pick<Storage, 'setItem' | 'removeItem'>, operation: NativeTransferOperation | null) {
  // 阶段和 Hash 存在同一条记录；不按时间直接丢弃未决交易。
  if (operation) storage.setItem(NATIVE_OPERATION_KEY, JSON.stringify(operation))
  else storage.removeItem(NATIVE_OPERATION_KEY)
}
