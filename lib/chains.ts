import { base, baseSepolia, mainnet, sepolia } from 'viem/chains'
import type { Hash } from 'viem'
import { baseClient, baseSepoliaClient, mainnetClient, sepoliaClient } from './viemClient'

export const WALLET_CHAINS = [sepolia, mainnet] as const
export const WRITE_CHAIN = sepolia

const CHAIN_CONFIGS = {
  testnet: [
    { id: 'sepolia', name: 'Ethereum Sepolia', chain: sepolia, chainId: sepolia.id, client: sepoliaClient, writeEnabled: true },
    { id: 'baseSepolia', name: 'Base Sepolia', chain: baseSepolia, chainId: baseSepolia.id, client: baseSepoliaClient, writeEnabled: false },
  ],
  mainnet: [
    { id: 'ethereum', name: 'Ethereum', chain: mainnet, chainId: mainnet.id, client: mainnetClient, writeEnabled: false },
    { id: 'base', name: 'Base', chain: base, chainId: base.id, client: baseClient, writeEnabled: false },
  ],
} as const

// 只读列表独立于钱包选中的网络。收发仍需单独核对 WRITE_CHAIN。
const ACTIVE_CHAINS = CHAIN_CONFIGS.testnet
export type PortfolioChain = (typeof ACTIVE_CHAINS)[number]

type ChainBalanceConfig = (typeof CHAIN_CONFIGS)[keyof typeof CHAIN_CONFIGS][number]

export function isWriteChain(chainId: number | undefined): boolean {
  return chainId === WRITE_CHAIN.id
}

export function getTransactionExplorerUrl(chainId: number | undefined, hash: Hash): string | undefined {
  if (chainId === undefined) return undefined
  const chainConfig = ACTIVE_CHAINS.find((config) => config.chainId === chainId)
  const explorerUrl = chainConfig?.chain.blockExplorers?.default.url
  if (!explorerUrl) return undefined
  return `${explorerUrl.replace(/\/$/, '')}/tx/${hash}`
}

export { ACTIVE_CHAINS }
export type { ChainBalanceConfig }
