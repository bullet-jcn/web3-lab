import { describe, expect, it, vi } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, type PublicClient, type ReplacementReturnType, type Transaction, type TransactionReceipt } from 'viem'
import { TransferReceiptMismatchError, transferPayload, verifyTransferReceipt, waitForTransferReceipt, type TrackedTransfer } from './transferReceipt'
import { erc20Abi } from 'viem'
import { SEPOLIA_USDC_ASSET as asset } from './assetRegistry'

const account = '0x1111111111111111111111111111111111111111'
const recipient = '0x2222222222222222222222222222222222222222'
const hash = `0x${'a'.repeat(64)}` as const
const newHash = `0x${'b'.repeat(64)}` as const
const operation: TrackedTransfer = { version: 2, kind: 'native', id: 'one', account, recipient, chainId: 11155111, amount: '100', createdAt: 1, stage: 'submitted', hash }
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
const token: TrackedTransfer = { ...operation, kind: 'erc20', assetId: 'usdc', tokenAddress: asset.address, decimals: 6, amount: '1250000' }
const tokenTransaction = { ...original, ...transferPayload(token), input: transferPayload(token).data } as Transaction
const tokenLog = { address: asset.address, topics: encodeEventTopics({ abi: erc20Abi, eventName: 'Transfer', args: { from: account, to: recipient } }), data: encodeAbiParameters([{ type: 'uint256' }], [BigInt(1250000)]) }
const tokenReceipt = { transactionHash: hash, status: 'success', logs: [tokenLog] } as TransactionReceipt

describe('verified ETH receipts and replacements', () => {
  it.each(['success', 'reverted'])('preserves the raw %s outcome', async status => {
    const result = await waitForTransferReceipt(clientFor(original, undefined, status), operation, signal())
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
    const result = await waitForTransferReceipt(client, operation, signal())
    expect(result.completed).toMatchObject({ stage, hash: newHash, replacement: { originalHash: hash, nonce: 7 } })
    // 新 Hash 与 nonce 也落盘，刷新后直接验证替换交易，不依赖节点仍保留旧 Pending。
    const restored = { ...result.completed, stage: 'submitted' as const }
    const afterReload = await waitForTransferReceipt(clientFor(transaction), restored, signal())
    expect(afterReload.completed).toEqual(result.completed)
  })

  it.each([
    { ...original, to: account }, { ...original, from: recipient },
    { ...original, value: BigInt(101) }, { ...original, input: '0x1234' }, { ...original, hash: newHash },
  ] as const)('rejects an unproven change to the original transfer %#', async transaction => {
    await expect(waitForTransferReceipt(clientFor(transaction), operation, signal())).rejects.toBeInstanceOf(TransferReceiptMismatchError)
  })

  it('requires a matching sender and nonce as evidence of replacement', async () => {
    const transaction = { ...original, hash: newHash, nonce: 8 }
    const replacement = { replacedTransaction: original, transaction, transactionReceipt: { transactionHash: newHash } } as ReplacementReturnType
    await expect(waitForTransferReceipt(clientFor(transaction, replacement), operation, signal())).rejects.toBeInstanceOf(TransferReceiptMismatchError)
  })

  it('does not return a result after the observer has been removed', async () => {
    const abort = new AbortController()
    const client = clientFor()
    abort.abort()
    await expect(waitForTransferReceipt(client, operation, abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(client.getTransaction).not.toHaveBeenCalled()
  })

  it('accepts the exact USDC call and matching token event, while Revert requires no Transfer log', () => {
    expect(verifyTransferReceipt(token, tokenTransaction, tokenReceipt).completed.stage).toBe('confirmed')
    expect(verifyTransferReceipt(token, tokenTransaction, { ...tokenReceipt, status: 'reverted', logs: [] }).completed.stage).toBe('reverted')
  })

  it.each(['missing', 'contract', 'sender', 'recipient', 'amount'] as const)('does not report USDC success for %s Transfer evidence', field => {
    const patch = field === 'contract' ? { address: account }
      : field === 'amount' ? { data: encodeAbiParameters([{ type: 'uint256' }], [BigInt(1250001)]) }
      : field === 'sender' || field === 'recipient' ? { topics: encodeEventTopics({ abi: erc20Abi, eventName: 'Transfer', args: { from: field === 'sender' ? recipient : account, to: field === 'recipient' ? account : recipient } }) } : {}
    const receipt = { ...tokenReceipt, logs: field === 'missing' ? [] : [{ ...tokenLog, ...patch }] } as TransactionReceipt
    expect(() => verifyTransferReceipt(token, tokenTransaction, receipt)).toThrow(TransferReceiptMismatchError)
  })

  it.each(['repriced', 'cancelled', 'replaced'] as const)('classifies USDC %s replacements and restores their latest hash', reason => {
    const transaction = { ...tokenTransaction, hash: newHash,
      ...(reason === 'cancelled' ? { to: account, value: BigInt(0), input: '0x' } as const : reason === 'replaced' ? { input: '0x1234' as const } : {}),
    }
    const receipt = { ...tokenReceipt, transactionHash: newHash, logs: reason === 'repriced' ? tokenReceipt.logs : [] }
    const replacement = { reason, replacedTransaction: tokenTransaction, transaction, transactionReceipt: receipt } as ReplacementReturnType
    const completed = verifyTransferReceipt(token, transaction, receipt, replacement).completed
    expect(completed).toMatchObject({ hash: newHash, stage: reason === 'repriced' ? 'confirmed' : reason, replacement: { originalHash: hash, nonce: original.nonce } })
    expect(verifyTransferReceipt({ ...completed, stage: 'submitted' }, transaction, receipt).completed).toEqual(completed)
  })
})
