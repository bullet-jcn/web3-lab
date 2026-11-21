import { encodeFunctionData, erc20Abi, isHash, parseEventLogs, type PublicClient, type ReplacementReturnType, type Transaction, type TransactionReceipt } from 'viem'
import type { TransferOperation } from './transferOperationStorage'

export type TrackedTransfer = Extract<TransferOperation, { hash: unknown }>
export interface TransferReceiptResult {
  watched: TrackedTransfer
  completed: TrackedTransfer
}
export class TransferReceiptMismatchError extends Error {
  constructor(readonly issue: 'identity' | 'transfer-log' = 'identity') { super('Transaction evidence does not match the tracked transfer') }
}

export function transferPayload(operation: TransferOperation) {
  return operation.kind === 'native'
    ? { to: operation.recipient, value: BigInt(operation.amount), data: '0x' as const }
    : { to: operation.tokenAddress, value: BigInt(0), data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [operation.recipient, BigInt(operation.amount)] }) }
}

export function matchesTransfer(transaction: Transaction, operation: TransferOperation) {
  const payload = transferPayload(operation)
  return transaction.from.toLowerCase() === operation.account.toLowerCase()
    && transaction.to?.toLowerCase() === payload.to.toLowerCase()
    && transaction.value === payload.value && transaction.input.toLowerCase() === payload.data.toLowerCase()
}

export async function waitForTransferReceipt(
  client: Pick<PublicClient, 'waitForTransactionReceipt' | 'getTransaction'>,
  watched: TrackedTransfer,
  signal: AbortSignal,
): Promise<TransferReceiptResult> {
  let replacement: ReplacementReturnType | undefined
  // 只观察已有 Hash；等待不持有写锁，也不会请求钱包签名。超时后由用户恢复查询。
  const receipt = await client.waitForTransactionReceipt({
    hash: watched.hash, confirmations: 1, timeout: 120_000, pollingInterval: 4_000, retryCount: 2,
    onReplaced: result => { replacement = result },
  })
  signal.throwIfAborted()
  const transaction = await client.getTransaction({ hash: receipt.transactionHash })
  signal.throwIfAborted()
  return verifyTransferReceipt(watched, transaction, receipt, replacement)
}

export function verifyTransferReceipt(watched: TrackedTransfer, transaction: Transaction, receipt: TransactionReceipt, replacement?: ReplacementReturnType): TransferReceiptResult {
  const mismatch = () => { throw new TransferReceiptMismatchError() }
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
      || (metadata ? previous.nonce !== metadata.nonce : !matchesTransfer(previous, watched))) mismatch()
    metadata = { originalHash: metadata?.originalHash ?? watched.hash, nonce: transaction.nonce, reason: 'replaced' }
  } else if (receipt.transactionHash.toLowerCase() !== watched.hash.toLowerCase()) mismatch()

  // 回执成功只证明当前 Hash 执行成功；同 nonce 的取消/改付不能算原转账成功。
  if (metadata) {
    if (transaction.nonce !== metadata.nonce) mismatch()
    const reason = matchesTransfer(transaction, watched) ? 'repriced'
      : transaction.to?.toLowerCase() === watched.account.toLowerCase() && transaction.value === BigInt(0) && transaction.input === '0x'
        ? 'cancelled' : 'replaced'
    metadata = { ...metadata, reason }
  } else if (!matchesTransfer(transaction, watched)) mismatch()

  if (watched.kind === 'erc20' && receipt.status === 'success' && (!metadata || metadata.reason === 'repriced')) {
    // 回执成功不等于代币已转账；只认登记合约发出的、与本次支付一致的事件。
    const logs = parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', logs: receipt.logs, strict: true })
    const transferred = logs.some(log => log.address.toLowerCase() === watched.tokenAddress.toLowerCase()
      && log.args.from.toLowerCase() === watched.account.toLowerCase()
      && log.args.to.toLowerCase() === watched.recipient.toLowerCase() && log.args.value === BigInt(watched.amount))
    if (!transferred) throw new TransferReceiptMismatchError('transfer-log')
  }

  return {
    watched,
    completed: {
      ...watched, hash: receipt.transactionHash,
      stage: metadata && metadata.reason !== 'repriced' ? metadata.reason : receipt.status === 'success' ? 'confirmed' : 'reverted',
      ...(metadata ? { replacement: metadata } : {}),
    },
  }
}
