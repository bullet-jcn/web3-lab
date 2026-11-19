import { createConfig } from 'wagmi'
import { mainnet, sepolia } from 'wagmi/chains'
import { injected } from 'wagmi/connectors/injected'
import { walletConnect } from 'wagmi/connectors/walletConnect'
import { WALLET_CHAINS } from './chains'
import { createRpcTransport, getRpcProviders } from './rpc'
import { normalizeWalletConnectProjectId } from './walletConnection'

export const walletConnectProjectId = normalizeWalletConnectProjectId(
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
)

const connectors = walletConnectProjectId
  ? [
      injected(),
      walletConnect({
        projectId: walletConnectProjectId,
        showQrModal: true,
      }),
    ]
  : [injected()]

// 连接状态保存在这份 config 的共享 store 中，各处 useConnection 订阅同一份状态。
// 未自定义 storage 时，Wagmi 在浏览器用 localStorage 保存恢复线索，不保存私钥。
export const config = createConfig({
  chains: WALLET_CHAINS,
  connectors,
  transports: {
    [sepolia.id]: createRpcTransport(getRpcProviders(sepolia.id)),
    [mainnet.id]: createRpcTransport(getRpcProviders(mainnet.id)),
  },
  // 先完成服务端首屏渲染，再由浏览器恢复状态；不代表服务端能连接用户的钱包。
  ssr: true,
})
