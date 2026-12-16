import { baseSepolia, mainnet, sepolia } from 'viem/chains'
import type { Hash } from 'viem'
import { baseSepoliaClient, sepoliaClient } from './viemClient'

export const WALLET_CHAINS = [sepolia, mainnet] as const
export const WRITE_CHAIN = sepolia

// 只读列表独立于钱包选中的网络。收发仍需单独核对 WRITE_CHAIN。
export const ACTIVE_CHAINS = [
  { id: 'sepolia', name: 'Ethereum Sepolia', chain: sepolia, chainId: sepolia.id, client: sepoliaClient, writeEnabled: true },
  { id: 'baseSepolia', name: 'Base Sepolia', chain: baseSepolia, chainId: baseSepolia.id, client: baseSepoliaClient, writeEnabled: false },
] as const
export type PortfolioChain = (typeof ACTIVE_CHAINS)[number]

export function getTransactionExplorerUrl(chainId: number | undefined, hash: Hash): string | undefined {
  if (chainId === undefined) return undefined
  const chainConfig = ACTIVE_CHAINS.find((config) => config.chainId === chainId)
  const explorerUrl = chainConfig?.chain.blockExplorers?.default.url
  if (!explorerUrl) return undefined
  return `${explorerUrl.replace(/\/$/, '')}/tx/${hash}`
}
