import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PortfolioBalances } from './PortfolioBalances'

const ACCOUNT = '0x1111111111111111111111111111111111111111'
const OTHER_ACCOUNT = '0x2222222222222222222222222222222222222222'
const mocks = vi.hoisted(() => ({
  connection: { status: 'connected', address: '0x1111111111111111111111111111111111111111' as string | undefined, chainId: 11155111, connector: {}, chain: { name: 'Sepolia' } },
  native: { data: { value: BigInt('1250000000000000000') } as { value: bigint } | undefined, isError: false, isFetching: false, refetch: vi.fn() },
  token: { data: BigInt(1234567) as bigint | undefined, isError: false, isFetching: false, refetch: vi.fn() },
  base: { chainId: 84532, balance: '0', isError: false, isFetching: false, refetch: vi.fn() },
  readOnly: vi.fn(),
  nativeOptions: vi.fn(),
  tokenOptions: vi.fn(),
  switchChain: vi.fn(),
  switchError: null as Error | null,
}))

vi.mock('@/lib/hooks/useMultiChainBalance', () => ({
  useMultiChainBalance: (address: string | undefined) => { mocks.readOnly(address); return [mocks.base] },
}))

vi.mock('wagmi', () => ({
  useConnection: () => mocks.connection,
  useBalance: (options: unknown) => { mocks.nativeOptions(options); return mocks.native },
  useReadContract: (options: unknown) => { mocks.tokenOptions(options); return mocks.token },
  useSwitchChain: () => ({ mutate: mocks.switchChain, error: mocks.switchError, isPending: false }),
}))

