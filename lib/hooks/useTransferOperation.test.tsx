import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, erc20Abi, parseEther, TransactionReceiptNotFoundError, WaitForTransactionReceiptTimeoutError } from 'viem'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getBalanceQueryKey, readContractQueryKey } from 'wagmi/query'
import type { ReactNode } from 'react'
import { useTransferOperation } from './useTransferOperation'
import { TRANSFER_OPERATION_KEY, readTransferOperation, writeTransferOperation, type TransferOperation } from '@/lib/transferOperationStorage'
import { createTransferReview } from '@/lib/transferReview'
import { SEPOLIA_USDC_ASSET as asset } from '@/lib/assetRegistry'

const ACCOUNT = '0x1111111111111111111111111111111111111111'
const RECIPIENT = '0x2222222222222222222222222222222222222222'
const HASH = `0x${'a'.repeat(64)}` as const
const mocks = vi.hoisted(() => ({
  connection: { status: 'connected', address: '0x1111111111111111111111111111111111111111', chainId: 11155111, connector: { uid: 'wallet-a' } },
  getBalance: vi.fn(), estimateGas: vi.fn(), estimateFeesPerGas: vi.fn(), sendTransaction: vi.fn(), getTransaction: vi.fn(), getTransactionReceipt: vi.fn(), waitForTransactionReceipt: vi.fn(),
  readContract: vi.fn(), simulateContract: vi.fn(), estimateContractGas: vi.fn(),
}))
vi.mock('wagmi', () => ({
  useConfig: () => ({}),
  usePublicClient: () => ({ getBalance: mocks.getBalance, estimateGas: mocks.estimateGas, estimateFeesPerGas: mocks.estimateFeesPerGas, getTransaction: mocks.getTransaction, getTransactionReceipt: mocks.getTransactionReceipt, waitForTransactionReceipt: mocks.waitForTransactionReceipt, readContract: mocks.readContract, simulateContract: mocks.simulateContract, estimateContractGas: mocks.estimateContractGas }),
}))
vi.mock('wagmi/actions', () => ({ getConnection: () => mocks.connection, sendTransaction: (...args: unknown[]) => mocks.sendTransaction(...args) }))
const review = createTransferReview({
  kind: 'native', account: ACCOUNT, contextKey: `11155111:${ACCOUNT}:wallet-a`, chainId: 11155111,
  chainName: 'Sepolia', recipient: RECIPIENT, value: parseEther('0.1'), displayAmount: '0.1', symbol: 'ETH',
  balance: parseEther('1'), gas: BigInt(21000), maxFeePerGas: BigInt(2000000000), maxPriorityFeePerGas: BigInt(1000000000), gasCostLimit: BigInt(42000000000000),
})
const awaiting: TransferOperation = { version: 2, kind: 'native', id: 'operation-1', account: ACCOUNT, chainId: 11155111, recipient: RECIPIENT, amount: parseEther('0.1').toString(), createdAt: 1000, stage: 'awaiting-wallet' }
const submitted: TransferOperation = { ...awaiting, stage: 'submitted', hash: HASH }
const tokenData = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [RECIPIENT, BigInt(1250000)] })
const tokenReview = createTransferReview({
  ...review, kind: 'erc20', assetId: asset.id, tokenAddress: asset.address, decimals: 6, amount: BigInt(1250000), data: tokenData,
  displayAmount: '1.25', symbol: 'USDC', nativeBalance: parseEther('1'), gas: BigInt(50000), gasCostLimit: BigInt(100000000000000),
})
const tokenOperation: TransferOperation = { ...awaiting, kind: 'erc20', assetId: asset.id, tokenAddress: asset.address, decimals: 6, amount: '1250000', stage: 'submitted', hash: HASH }
const tokenTransaction = { hash: HASH, from: ACCOUNT, to: asset.address, value: BigInt(0), input: tokenData, nonce: 0 }
const tokenLog = { address: asset.address, topics: encodeEventTopics({ abi: erc20Abi, eventName: 'Transfer', args: { from: ACCOUNT, to: RECIPIENT } }), data: encodeAbiParameters([{ type: 'uint256' }], [BigInt(1250000)]) }
let queryClient: QueryClient
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
async function setup() {
  const view = renderHook(useTransferOperation, { wrapper: Wrapper })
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
    mocks.readContract.mockImplementation(async ({ functionName }) => functionName === 'decimals' ? 6 : BigInt(12500000))
    mocks.simulateContract.mockResolvedValue({ result: true })
    mocks.estimateContractGas.mockResolvedValue(BigInt(50000))
  })

  it.each(['success', 'reverted'] as const)('automatically restores a known hash and accepts its %s receipt on the original chain', async status => {
    writeTransferOperation(window.localStorage, submitted)
    Object.assign(mocks.connection, { address: RECIPIENT, chainId: 1 })
    mocks.waitForTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    await waitFor(() => expect(result.current.operation?.stage).toBe(status === 'success' ? 'confirmed' : 'reverted'))
    expect(readTransferOperation(window.localStorage)?.stage).toBe(result.current.operation?.stage)
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledWith(expect.objectContaining({ hash: HASH, timeout: 120_000 }))
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('keeps the known hash on timeout and resumes without asking the wallet again', async () => {
    writeTransferOperation(window.localStorage, submitted)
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
    writeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockRejectedValue(new Error('offline'))
    const { result } = await setup()
    await waitFor(() => expect(result.current.trackingState).toBe('paused'), { timeout: 3500 })
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(2)
    expect(readTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH })
  })

  it('does not automatically query or send an interrupted request without a hash', async () => {
    writeTransferOperation(window.localStorage, awaiting)
    await setup()
    expect(mocks.waitForTransactionReceipt).not.toHaveBeenCalled()
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('waits without holding a write lock and drops a result after unmount', async () => {
    writeTransferOperation(window.localStorage, submitted)
    let resolve!: (value: unknown) => void
    mocks.waitForTransactionReceipt.mockImplementation(() => new Promise(done => { resolve = done }))
    const view = await setup()
    await waitFor(() => expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1))
    expect(navigator.locks.request).not.toHaveBeenCalled()
    view.unmount()
    await act(async () => { resolve({ status: 'success', transactionHash: HASH }) })
    expect(readTransferOperation(window.localStorage)).toEqual(submitted)
    expect(mocks.getTransaction).not.toHaveBeenCalled()
  })

  it('persists a verified cancellation and allows a new transfer only after completion', async () => {
    const replacementHash = `0x${'b'.repeat(64)}` as const
    const original = { hash: HASH, from: ACCOUNT, to: RECIPIENT, value: review.value, input: '0x', nonce: 7 }
    const transaction = { ...original, hash: replacementHash, to: ACCOUNT, value: BigInt(0) }
    const receipt = { status: 'success', transactionHash: replacementHash }
    writeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ replacedTransaction: original, transaction, transactionReceipt: receipt, reason: 'cancelled' })
      return receipt
    })
    mocks.getTransaction.mockResolvedValue(transaction)
    const { result } = await setup()
    await waitFor(() => expect(result.current.operation?.stage).toBe('cancelled'))
    expect(readTransferOperation(window.localStorage)).toMatchObject({ stage: 'cancelled', hash: replacementHash, replacement: { originalHash: HASH, nonce: 7 } })
    await act(async () => { await result.current.finish() })
    expect(readTransferOperation(window.localStorage)).toBeNull()
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('does not commit a late receipt over a newer operation in storage', async () => {
    writeTransferOperation(window.localStorage, submitted)
    let resolve!: (value: unknown) => void
    mocks.waitForTransactionReceipt.mockImplementation(() => new Promise(done => { resolve = done }))
    const { result } = await setup()
    await waitFor(() => expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1))
    const newer = { ...awaiting, id: 'newer-operation' }
    writeTransferOperation(window.localStorage, newer)
    await act(async () => { resolve({ status: 'success', transactionHash: HASH }) })
    await waitFor(() => expect(result.current.operation).toEqual(newer))
    expect(readTransferOperation(window.localStorage)).toEqual(newer)
  })

  it('pauses on a mismatched receipt and never labels it successful', async () => {
    writeTransferOperation(window.localStorage, submitted)
    mocks.waitForTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH })
    mocks.getTransaction.mockResolvedValue({ hash: HASH, from: ACCOUNT, to: ACCOUNT, value: BigInt(0), input: '0x', nonce: 0 })
    const { result } = await setup()
    await waitFor(() => expect(result.current.trackingIssue).toBe('identity'))
    expect(result.current.operation?.stage).toBe('submitted')
    expect(mocks.waitForTransactionReceipt).toHaveBeenCalledTimes(1)
  })

  it('saves the marker before calling the wallet and binds the exact reviewed request', async () => {
    mocks.sendTransaction.mockImplementation(async () => {
      expect(readTransferOperation(window.localStorage)?.stage).toBe('awaiting-wallet')
      return HASH
    })
    const { result } = await setup()
    await act(async () => { await Promise.all([result.current.submit(review), result.current.submit(review)]) })
    expect(mocks.sendTransaction).toHaveBeenCalledTimes(1)
    expect(mocks.sendTransaction).toHaveBeenCalledWith({}, expect.objectContaining({ account: ACCOUNT, chainId: 11155111, connector: mocks.connection.connector, to: RECIPIENT, value: review.value, gas: review.gas, maxFeePerGas: review.maxFeePerGas, maxPriorityFeePerGas: review.maxPriorityFeePerGas }))
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH, account: ACCOUNT })
    expect(readTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH })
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
    expect(readTransferOperation(window.localStorage)).toBeNull()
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
      if (key === TRANSFER_OPERATION_KEY && JSON.parse(value).stage === 'submitted') throw new Error('quota')
      original.call(this, key, value)
    })
    await act(async () => { await result.current.submit(review) })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(result.current.notice).toContain('记录交易 Hash')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: TRANSFER_OPERATION_KEY, storageArea: window.localStorage }))
    })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(result.current.restoreState).toBe('ready')
  })

  it.each(['success', 'reverted'])('checks a restored hash against chain data and records %s', async status => {
    writeTransferOperation(window.localStorage, { ...submitted, stage: 'confirmed' })
    mocks.getTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    expect(result.current.operation?.stage).toBe('submitted')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe(status === 'success' ? 'confirmed' : 'reverted')
    await act(async () => { await result.current.finish() })
    expect(readTransferOperation(window.localStorage)).toBeNull()
  })

  it('retains submitted records on missing receipts or RPC errors', async () => {
    writeTransferOperation(window.localStorage, submitted)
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
    writeTransferOperation(window.localStorage, submitted)
    mocks.getTransaction.mockResolvedValue({ from: ACCOUNT, to: RECIPIENT, value: BigInt(1) })
    const view = await setup()
    await act(async () => { await view.result.current.checkReceipt() })
    expect(view.result.current.operation?.stage).toBe('submitted')
    expect(view.result.current.notice).toContain('不一致')
    view.unmount()
    window.localStorage.setItem(TRANSFER_OPERATION_KEY, '{invalid')
    const second = renderHook(useTransferOperation, { wrapper: Wrapper })
    await waitFor(() => expect(second.result.current.notice).toContain('无法读取交易记录'))
    expect(second.result.current.restoreState).toBe('error')
  })

  it('recovers a hash after refresh without sending again, even before a receipt exists', async () => {
    writeTransferOperation(window.localStorage, awaiting)
    mocks.connection.address = RECIPIENT; mocks.connection.chainId = 1
    mocks.getTransactionReceipt.mockRejectedValueOnce(new TransactionReceiptNotFoundError({ hash: HASH }))
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt('invalid') })
    expect(mocks.getTransaction).not.toHaveBeenCalled()
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(readTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH, account: ACCOUNT, chainId: 11155111 })
    expect(result.current.notice).toContain('尚未取得回执')
    await act(async () => { await result.current.checkReceipt() })
    expect(result.current.operation?.stage).toBe('confirmed')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('does not attach a hash whose transaction does not match the saved recipient', async () => {
    writeTransferOperation(window.localStorage, awaiting)
    mocks.getTransaction.mockResolvedValue({ hash: HASH, from: ACCOUNT, to: ACCOUNT, value: parseEther('0.1') })
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(result.current.operation?.stage).toBe('awaiting-wallet')
    expect(mocks.getTransactionReceipt).not.toHaveBeenCalled()
    expect(result.current.notice).toContain('不一致')
  })

  it('can remove an unresolved local marker without a wallet request, but not a submitted hash', async () => {
    writeTransferOperation(window.localStorage, awaiting)
    const first = await setup()
    await act(async () => { await first.result.current.discardUnresolved() })
    expect(readTransferOperation(window.localStorage)).toBeNull()
    first.unmount()
    writeTransferOperation(window.localStorage, submitted)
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
    const marker = readTransferOperation(window.localStorage)
    await act(async () => { await second.result.current.submit(review) })
    expect(second.result.current.notice).toContain('另一个页面')
    await act(async () => { await second.result.current.discardUnresolved() })
    expect(readTransferOperation(window.localStorage)).toEqual(marker)
    expect(mocks.sendTransaction).toHaveBeenCalledTimes(1)
    await act(async () => { resolveWallet(HASH); await pending })
    expect(readTransferOperation(window.localStorage)).toMatchObject({ hash: HASH })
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
    expect(readTransferOperation(window.localStorage)).toBeNull()
    expect(result.current.notice).toContain('Web Locks')
  })

  it('synchronizes another tab hash without sending again', async () => {
    writeTransferOperation(window.localStorage, awaiting)
    const { result } = await setup()
    act(() => {
      writeTransferOperation(window.localStorage, submitted)
      window.dispatchEvent(new StorageEvent('storage', { key: TRANSFER_OPERATION_KEY, storageArea: window.localStorage }))
    })
    expect(result.current.operation).toMatchObject({ stage: 'submitted', hash: HASH })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('allows retrying failed restoration and only clears records that are still unreadable', async () => {
    window.localStorage.setItem(TRANSFER_OPERATION_KEY, '{invalid')
    const { result } = renderHook(useTransferOperation, { wrapper: Wrapper })
    await waitFor(() => expect(result.current.restoreState).toBe('error'))
    writeTransferOperation(window.localStorage, submitted)
    await act(async () => { await result.current.clearUnreadableRecord() })
    expect(result.current.restoreState).toBe('ready')
    expect(readTransferOperation(window.localStorage)).toMatchObject({ hash: HASH })
    window.localStorage.setItem(TRANSFER_OPERATION_KEY, '{invalid')
    act(() => { result.current.restore() })
    await act(async () => { await result.current.clearUnreadableRecord() })
    expect(result.current.restoreState).toBe('ready')
    expect(result.current.operation).toBeNull()
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('retains the in-memory operation when clearing storage fails', async () => {
    writeTransferOperation(window.localStorage, awaiting)
    const { result } = await setup()
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('unavailable') })
    await act(async () => { await result.current.discardUnresolved() })
    expect(result.current.operation).toMatchObject({ id: awaiting.id })
    remove.mockRestore()
    act(() => { result.current.restore() })
    expect(result.current.restoreState).toBe('ready')
  })

  it.each(['success', 'reverted'])('invalidates affected ETH balances after %s without invalidating another chain', async status => {
    writeTransferOperation(window.localStorage, submitted)
    const sender = getBalanceQueryKey({ address: ACCOUNT, chainId: 11155111 })
    const recipient = getBalanceQueryKey({ address: RECIPIENT, chainId: 11155111 })
    const otherChain = getBalanceQueryKey({ address: ACCOUNT, chainId: 1 })
    const history = ['activity', 11155111, ACCOUNT.toLowerCase(), 'fromAddress']
    const incoming = ['activity', 11155111, RECIPIENT.toLowerCase(), 'toAddress']
    const otherHistory = ['activity', 84532, ACCOUNT.toLowerCase(), 'fromAddress']
    for (const key of [history, incoming, otherHistory]) queryClient.setQueryData(key, [])
    for (const key of [sender, recipient, otherChain]) queryClient.setQueryData(key, { value: BigInt(1) })
    mocks.getTransactionReceipt.mockResolvedValue({ status, transactionHash: HASH })
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt() })
    expect(queryClient.getQueryState(sender)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(recipient)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(otherChain)?.isInvalidated).toBe(false)
    expect(queryClient.getQueryState(history)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(incoming)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(otherHistory)?.isInvalidated).toBe(false)
  })

  it('revalidates USDC and sends exactly the reviewed contract calldata with zero native value', async () => {
    const { result } = await setup()
    await act(async () => { await result.current.submit(tokenReview) })
    expect(mocks.simulateContract).toHaveBeenCalledWith(expect.objectContaining({ account: ACCOUNT, address: asset.address, functionName: 'transfer', args: [RECIPIENT, BigInt(1250000)] }))
    expect(mocks.sendTransaction).toHaveBeenCalledWith({}, expect.objectContaining({ account: ACCOUNT, chainId: 11155111, connector: mocks.connection.connector, to: asset.address, value: BigInt(0), data: tokenData, gas: tokenReview.gas }))
    expect(readTransferOperation(window.localStorage)).toMatchObject({ version: 2, kind: 'erc20', tokenAddress: asset.address, amount: '1250000', hash: HASH })
  })

  it.each(['contract', 'calldata', 'decimals', 'tokens', 'native', 'simulation', 'gas', 'fees', 'account'] as const)('blocks USDC submission when %s no longer matches the review', async condition => {
    let next = tokenReview
    if (condition === 'contract') next = { ...tokenReview, tokenAddress: ACCOUNT }
    if (condition === 'calldata') next = { ...tokenReview, data: '0x' }
    if (condition === 'decimals') mocks.readContract.mockImplementation(async ({ functionName }) => functionName === 'decimals' ? 18 : BigInt(12500000))
    if (condition === 'tokens') mocks.readContract.mockImplementation(async ({ functionName }) => functionName === 'decimals' ? 6 : BigInt(1249999))
    if (condition === 'native') mocks.getBalance.mockResolvedValue(BigInt(1))
    if (condition === 'simulation') mocks.simulateContract.mockResolvedValue({ result: false })
    if (condition === 'gas') mocks.estimateContractGas.mockResolvedValue(BigInt(50001))
    if (condition === 'fees') mocks.estimateFeesPerGas.mockResolvedValue({ maxFeePerGas: BigInt(3000000000), maxPriorityFeePerGas: BigInt(1000000000) })
    if (condition === 'account') mocks.connection.address = RECIPIENT
    const { result } = await setup()
    await act(async () => { await result.current.submit(next) })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
    expect(readTransferOperation(window.localStorage)).toBeNull()
    expect(result.current.notice).toContain('重新预览')
  })

  it('blocks ETH and USDC submissions with the same cross-tab lock', async () => {
    let resolve!: (value: string) => void
    mocks.sendTransaction.mockReturnValue(new Promise(done => { resolve = done }))
    const first = await setup()
    const second = await setup()
    act(() => { void first.result.current.submit(review) })
    await waitFor(() => expect(mocks.sendTransaction).toHaveBeenCalledOnce())
    await act(async () => { await second.result.current.submit(tokenReview) })
    expect(second.result.current.notice).toContain('另一个页面')
    expect(mocks.sendTransaction).toHaveBeenCalledOnce()
    await act(async () => { resolve(HASH) })
  })

  it.each(['rejected', 'transport'] as const)('handles a USDC wallet %s result without automatic resend', async mode => {
    mocks.sendTransaction.mockRejectedValue(mode === 'rejected' ? Object.assign(new Error('rejected'), { code: 4001 }) : new Error('disconnected'))
    const { result } = await setup()
    await act(async () => { await result.current.submit(tokenReview) })
    expect(result.current.operation?.stage ?? null).toBe(mode === 'rejected' ? null : 'awaiting-wallet')
    expect(mocks.sendTransaction).toHaveBeenCalledOnce()
    if (mode === 'transport') {
      await act(async () => { await result.current.submit(tokenReview) })
      expect(mocks.sendTransaction).toHaveBeenCalledOnce()
    }
  })

  it('restores USDC on the original chain and invalidates only the affected token and ETH balances', async () => {
    writeTransferOperation(window.localStorage, tokenOperation)
    Object.assign(mocks.connection, { address: RECIPIENT, chainId: 1 })
    const tokens = [ACCOUNT, RECIPIENT].map(address => readContractQueryKey({ address: asset.address, chainId: 11155111, functionName: 'balanceOf', args: [address] }))
    const eth = getBalanceQueryKey({ address: ACCOUNT, chainId: 11155111 })
    const other = readContractQueryKey({ address: asset.address, chainId: 1, functionName: 'balanceOf', args: [ACCOUNT] })
    for (const key of [...tokens, eth, other]) queryClient.setQueryData(key, BigInt(1))
    mocks.getTransaction.mockResolvedValue(tokenTransaction)
    mocks.waitForTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH, logs: [tokenLog] })
    const { result } = await setup()
    await waitFor(() => expect(result.current.operation?.stage).toBe('confirmed'))
    for (const key of [...tokens, eth]) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false)
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('retains a successful USDC receipt without matching Transfer evidence as unresolved', async () => {
    writeTransferOperation(window.localStorage, tokenOperation)
    mocks.getTransaction.mockResolvedValue(tokenTransaction)
    mocks.waitForTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH, logs: [] })
    const { result } = await setup()
    await waitFor(() => expect(result.current.trackingState).toBe('paused'))
    expect(result.current.trackingIssue).toBe('transfer-log')
    expect(readTransferOperation(window.localStorage)).toMatchObject({ stage: 'submitted', hash: HASH })
    await act(async () => { await result.current.submit(tokenReview) })
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('recovers an interrupted USDC request only after matching its calldata and Transfer event', async () => {
    const { hash, ...interrupted } = tokenOperation
    expect(hash).toBe(HASH)
    writeTransferOperation(window.localStorage, { ...interrupted, stage: 'awaiting-wallet' })
    mocks.getTransaction.mockResolvedValueOnce({ ...tokenTransaction, input: '0x' }).mockResolvedValue(tokenTransaction)
    mocks.getTransactionReceipt.mockResolvedValue({ status: 'success', transactionHash: HASH, logs: [tokenLog] })
    const { result } = await setup()
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(result.current.operation?.stage).toBe('awaiting-wallet')
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(result.current.operation?.stage).toBe('confirmed')
    expect(mocks.sendTransaction).not.toHaveBeenCalled()
  })

  it('does not overwrite a hash another tab attached before manual recovery acquires the lock', async () => {
    const { hash, ...interrupted } = tokenOperation
    expect(hash).toBe(HASH)
    writeTransferOperation(window.localStorage, { ...interrupted, stage: 'awaiting-wallet' })
    const { result } = await setup()
    const otherHash = `0x${'b'.repeat(64)}` as const
    writeTransferOperation(window.localStorage, { ...tokenOperation, hash: otherHash })
    await act(async () => { await result.current.checkReceipt(HASH) })
    expect(readTransferOperation(window.localStorage)).toMatchObject({ hash: otherHash })
    expect(result.current.operation).toMatchObject({ hash: otherHash })
    expect(mocks.getTransaction).not.toHaveBeenCalled()
  })
})
