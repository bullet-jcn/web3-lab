import { describe, expect, it, vi } from 'vitest'
import type { PublicClient, ReplacementReturnType, Transaction, TransactionReceipt } from 'viem'
import { NativeTransferReceiptMismatchError, waitForNativeTransferReceipt, type SubmittedNativeTransfer } from './nativeTransferReceipt'

const account = '0x1111111111111111111111111111111111111111'
const recipient = '0x2222222222222222222222222222222222222222'
const hash = `0x${'a'.repeat(64)}` as const
const newHash = `0x${'b'.repeat(64)}` as const
const operation: SubmittedNativeTransfer = { version: 1, id: 'one', account, recipient, chainId: 11155111, value: '100', createdAt: 1, stage: 'submitted', hash }
const original = { hash, from: account, to: recipient, value: BigInt(100), nonce: 7, input: '0x' } as unknown as Transaction

function clientFor(transaction = original, replacement?: ReplacementReturnType, status = 'success') {
  const receipt = { transactionHash: transaction.hash, status } as TransactionReceipt
  return {
    waitForTransactionReceipt: vi.fn(async (options: { onReplaced?: (replacement: ReplacementReturnType) => void }) => {
      if (replacement) options.onReplaced?.(replacement)
      return receipt
    }),
    getTransaction: vi.fn(async () => transaction),
  } as unknown as Pick<PublicClient, 'waitForTransactionReceipt' | 'getTransaction'>
}
const signal = () => new AbortController().signal

describe('verified ETH receipts and replacements', () => {
  it.each(['success', 'reverted'])('preserves the raw %s outcome', async status => {
    const result = await waitForNativeTransferReceipt(clientFor(original, undefined, status), operation, signal())
    expect(result.completed.stage).toBe(status === 'success' ? 'confirmed' : 'reverted')
  })

  it.each([
    { stage: 'confirmed', transaction: { ...original, hash: newHash } },
    { stage: 'cancelled', transaction: { ...original, hash: newHash, to: account, value: BigInt(0) } },
    { stage: 'replaced', transaction: { ...original, hash: newHash, value: BigInt(200) } },
    { stage: 'replaced', transaction: { ...original, hash: newHash, input: '0x1234' } },
  ] as const)('classifies $stage by the mined payload, rather than trusting a successful replacement receipt', async ({ stage, transaction }) => {
    const replacement = { reason: 'repriced', replacedTransaction: original, transaction, transactionReceipt: { transactionHash: newHash, status: 'success' } } as ReplacementReturnType
    const client = clientFor(transaction, replacement)
    const result = await waitForNativeTransferReceipt(client, operation, signal())
    expect(result.completed).toMatchObject({ stage, hash: newHash, replacement: { originalHash: hash, nonce: 7 } })
    // 新 Hash 与 nonce 也落盘，刷新后直接验证替换交易，不依赖节点仍保留旧 Pending。
    const restored = { ...result.completed, stage: 'submitted' as const }
    const afterReload = await waitForNativeTransferReceipt(clientFor(transaction), restored, signal())
    expect(afterReload.completed).toEqual(result.completed)
  })

  it.each([
    { ...original, to: account }, { ...original, from: recipient },
    { ...original, value: BigInt(101) }, { ...original, input: '0x1234' }, { ...original, hash: newHash },
  ] as const)('rejects an unproven change to the original transfer %#', async transaction => {
    await expect(waitForNativeTransferReceipt(clientFor(transaction), operation, signal())).rejects.toBeInstanceOf(NativeTransferReceiptMismatchError)
  })

  it('requires a matching sender and nonce as evidence of replacement', async () => {
    const transaction = { ...original, hash: newHash, nonce: 8 }
    const replacement = { replacedTransaction: original, transaction, transactionReceipt: { transactionHash: newHash } } as ReplacementReturnType
    await expect(waitForNativeTransferReceipt(clientFor(transaction, replacement), operation, signal())).rejects.toBeInstanceOf(NativeTransferReceiptMismatchError)
  })

  it('does not return a result after the observer has been removed', async () => {
    const abort = new AbortController()
    const client = clientFor()
    abort.abort()
    await expect(waitForNativeTransferReceipt(client, operation, abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(client.getTransaction).not.toHaveBeenCalled()
  })
})