describe('PortfolioBalances', () => {
  beforeEach(() => {
    Object.assign(mocks.connection, { status: 'connected', address: ACCOUNT, chainId: 11155111, connector: {}, chain: { name: 'Sepolia' } })
    Object.assign(mocks.native, { data: { value: BigInt('1250000000000000000') }, isError: false, isFetching: false })
    Object.assign(mocks.token, { data: BigInt(1234567), isError: false, isFetching: false })
    mocks.switchError = null
    mocks.base.isError = false
    vi.clearAllMocks()
  })

  it('reads the explicit Sepolia account and formats integer balances exactly', () => {
    render(<PortfolioBalances />)
    expect(screen.getByTestId('eth-balance')).toHaveTextContent('1.25')
    expect(screen.getByTestId('usdc-balance')).toHaveTextContent('1.234567')
    expect(mocks.nativeOptions).toHaveBeenCalledWith(expect.objectContaining({ address: ACCOUNT, chainId: 11155111, query: expect.objectContaining({ enabled: true }) }))
    expect(mocks.tokenOptions).toHaveBeenCalledWith(expect.objectContaining({ chainId: 11155111, functionName: 'balanceOf', args: [ACCOUNT], query: expect.objectContaining({ enabled: true }) }))
  })

  it.each(['reconnecting', 'connecting', 'disconnected'])('hides cached balances and disables queries during %s', (status) => {
    mocks.connection.status = status
    render(<PortfolioBalances />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '收款' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刷新资产余额' })).not.toBeInTheDocument()
    expect(mocks.nativeOptions).toHaveBeenCalledWith(expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }))
    expect(mocks.tokenOptions).toHaveBeenCalledWith(expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }))
  })

  it('keeps reads bound to test networks on a different wallet chain and gates receive', () => {
    mocks.connection.chainId = 1
    mocks.connection.chain = { name: 'Ethereum' }
    mocks.switchError = new Error('private RPC endpoint')
    render(<PortfolioBalances />)
    expect(screen.getByTestId('eth-balance')).toHaveTextContent('1.25')
    expect(mocks.readOnly).toHaveBeenCalledWith(ACCOUNT)
    expect(screen.queryByRole('button', { name: '收款' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '切换到 Sepolia' }))
    expect(mocks.switchChain).toHaveBeenCalledWith({ chainId: 11155111 })
    expect(screen.getByRole('alert')).not.toHaveTextContent('private RPC endpoint')
    expect(mocks.nativeOptions).toHaveBeenCalledWith(expect.objectContaining({ chainId: 11155111, query: expect.objectContaining({ enabled: true }) }))
  })

  it('filters equal-symbol assets by chain without switching wallets or offering Base receive', () => {
    render(<PortfolioBalances />)
    fireEvent.change(screen.getByLabelText('筛选资产网络'), { target: { value: '84532' } })
    expect(screen.getByTestId('base-eth-balance')).toHaveTextContent('0')
    expect(screen.queryByTestId('eth-balance')).toBeNull()
    expect(screen.queryByRole('button', { name: '收款' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '刷新资产余额' }))
    expect(mocks.base.refetch).toHaveBeenCalledOnce()
    expect(mocks.native.refetch).not.toHaveBeenCalled()
    expect(mocks.switchChain).not.toHaveBeenCalled()
  })

  it('isolates Base failures and never presents stale data as zero', () => {
    mocks.base.isError = true
    render(<PortfolioBalances />)
    expect(screen.getByTestId('base-eth-balance')).toHaveTextContent('—')
    expect(screen.getByTestId('usdc-balance')).toHaveTextContent('1.234567')
    fireEvent.click(screen.getByRole('button', { name: '重新读取 Base Sepolia ETH 余额' }))
    expect(mocks.base.refetch).toHaveBeenCalledOnce()
    expect(mocks.native.refetch).not.toHaveBeenCalled()
  })

  it('treats read failure as unknown even when the query still has old data', () => {
    mocks.native.isError = true
    render(<PortfolioBalances />)
    expect(screen.getByRole('button', { name: '收款' })).toBeEnabled()
    expect(screen.getByTestId('eth-balance')).toHaveTextContent('—')
    expect(screen.getByTestId('usdc-balance')).toHaveTextContent('1.234567')
    expect(screen.queryByText(/支持资产余额为 0/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新读取 ETH 余额' }))
    expect(mocks.native.refetch).toHaveBeenCalledTimes(1)
    expect(mocks.token.refetch).not.toHaveBeenCalled()
  })

  it('removes an open receive dialog when the chain changes or the connection is lost', () => {
    const { rerender } = render(<PortfolioBalances />)
    fireEvent.click(screen.getByRole('button', { name: '收款' }))
    expect(screen.getByRole('dialog', { name: '接收资产' })).toBeInTheDocument()
    mocks.connection.chainId = 1
    rerender(<PortfolioBalances />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    mocks.connection.chainId = 11155111
    rerender(<PortfolioBalances />)
    fireEvent.click(screen.getByRole('button', { name: '收款' }))
    mocks.connection.status = 'disconnected'
    rerender(<PortfolioBalances />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('refreshes both balances on request even when the previous read succeeded', () => {
    render(<PortfolioBalances />)
    fireEvent.click(screen.getByRole('button', { name: '刷新资产余额' }))
    expect(mocks.native.refetch).toHaveBeenCalledTimes(1)
    expect(mocks.token.refetch).toHaveBeenCalledTimes(1)
  })

  it.each(['native', 'token'] as const)('prevents repeated refresh while %s is fetching', (asset) => {
    mocks[asset].isFetching = true
    render(<PortfolioBalances />)
    expect(screen.getByRole('button', { name: '刷新资产余额' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '刷新资产余额' })).toHaveTextContent('更新中…')
  })

  it('shows zero only after successful reads, and updates query identity on account changes', () => {
    const { rerender } = render(<PortfolioBalances />)
    mocks.connection.address = OTHER_ACCOUNT
    mocks.native.data = undefined
    mocks.token.data = undefined
    rerender(<PortfolioBalances />)
    expect(screen.getByTestId('eth-balance')).toHaveTextContent('读取中')
    expect(screen.queryByText(/支持资产余额为 0/)).not.toBeInTheDocument()
    expect(mocks.nativeOptions).toHaveBeenLastCalledWith(expect.objectContaining({ address: OTHER_ACCOUNT }))
    expect(mocks.tokenOptions).toHaveBeenLastCalledWith(expect.objectContaining({ args: [OTHER_ACCOUNT] }))
    mocks.native.data = { value: BigInt(0) }
    mocks.token.data = BigInt(0)
    rerender(<PortfolioBalances />)
    expect(screen.getByTestId('eth-balance')).toHaveTextContent(/^0$/)
    expect(screen.getByTestId('usdc-balance')).toHaveTextContent(/^0$/)
    expect(screen.getByText(/支持资产余额为 0/)).toBeInTheDocument()
  })
})
