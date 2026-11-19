import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseEther, TransactionReceiptNotFoundError } from 'viem'
import { useNativeTransferOperation } from './useNativeTransferOperation'
import { NATIVE_OPERATION_KEY, readNativeTransferOperation, writeNativeTransferOperation, type NativeTransferOperation } from '@/lib/nativeTransferOperationStorage'
import { createTransferReview } from '@/lib/transferReview'

const ACCOUNT = '0x1111111111111111111111111111111111111111'
const RECIPIENT = '0x2222222222222222222222222222222222222222'
const HASH = `0x${'a'.repeat(64)}` as const
const mocks = vi.hoisted(() => ({
  connection: { status: 'connected', address: '0x1111111111111111111111111111111111111111', chainId: 11155111, connector: { uid: 'wallet-a' } },
  getBalance: vi.fn(), estimateGas: vi.fn(), estimateFeesPerGas: vi.fn(), sendTransaction: vi.fn(), getTransaction: vi.fn(), getTransactionReceipt: vi.fn(),
}))
vi.mock('wagmi', () => ({
  useConfig: () => ({}),
  usePublicClient: () => ({ getBalance: mocks.getBalance, estimateGas: mocks.estimateGas, estimateFeesPerGas: mocks.estimateFeesPerGas, getTransaction: mocks.getTransaction, getTransactionReceipt: mocks.getTransactionReceipt }),
}))
vi.mock('wagmi/actions', () => ({ getConnection: () => mocks.connection, sendTransaction: (...args: unknown[]) => mocks.sendTransaction(...args) }))
const review = createTransferReview({
  kind: 'native', account: ACCOUNT, contextKey: `11155111:${ACCOUNT}:wallet-a`, chainId: 11155111,
  chainName: 'Sepolia', recipient: RECIPIENT, value: parseEther('0.1'), displayAmount: '0.1', symbol: 'ETH',
  balance: parseEther('1'), gas: BigInt(21000), maxFeePerGas: BigInt(2000000000), maxPriorityFeePerGas: BigInt(1000000000), gasCostLimit: BigInt(42000000000000),
})
const awaiting: NativeTransferOperation = { version: 1, id: 'operation-1', account: ACCOUNT, chainId: 11155111, recipient: RECIPIENT, value: parseEther('0.1').toString(), createdAt: 1000, stage: 'awaiting-wallet' }
const submitted: NativeTransferOperation = { ...awaiting, stage: 'submitted', hash: HASH }
async function setup() {
  const view = renderHook(useNativeTransferOperation)
  await waitFor(() => expect(view.result.current.loaded).toBe(true))
  return view
}

