import { createPublicClient } from 'viem'
import { sepolia, baseSepolia, mainnet } from 'viem/chains'
import { createRpcTransport, getRpcProviders } from './rpc'

// Ethereum Sepolia
export const sepoliaClient = createPublicClient({
  chain: sepolia,
  transport: createRpcTransport(getRpcProviders(sepolia.id)),
})

// Base Sepolia
export const baseSepoliaClient = createPublicClient({
  chain: baseSepolia,
  transport: createRpcTransport(getRpcProviders(baseSepolia.id)),
})

// 旧版 SIWE 接口仍需要主网客户端验证签名。
export const mainnetClient = createPublicClient({
  chain: mainnet,
  transport: createRpcTransport(getRpcProviders(mainnet.id)),
})
