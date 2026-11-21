import { act, fireEvent, render as renderView, screen, waitFor, within } from '@testing-library/react'
import { useState, type ReactElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseEther } from 'viem'
import { NativeTransferPanel } from './NativeTransferPanel'
import { TransferDraftProvider } from './TransferDraftProvider'
import { NativeTransferStatus } from './NativeTransferStatus'
import { NativeTransferOperationProvider } from './NativeTransferOperationProvider'
import { readNativeTransferOperation, writeNativeTransferOperation } from '@/lib/nativeTransferOperationStorage'

const ALICE = '0x1111111111111111111111111111111111111111'
const BOB = '0x2222222222222222222222222222222222222222'
const RECIPIENT = '0x3333333333333333333333333333333333333333'
const mocks = vi.hoisted(() => ({
  connection: { status: 'connected', address: '0x1111111111111111111111111111111111111111', chainId: 11155111, connector: { uid: 'wallet-a' }, chain: { name: 'Sepolia' } },
  getBalance: vi.fn(), estimateGas: vi.fn(), estimateFeesPerGas: vi.fn(), switchChain: vi.fn(),
  balanceOptions: vi.fn(),
  balance: { data: undefined as { value: bigint } | undefined, isError: false, isFetching: false, refetch: vi.fn() },
}))
vi.mock('wagmi', () => ({
  useConnection: () => mocks.connection,
  useBalance: (options: unknown) => { mocks.balanceOptions(options); return mocks.balance },
  useConfig: () => ({}),
  usePublicClient: () => ({ getBalance: mocks.getBalance, estimateGas: mocks.estimateGas, estimateFeesPerGas: mocks.estimateFeesPerGas }),
  useSwitchChain: () => ({ mutate: mocks.switchChain, isPending: false, error: null }),
}))
vi.mock('wagmi/actions', () => ({ getConnection: () => mocks.connection }))

function OperationWrapper({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())
  return <QueryClientProvider client={queryClient}><NativeTransferOperationProvider>{children}</NativeTransferOperationProvider></QueryClientProvider>
}
function Wrapper({ children }: { children: ReactNode }) {
  return <OperationWrapper><TransferDraftProvider>{children}</TransferDraftProvider></OperationWrapper>
}
async function render(element: ReactElement) {
  const view = renderView(element, { wrapper: Wrapper })
  await act(async () => { await Promise.resolve() })
  return view
}