describe('ETH submission and receipt checks', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); vi.resetAllMocks(); window.localStorage.clear()
    Object.assign(mocks.connection, { status: 'connected', address: ACCOUNT, chainId: 11155111, connector: { uid: 'wallet-a' } })
    mocks.getBalance.mockResolvedValue(parseEther('1'))
    mocks.estimateGas.mockResolvedValue(BigInt(21000))
    mocks.estimateFeesPerGas.mockResolvedValue({ maxFeePerGas: BigInt(2000000000), maxPriorityFeePerGas: BigInt(1000000000) })
    mocks.sendTransaction.mockResolvedValue(HASH)
    mocks.getTransaction.mockResolvedValue({ hash: HASH, from: ACCOUNT, to: RECIPIENT, value: parseEther('0.1') })
    mocks.getTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH })
  })

  it('saves the marker before calling the wallet and binds the exact reviewed request', async () => {
    mocks.sendTransaction.mockImplementation(async () => {
      expect(readNativeTransferOperation(window.localStorage)?.stage).toBe('awaiting-wallet')
      return HASH
    })
    const { result } = await setup()
    await act(async () => { await Promise.all([result.current.submit(review), result.current.submit(review)]) })
    expect(mocks.sendTransaction).toHaveBeenCalledTimes(1)
    expect(mocks.sendTransaction).toHaveBeenCalledWith({}, expect.objectContaining({ account: ACCOUNT, chainId: 11155111, connector: mocks.connection.connector, to: RECIPIENT, value: review.value, gas: review.gas, maxFeePerGas: review.maxFeePerGas, maxPriorityFeePerGas: review.maxPriorityFeePerGas }))
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH, account: ACCOUNT })
    expect(readNativeTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH })
  })

  it.each(['identity', 'fees', 'balance'])('requires a new review when %s changes', async condition => {
    if (condition === 'identity') mocks.connection.address = RECIPIENT
    if (condition === 'fees') mocks.estimateFeesPerGas.mockResolvedValue({ maxFeePerGas: BigInt(3000000000), maxPriorityFeePerGas: BigInt(1000000000) })
    if (condition === 'balance') mocks.getBalance.mockResolvedValue(parseEther('0.1'))
    const { result } = await setup()
    await act(async () => { await result.current.submit(review) })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    expect(result.current.notice).toContain('重新预览')
  })

  it('does not lose the original hash when the wallet changes during confirmation', async () => {
    let resolve!: (hash: string) => void
    mocks.sendTransaction.mockReturnValue(new Promise<string>(done => { resolve = done }))
    const { result } = await setup()
    act(() => { void result.current.submit(review) })
    await waitFor(() => expect(mocks.sendTransaction).toHaveBeenCalledTimes(1))
    mocks.connection.address = RECIPIENT; mocks.connection.chainId = 1
    await act(async () => { resolve(HASH) })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH, account: ACCOUNT, chainId: 11155111 })
  })

  it('clears only a definite user rejection, while retaining uncertain transport results', async () => {
    mocks.sendTransaction.mockRejectedValueOnce(Object.assign(new Error('rejected'), { code: 4001 }))
    const { result } = await setup()
    await act(async () => { await result.current.submit(review) })
    expect(result.current.operation).toBeNull()
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
    mocks.sendTransaction.mockRejectedValueOnce(new Error('network connection lost'))
    await act(async () => { await result.current.submit(review) })
    expect(result.current.operation?.stage).toBe('awaiting-wallet')
    await act(async () => { await result.current.submit(review) })
    expect(mocks.sendTransaction).toHaveBeenCalledTimes(2)
  })

  it('blocks sending if the initial marker cannot be persisted', async () => {
    const { result } = await setup()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await act(async () => { await result.current.submit(review) })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    expect(result.current.notice).toContain('已阻止本次发送')
  })

  it('preserves the in-memory hash if saving the wallet result fails', async () => {
    const { result } = await setup()
    const original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === NATIVE_OPERATION_KEY && JSON.parse(value).stage === 'submitted') throw new Error('quota')
      original.call(this, key, value)
    })
    await act(async () => { await result.current.submit(review) })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(result.current.notice).toContain('记录交易 Hash')
  })

  it.each(['success', 'reverted'])('checks a restored hash against chain data and records %s', async status => {
    writeNativeTransferOperation(window.localStorage, { ...submitted, stage: 'confirmed' })
    mocks.getTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    expect(result.current.operation?.stage).toBe('submitted')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe(status === 'success' ? 'confirmed' : 'reverted')
    await act(async () => { result.current.finish() })
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
  })

  it('retains submitted records on missing receipts or RPC errors', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    const { result } = await setup()
    mocks.getTransactionReceipt.mockRejectedValueOnce(new TransactionReceiptNotFoundError({ hash: HASH }))
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe('submitted')
    mocks.getTransactionReceipt.mockRejectedValueOnce(new Error('RPC unavailable'))
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe('submitted')
    expect(result.current.notice).toContain('交易记录已保留')
  })

  it('does not accept different chain transaction contents or malformed saved records', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    mocks.getTransaction.mockResolvedValue({ from: ACCOUNT, to: RECIPIENT, value: BigInt(1) })
    const view = await setup()
    await act(async () => { await view.result.current.checkReceipt() })
    expect(view.result.current.operation?.stage).toBe('submitted')
    expect(view.result.current.notice).toContain('不一致')
    view.unmount()
    window.localStorage.setItem(NATIVE_OPERATION_KEY, '{invalid')
    const second = renderHook(useNativeTransferOperation)
    await waitFor(() => expect(second.result.current.notice).toContain('无法读取交易记录'))
    expect(second.result.current.loaded).toBe(false)
  })

  it('recovers a hash after refresh without sending again, even before a receipt exists', async () => {
    writeNativeTransferOperation(window.localStorage, awaiting)
    mocks.connection.address = RECIPIENT; mocks.connection.chainId = 1
    mocks.getTransactionReceipt.mockRejectedValueOnce(new TransactionReceiptNotFoundError({ hash: HASH }))
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt('invalid') })
    expect(mocks.getTransaction).not.toHaveBeenCalled()
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(readNativeTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH, account: ACCOUNT, chainId: 11155111 })
    expect(result.current.notice).toContain('尚未取得回执')
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe('confirmed')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('does not attach a hash whose transaction does not match the saved recipient', async () => {
    writeNativeTransferOperation(window.localStorage, awaiting)
    mocks.getTransaction.mockResolvedValue({ hash: HASH, from: ACCOUNT, to: ACCOUNT, value: parseEther('0.1') })
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(result.current.operation?.stage).toBe('awaiting-wallet')
    expect(mocks.getTransactionReceipt).not.toHaveBeenCalled()
    expect(result.current.notice).toContain('不一致')
  })

  it('can remove an unresolved local marker without a wallet request, but not a submitted hash', async () => {
    writeNativeTransferOperation(window.localStorage, awaiting)
    const first = await setup()
    act(() => { first.result.current.discardUnresolved() })
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
    first.unmount()
    writeNativeTransferOperation(window.localStorage, submitted)
    const second = await setup()
    act(() => { second.result.current.discardUnresolved() })
    expect(second.result.current.operation?.stage).toBe('submitted')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })
})
