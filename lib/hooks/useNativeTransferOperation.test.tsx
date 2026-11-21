import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseEther, TransactionReceiptNotFoundError, WaitForTransactionReceiptTimeoutError } from 'viem'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getBalanceQueryKey } from 'wagmi/query'
import type { ReactNode } from 'react'
import { useNativeTransferOperation } from './useNativeTransferOperation'
import { NATIVE_OPERATION_KEY, readNativeTransferOperation, writeNativeTransferOperation, type NativeTransferOperation } from '@/lib/nativeTransferOperationStorage'
import { createTransferReview } from '@/lib/transferReview'

const ACCOUNT = '0x1111111111111111111111111111111111111111'
const RECIPIENT = '0x2222222222222222222222222222222222222222'
const HASH = `0x${'a'.repeat(64)}` as const
const mocks = vi.hoisted(() => ({
  connection: { status: 'connected', address: '0x1111111111111111111111111111111111111111', chainId: 11155111, connector: { uid: 'wallet-a' } },
  getBalance: vi.fn(), estimateGas: vi.fn(), estimateFeesPerGas: vi.fn(), sendTransaction: vi.fn(), getTransaction: vi.fn(), getTransactionReceipt: vi.fn(), waitForTransactionReceipt: vi.fn(),
}))
vi.mock('wagmi', () => ({
  useConfig: () => ({}),
  usePublicClient: () => ({ getBalance: mocks.getBalance, estimateGas: mocks.estimateGas, estimateFeesPerGas: mocks.estimateFeesPerGas, getTransaction: mocks.getTransaction, getTransactionReceipt: mocks.getTransactionReceipt, waitForTransactionReceipt: mocks.waitForTransactionReceipt }),
}))
vi.mock('wagmi/actions', () => ({ getConnection: () => mocks.connection, sendTransaction: (...args: unknown[]) => mocks.sendTransaction(...args) }))
const review = createTransferReview({
  kind: 'native', account: ACCOUNT, contextKey: `11155111:${ACCOUNT}:wallet-a`, chainId: 11155111,
  chainName: 'Sepolia', recipient: RECIPIENT, value: parseEther('0.1'), displayAmount: '0.1', symbol: 'ETH',
  balance: parseEther('1'), gas: BigInt(21000), maxFeePerGas: BigInt(2000000000), maxPriorityFeePerGas: BigInt(1000000000), gasCostLimit: BigInt(42000000000000),
})
const awaiting: NativeTransferOperation = { version: 1, id: 'operation-1', account: ACCOUNT, chainId: 11155111, recipient: RECIPIENT, value: parseEther('0.1').toString(), createdAt: 1000, stage: 'awaiting-wallet' }
const submitted: NativeTransferOperation = { ...awaiting, stage: 'submitted', hash: HASH }
let queryClient: QueryClient
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
async function setup() {
  const view = renderHook(useNativeTransferOperation, { wrapper: Wrapper })
  await waitFor(() => expect(view.result.current.restoreState).toBe('ready'))
  return view
}