function fill(amount = '0.1') {
  fireEvent.change(screen.getByLabelText('收款地址'), { target: { value: RECIPIENT } })
  fireEvent.change(screen.getByLabelText('ETH 数量'), { target: { value: amount } })
}
function preview() { fireEvent.click(screen.getByRole('button', { name: '预览转账' })) }
function review() { return screen.getByRole('region', { name: '复核 ETH 转账' }) }
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('NativeTransferPanel preparation', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); vi.resetAllMocks(); window.localStorage.clear()
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
      request: async (name: string, options: LockOptions, callback: LockGrantedCallback<unknown>) => {
        expect(options.ifAvailable).toBe(true)
        return callback({ name, mode: 'exclusive' })
      },
    } })
    Object.assign(mocks.connection, { status: 'connected', address: ALICE, chainId: 11155111, connector: { uid: 'wallet-a' }, chain: { name: 'Sepolia' } })
    mocks.getBalance.mockResolvedValue(parseEther('1'))
    Object.assign(mocks.balance, { data: { value: parseEther('1') }, isError: false, isFetching: false })
    mocks.estimateGas.mockResolvedValue(BigInt(21000))
    mocks.estimateFeesPerGas.mockResolvedValue({ maxFeePerGas: BigInt(2000000000), maxPriorityFeePerGas: BigInt(1000000000) })
  })

  it.each(['disconnected', 'connecting', 'reconnecting'])('blocks preparation during %s even with a cached address', async status => {
    mocks.connection.status = status
    await render(<NativeTransferPanel />)
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(mocks.getBalance).not.toHaveBeenCalled()
  })

  it('requires the target chain and requests a wallet switch', async () => {
    Object.assign(mocks.connection, { chainId: 1, chain: { name: 'Ethereum' } })
    await render(<NativeTransferPanel />)
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '切换到 Sepolia' }))
    expect(mocks.switchChain).toHaveBeenCalledWith({ chainId: 11155111 })
    expect(mocks.getBalance).not.toHaveBeenCalled()
  })

  it('validates address and decimal precision without querying the network', async () => {
    await render(<NativeTransferPanel />)
    preview()
    expect(screen.getByText('请输入收款地址')).toBeInTheDocument()
    expect(screen.getByText('请输入 ETH 数量')).toBeInTheDocument()
    expect(screen.getByLabelText('收款地址')).toHaveFocus()
    fill('0.0000000000000000001')
    preview()
    expect(screen.getByText('请输入最多 18 位小数的正数')).toBeInTheDocument()
    expect(screen.getByLabelText('ETH 数量')).toHaveFocus()
    expect(mocks.getBalance).not.toHaveBeenCalled()
  })

  it('queries only on preview and reviews the exact account, recipient, integer value and fee budget', async () => {
    await render(<NativeTransferPanel />)
    fill()
    expect(mocks.getBalance).not.toHaveBeenCalled()
    preview()
    const region = await screen.findByRole('region', { name: '复核 ETH 转账' })
    expect(within(region).getByText(ALICE)).toBeInTheDocument()
    expect(within(region).getByText(RECIPIENT)).toBeInTheDocument()
    expect(within(region).getByText('0.1 ETH')).toBeInTheDocument()
    expect(within(region).getByText('0.000042 ETH')).toBeInTheDocument()
    expect(mocks.getBalance).toHaveBeenCalledWith({ address: ALICE })
    expect(mocks.estimateGas).toHaveBeenCalledWith({ account: ALICE, to: RECIPIENT, value: parseEther('0.1') })
    expect(mocks.estimateFeesPerGas).toHaveBeenCalledWith({ type: 'eip1559' })
    expect(screen.getByRole('button', { name: '前往钱包确认' })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'ETH 转账准备' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '复核 ETH 转账' })).toHaveFocus()
  })

  it.each([parseEther('0.1'), parseEther('0.1') + BigInt(1)])('does not preview when balance %s cannot cover amount plus gas', async balance => {
    mocks.getBalance.mockResolvedValue(balance)
    await render(<NativeTransferPanel />)
    fill()
    preview()
    expect(await screen.findByRole('alert')).toHaveTextContent('需同时覆盖转账金额和网络费')
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
  })

  it.each(['getBalance', 'estimateGas', 'estimateFeesPerGas'] as const)('fails closed on %s errors and permits a fresh attempt', async method => {
    mocks[method].mockRejectedValueOnce(new Error('private RPC endpoint'))
    await render(<NativeTransferPanel />)
    fill()
    preview()
    expect(await screen.findByRole('alert')).not.toHaveTextContent('private RPC endpoint')
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
  })

  it('returns to the preserved draft, focuses editing, and requires a new review after changing the amount', async () => {
    await render(<NativeTransferPanel />)
    fill()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
    fireEvent.click(screen.getByRole('button', { name: '返回修改' }))
    expect(screen.getByLabelText('收款地址')).toHaveFocus()
    expect(screen.getByLabelText('ETH 数量')).toHaveValue('0.1')
    fireEvent.change(screen.getByLabelText('ETH 数量'), { target: { value: '0.2' } })
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('ETH 数量'), { target: { value: '0.1' } })
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
  })

  it('shows the account and chain scoped balance while keeping it separate from preflight', async () => {
    await render(<NativeTransferPanel />)
    expect(screen.getByText('余额：1 ETH')).toBeInTheDocument()
    expect(mocks.balanceOptions).toHaveBeenCalledWith(expect.objectContaining({ address: ALICE, chainId: 11155111 }))
    expect(mocks.getBalance).not.toHaveBeenCalled()
  })

  it('distinguishes a loading balance from an actual zero', async () => {
    mocks.balance.data = undefined
    const view = await render(<NativeTransferPanel />)
    expect(screen.getByText('余额读取中…')).toBeInTheDocument()
    mocks.balance.data = { value: BigInt(0) }
    view.rerender(<NativeTransferPanel />)
    expect(screen.getByText('余额：0 ETH')).toBeInTheDocument()
    expect(screen.queryByText('余额读取中…')).not.toBeInTheDocument()
  })

  it('offers a balance retry without submitting the transfer form or showing cached data as current', async () => {
    mocks.balance.isError = true
    await render(<NativeTransferPanel />)
    fireEvent.click(screen.getByRole('button', { name: '重新读取 ETH 余额' }))
    expect(mocks.balance.refetch).toHaveBeenCalledTimes(1)
    expect(mocks.getBalance).not.toHaveBeenCalled()
    expect(screen.queryByText('余额：1 ETH')).not.toBeInTheDocument()
  })

  it('ignores a late response after the draft changes', async () => {
    const gas = deferred<bigint>()
    mocks.estimateGas.mockReturnValueOnce(gas.promise)
    await render(<NativeTransferPanel />)
    fill()
    preview()
    await waitFor(() => expect(mocks.estimateGas).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByLabelText('ETH 数量'), { target: { value: '0.2' } })
    await act(async () => { gas.resolve(BigInt(21000)) })
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
    expect(within(review()).getByText('0.2 ETH')).toBeInTheDocument()
  })

  it('keeps the draft but drops the review on account, connector and chain changes', async () => {
    const { rerender } = await render(<NativeTransferPanel />)
    fill()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
    mocks.connection.address = BOB
    rerender(<NativeTransferPanel />)
    expect(screen.getByLabelText('ETH 数量')).toHaveValue('0.1')
    expect(screen.getByLabelText('收款地址')).toHaveValue(RECIPIENT)
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
    expect(within(review()).getByText(BOB)).toBeInTheDocument()
    mocks.connection.connector = { uid: 'wallet-b' }
    rerender(<NativeTransferPanel />)
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
    mocks.connection.chainId = 1
    rerender(<NativeTransferPanel />)
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    mocks.connection.chainId = 11155111
    rerender(<NativeTransferPanel />)
    expect(screen.getByLabelText('ETH 数量')).toHaveValue('0.1')
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
  })

  it('checks the live SDK account before accepting an asynchronous result', async () => {
    const balance = deferred<bigint>()
    mocks.getBalance.mockReturnValueOnce(balance.promise)
    await render(<NativeTransferPanel />)
    fill()
    preview()
    // 模拟钱包状态已变化，但 React 尚未完成该次渲染。
    mocks.connection.address = BOB
    await act(async () => { balance.resolve(parseEther('1')) })
    expect(mocks.estimateGas).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
  })

  it('does not accept a pending response after unmount or restore a review on remount', async () => {
    const balance = deferred<bigint>()
    mocks.getBalance.mockReturnValueOnce(balance.promise)
    const view = await render(<NativeTransferPanel />)
    fill()
    preview()
    view.unmount()
    await act(async () => { balance.resolve(parseEther('1')) })
    await render(<NativeTransferPanel />)
    expect(screen.getByLabelText('ETH 数量')).toHaveValue('')
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
    expect(mocks.estimateGas).not.toHaveBeenCalled()
  })

  it('keeps only the draft when navigating away and back within the shared layout', async () => {
    function Route({ send }: { send: boolean }) { return <TransferDraftProvider>{send ? <NativeTransferPanel /> : <p>总览</p>}</TransferDraftProvider> }
    const view = renderView(<Route send />, { wrapper: OperationWrapper })
    await screen.findByLabelText('收款地址')
    fill()
    preview()
    await screen.findByRole('region', { name: '复核 ETH 转账' })
    view.rerender(<Route send={false} />)
    view.rerender(<Route send />)
    expect(screen.getByLabelText('收款地址')).toHaveValue(RECIPIENT)
    expect(screen.getByLabelText('ETH 数量')).toHaveValue('0.1')
    expect(screen.queryByRole('region', { name: '复核 ETH 转账' })).not.toBeInTheDocument()
  })

  it('shows recovery instead of a misleading disabled new form, and requires confirmation before clearing', async () => {
    writeNativeTransferOperation(window.localStorage, { version: 1, id: 'interrupted-send', stage: 'awaiting-wallet', account: ALICE, recipient: RECIPIENT, chainId: 11155111, value: '100000000000000000', createdAt: 1000 })
    mocks.connection.address = RECIPIENT
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderView(<TransferDraftProvider><NativeTransferStatus /><NativeTransferPanel /></TransferDraftProvider>, { wrapper: OperationWrapper })
    expect(await screen.findByText(`原交易付款账户：${ALICE}`)).toBeInTheDocument()
    expect(screen.getByText(`原交易收款地址：${RECIPIENT}`)).toBeInTheDocument()
    expect(screen.getByLabelText('本次交易 Hash')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'ETH 转账准备' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '已核对钱包，清除本地记录' }))
    expect(readNativeTransferOperation(window.localStorage)).not.toBeNull()
    confirm.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: '已核对钱包，清除本地记录' }))
    expect(await screen.findByRole('form', { name: 'ETH 转账准备' })).toBeInTheDocument()
    expect(readNativeTransferOperation(window.localStorage)).toBeNull()
    confirm.mockRestore()
  })

  it('offers retry and confirmed cleanup for unreadable records without enabling a new transfer early', async () => {
    window.localStorage.setItem('bullet:eth-operation:v1', '{invalid')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await render(<><NativeTransferStatus /><NativeTransferPanel /></>)
    expect(screen.getByText('交易记录暂不可用')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'ETH 转账准备' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新读取记录' }))
    expect(screen.getByText('交易记录暂不可用')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '核对钱包后清理损坏记录' }))
    expect(window.localStorage.getItem('bullet:eth-operation:v1')).toBe('{invalid')
    confirm.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: '核对钱包后清理损坏记录' }))
    expect(await screen.findByRole('form', { name: 'ETH 转账准备' })).toBeInTheDocument()
    expect(window.localStorage.getItem('bullet:eth-operation:v1')).toBeNull()
  })
})
