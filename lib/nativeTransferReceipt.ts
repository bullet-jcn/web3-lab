import { isHash, type PublicClient, type ReplacementReturnType, type Transaction } from 'viem'
import type { NativeTransferOperation } from './nativeTransferOperationStorage'

export type SubmittedNativeTransfer = Extract<NativeTransferOperation, { hash: unknown }>
export interface NativeTransferReceiptResult {
  watched: SubmittedNativeTransfer
  completed: SubmittedNativeTransfer
}
export class NativeTransferReceiptMismatchError extends Error {
  constructor() { super('Transaction does not match the tracked ETH transfer') }
}

function matchesPayment(transaction: Transaction, operation: NativeTransferOperation) {
  return transaction.from.toLowerCase() === operation.account.toLowerCase()
    && transaction.to?.toLowerCase() === operation.recipient.toLowerCase()
    && transaction.value === BigInt(operation.value) && transaction.input === '0x'
}

export async function waitForNativeTransferReceipt(
  client: Pick<PublicClient, 'waitForTransactionReceipt' | 'getTransaction'>,
  watched: SubmittedNativeTransfer,
  signal: AbortSignal,
): Promise<NativeTransferReceiptResult> {
  let replacement: ReplacementReturnType | undefined
  // 只观察已有 Hash；等待不持有写锁，也不会请求钱包签名。超时后由用户恢复查询。
  const receipt = await client.waitForTransactionReceipt({
    hash: watched.hash, confirmations: 1, timeout: 120_000, pollingInterval: 4_000, retryCount: 2,
    onReplaced: result => { replacement = result },
  })
  signal.throwIfAborted()
  const transaction = await client.getTransaction({ hash: receipt.transactionHash })
  signal.throwIfAborted()
  const mismatch = () => { throw new NativeTransferReceiptMismatchError() }
  if (!isHash(receipt.transactionHash) || transaction.hash.toLowerCase() !== receipt.transactionHash.toLowerCase()
    || transaction.from.toLowerCase() !== watched.account.toLowerCase()
    || !['success', 'reverted'].includes(receipt.status)) mismatch()

  let metadata = watched.replacement
  if (replacement) {
    const previous = replacement.replacedTransaction
    if (previous.hash.toLowerCase() !== watched.hash.toLowerCase()
      || previous.from.toLowerCase() !== watched.account.toLowerCase()
      || previous.nonce !== transaction.nonce
      || replacement.transaction.hash.toLowerCase() !== transaction.hash.toLowerCase()
      || replacement.transactionReceipt.transactionHash.toLowerCase() !== transaction.hash.toLowerCase()
      || (metadata ? previous.nonce !== metadata.nonce : !matchesPayment(previous, watched))) mismatch()
    metadata = { originalHash: metadata?.originalHash ?? watched.hash, nonce: transaction.nonce, reason: 'replaced' }
  } else if (receipt.transactionHash.toLowerCase() !== watched.hash.toLowerCase()) mismatch()

  // 回执成功只证明当前 Hash 执行成功；同 nonce 的取消/改付不能算原转账成功。
  if (metadata) {
    if (transaction.nonce !== metadata.nonce) mismatch()
    const reason = matchesPayment(transaction, watched) ? 'repriced'
      : transaction.to?.toLowerCase() === watched.account.toLowerCase() && transaction.value === BigInt(0) && transaction.input === '0x'
        ? 'cancelled' : 'replaced'
    metadata = { ...metadata, reason }
  } else if (!matchesPayment(transaction, watched)) mismatch()

  return {
    watched,
    completed: {
      ...watched, hash: receipt.transactionHash,
      stage: metadata && metadata.reason !== 'repriced' ? metadata.reason : receipt.status === 'success' ? 'confirmed' : 'reverted',
      ...(metadata ? { replacement: metadata } : {}),
    },
  }
}
