import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PortfolioWalletEntry } from './PortfolioWalletEntry'

const mocks = vi.hoisted(() => ({
  connection: { status: 'connected', address: '0x1111111111111111111111111111111111111111', chainId: 11155111, connector: {}, chain: { name: 'Sepolia' } },
}))
vi.mock('wagmi', () => ({ useConnection: () => mocks.connection }))
vi.mock('@/components/wallet/WalletConnectPanel', () => ({ WalletConnectPanel: () => <p>浏览器钱包选择</p> }))

describe('PortfolioWalletEntry', () => {
  beforeEach(() => { mocks.connection.status = 'connected'; mocks.connection.chain = { name: 'Sepolia' } })

  it('does not enable management while restoring a cached account', () => {
    mocks.connection.status = 'reconnecting'
    render(<PortfolioWalletEntry />)
    expect(screen.getByRole('button', { name: '恢复连接中…' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: '管理钱包' })).not.toBeInTheDocument()
  })

  it('displays the actual chain and opens connection controls only on request', () => {
    mocks.connection.chain = { name: 'Ethereum' }
    render(<PortfolioWalletEntry />)
    expect(screen.getByText('Ethereum')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '管理钱包' }))
    expect(screen.getByRole('dialog', { name: '当前钱包' })).toBeInTheDocument()
    expect(screen.getByText('浏览器钱包选择')).toBeInTheDocument()
  })
})