describe('ETH submission and receipt checks', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); vi.resetAllMocks(); window.localStorage.clear()
    queryClient = new QueryClient()
    let held = false
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
      request: vi.fn(async (name: string, options: LockOptions, callback: LockGrantedCallback<unknown>) => {
        if (held && options.ifAvailable) return callback(null)
        held = true
        try { return await callback({ name, mode: 'exclusive' }) } finally { held = false }
      }),
    } })
    Object.assign(mocks.connection, { status: 'connected', address: ACCOUNT, chainId: 11155111, connector: { uid: 'wallet-a' } })
    mocks.getBalance.mockResolvedValue(parseEther('1'))
    mocks.estimateGas.mockResolvedValue(BigInt(21000))
    mocks.estimateFeesPerGas.mockResolvedValue({ maxFeePerGas: BigInt(2000000000), maxPriorityFeePerGas: BigInt(1000000000) })
    mocks.sendTransaction.mockResolvedValue(HASH)
    mocks.getTransaction.mockResolvedValue({ hash: HASH, from: ACCOUNT, to: RECIPIENT, value: parseEther('0.1'), input: '0x', nonce: 0 })
    mocks.getTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH })
    mocks.waitForTransactionReceipt.mockImplementation(() => new Promise(() => {}))
  })

  it.each(['success', 'reverted'] as const)('automatically restores a known hash and accepts its %s receipt on the original chain', async status => {
    writeNativeTransferOperation(window.localStorage, submitted)
    Object.assign(mocks.connection, { address: RECIPIENT, chainId: 1 })
    mocks.waitForTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    await waitFor(() => expect(result.current.operation?.stage).toBe(status === 'success' ? 'confirmed' : 'reverted'))
    expect(readNativeTransferOperation(window.localStorage)?.stage).toBe(result.current.operation?.stage)
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledWith(expect.objectContaining({ hash: HASH, timeout: 120_000 }))
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('keeps the known hash on timeout and resumes without asking the wallet again', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockRejectedValueOnce(new WaitForTransactionReceiptTimeoutError({ hash: HASH }))
    const { result } = await setup()
    await waitFor(() => expect(result.current.trackingState).toBe('paused'))
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1)
    mocks.waitForTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH })
    act(() => { result.current.retryTracking() })
    await waitFor(() => expect(result.current.operation?.stage).toBe('confirmed'))
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('retries a network error once, then pauses while preserving the record', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockRejectedValue(new Error('offline'))
    const { result } = await setup()
    await waitFor(() => expect(result.current.trackingState).toBe('paused'), { timeout: 3500 })
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(2)
    expect(readNativeTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH })
  })

  it('does not automatically query or send an interrupted request without a hash', async () => {
    writeNativeTransferOperation(window.localStorage, awaiting)
    await setup()
    expect(mocks.waitForTransactionReceipt).not.toHaveBeenCalled()
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('waits without holding a write lock and drops a result after unmount', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    let resolve!: (value: unknown) => void
    mocks.waitForTransactionReceipt.mockImplementation(() => new Promise(done => { resolve = done }))
    const view = await setup()
    await waitFor(() => expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1))
    expect(navigator.locks.request).not.toHaveBeenCalled()
    view.unmount()
    await act(async () => { resolve({ status: 'success', transactionHash: HASH }) })
    expect(readNativeTransferOperation(window.localStorage)).toEqual(submitted)
    expect(mocks.getTransaction).not.toHaveBeenCalled()
  })

  it('persists a verified cancellation and allows a new transfer only after completion', async () => {
    const replacementHash = `0x${'b'.repeat(64)}` as const
    const original = { hash: HASH, from: ACCOUNT, to: RECIPIENT, value: review.value, input: '0x', nonce: 7 }
    const transaction = { ...original, hash: replacementHash, to: ACCOUNT, value: BigInt(0) }
    const receipt = { status: 'success', transactionHash: replacementHash }
    writeNativeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ replacedTransaction: original, transaction, transactionReceipt: receipt, reason: 'cancelled' })
      return receipt
    })
    mocks.getTransaction.mockResolvedValue(transaction)
    const { result } = await setup()
    await waitFor(() => expect(result.current.operation?.stage).toBe('cancelled'))
    expect(readNativeTransferOperation(window.localStorage)).toMatchObject({ stage: 'cancelled', hash: replacementHash, replacement: { originalHash: HASH, nonce: 7 } })
    await act(async () => { await result.current.finish() })
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('does not commit a late receipt over a newer operation in storage', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    let resolve!: (value: unknown) => void
    mocks.waitForTransactionReceipt.mockImplementation(() => new Promise(done => { resolve = done }))
    const { result } = await setup()
    await waitFor(() => expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1))
    const newer = { ...awaiting, id: 'newer-operation' }
    writeNativeTransferOperation(window.localStorage, newer)
    await act(async () => { resolve({ status: 'success', transactionHash: HASH }) })
    await waitFor(() => expect(result.current.operation).toEqual(newer))
    expect(readNativeTransferOperation(window.localStorage)).toEqual(newer)
  })

  it('pauses on a mismatched receipt and never labels it successful', async () => {
    writeNativeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH })
    mocks.getTransaction.mockResolvedValue({ hash: HASH, from: ACCOUNT, to: ACCOUNT, value: BigInt(0), input: '0x', nonce: 0 })
    const { result } = await setup()
    await waitFor(() => expect(result.current.trackingMismatch).toBe(true))
    expect(result.current.operation?.stage).toBe('submitted')
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1)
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
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: NATIVE_OPERATION_KEY, storageArea: window.localStorage }))
    })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(result.current.restoreState).toBe('ready')
  })

  it.each(['success', 'reverted'])('checks a restored hash against chain data and records %s', async status => {
    writeNativeTransferOperation(window.localStorage, { ...submitted, stage: 'confirmed' })
    mocks.getTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    expect(result.current.operation?.stage).toBe('submitted')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe(status === 'success' ? 'confirmed' : 'reverted')
    await act(async () => { await result.current.finish() })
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
    const second = renderHook(useNativeTransferOperation, { wrapper: Wrapper })
    await waitFor(() => expect(second.result.current.notice).toContain('无法读取交易记录'))
    expect(second.result.current.restoreState).toBe('error')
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
    await act(async () => { await first.result.current.discardUnresolved() })
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
    first.unmount()
    writeNativeTransferOperation(window.localStorage, submitted)
    const second = await setup()
    await act(async () => { await second.result.current.discardUnresolved() })
    expect(second.result.current.operation?.stage).toBe('submitted')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('blocks another instance while the wallet request is active, including attempts to clear its marker', async () => {
    let resolveWallet!: (hash: string) => void
    mocks.sendTransaction.mockReturnValue(new Promise<string>(resolve => { resolveWallet = resolve }))
    const first = await setup()
    const second = await setup()
    let pending!: Promise<void>
    act(() => { pending = first.result.current.submit(review) })
    await waitFor(() => expect(mocks.sendTransaction).toHaveBeenCalledTimes(1))
    const marker = readNativeTransferOperation(window.localStorage)
    await act(async () => { await second.result.current.submit(review) })
    expect(second.result.current.notice).toContain('另一个页面')
    await act(async () => { await second.result.current.discardUnresolved() })
    expect(readNativeTransferOperation(window.localStorage)).toEqual(marker)
    expect(mocks.sendTransaction).toHaveBeenCalledTimes(1)
    await act(async () => { resolveWallet(HASH); await pending })
    expect(readNativeTransferOperation(window.localStorage)).toMatchObject({ hash: HASH })
  })

  it('rereads the record after acquiring the lock instead of trusting stale initialization', async () => {
    const first = await setup()
    const stale = await setup()
    await act(async () => { await first.result.current.submit(review) })
    await act(async () => { await stale.result.current.submit(review) })
    expect(mocks.sendTransaction).toHaveBeenCalledTimes(1)
    expect(stale.result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
  })

  it('fails closed when browser locks are unavailable', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
    const { result } = await setup()
    await act(async () => { await result.current.submit(review) })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
    expect(result.current.notice).toContain('Web Locks')
  })

  it('synchronizes another tab hash without sending again', async () => {
    writeNativeTransferOperation(window.localStorage, awaiting)
    const { result } = await setup()
    act(() => {
      writeNativeTransferOperation(window.localStorage, submitted)
      window.dispatchEvent(new StorageEvent('storage', { key: NATIVE_OPERATION_KEY, storageArea: window.localStorage }))
    })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('allows retrying failed restoration and only clears records that are still unreadable', async () => {
    window.localStorage.setItem(NATIVE_OPERATION_KEY, '{invalid')
    const { result } = renderHook(useNativeTransferOperation, { wrapper: Wrapper })
    await waitFor(() => expect(result.current.restoreState).toBe('error'))
    writeNativeTransferOperation(window.localStorage, submitted)
    await act(async () => { await result.current.clearUnreadableRecord() })
    expect(result.current.restoreState).toBe('ready')
    expect(readNativeTransferOperation(window.localStorage)).toMatchObject({ hash: HASH })
    window.localStorage.setItem(NATIVE_OPERATION_KEY, '{invalid')
    act(() => { result.current.restore() })
    await act(async () => { await result.current.clearUnreadableRecord() })
    expect(result.current.restoreState).toBe('ready')
    expect(result.current.operation).toBeNull()
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('retains the in-memory operation when clearing storage fails', async () => {
    writeNativeTransferOperation(window.localStorage, awaiting)
    const { result } = await setup()
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('unavailable') })
    await act(async () => { await result.current.discardUnresolved() })
    expect(result.current.operation).toMatchObject({ id: awaiting.id })
    remove.mockRestore()
    act(() => { result.current.restore() })
    expect(result.current.restoreState).toBe('ready')
  })

  it.each(['success', 'reverted'])('invalidates affected ETH balances after %s without invalidating another chain', async status => {
    writeNativeTransferOperation(window.localStorage, submitted)
    const sender = getBalanceQueryKey({ address: ACCOUNT, chainId: 11155111 })
    const recipient = getBalanceQueryKey({ address: RECIPIENT, chainId: 11155111 })
    const otherChain = getBalanceQueryKey({ address: ACCOUNT, chainId: 1 })
    for (const key of [sender, recipient, otherChain]) queryClient.setQueryData(key, { value: BigInt(1) })
    mocks.getTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt() })
    expect(queryClient.getQueryState(sender)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(recipient)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(otherChain)?.isInvalidated).toBe(false)
  })
})
