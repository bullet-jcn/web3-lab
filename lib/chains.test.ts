import { describe, expect, it } from 'vitest'
import { baseSepolia, mainnet, sepolia } from 'viem/chains'
import { ACTIVE_CHAINS, getTransactionExplorerUrl, WALLET_CHAINS, WRITE_CHAIN } from './chains'

const transactionHash = `0x${'ab'.repeat(32)}` as const

describe('chain registry', () => {
  it('uses the same declared chains for wallet configuration', () => {
    expect(WALLET_CHAINS.map((chain) => chain.id)).toEqual([sepolia.id, mainnet.id])
  })

  it('allows writes only on Sepolia while also showing Base Sepolia balances', () => {
    expect(WRITE_CHAIN.id).toBe(sepolia.id)
    expect(ACTIVE_CHAINS.map(chain => chain.chainId)).toEqual([sepolia.id, baseSepolia.id])
    expect(ACTIVE_CHAINS.filter(chain => chain.writeEnabled).map(chain => chain.chainId)).toEqual([WRITE_CHAIN.id])
  })

  it('builds transaction evidence links from the active chain registry', () => {
    expect(getTransactionExplorerUrl(sepolia.id, transactionHash)).toBe(
      `https://sepolia.etherscan.io/tx/${transactionHash}`,
    )
    expect(getTransactionExplorerUrl(mainnet.id, transactionHash)).toBeUndefined()
    expect(getTransactionExplorerUrl(undefined, transactionHash)).toBeUndefined()
  })
})
