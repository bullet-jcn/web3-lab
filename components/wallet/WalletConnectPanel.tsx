'use client'

import { useState } from 'react'
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from 'wagmi'
import { sepolia } from 'viem/chains'
import { Button } from '@/components/ui/button'
import { truncateAddress } from '@/lib/format'
import { getWalletConnectionErrorMessage } from '@/lib/walletConnection'

function connectorLabel(connector: { name: string }): string {
  if (connector.name === 'Injected') return '浏览器扩展钱包'
  return connector.name
}

export function WalletConnectPanel() {
  const {
    address,
    chain,
    chainId,
    connector: activeConnector,
    isConnected,
    isConnecting,
    isReconnecting,
  } = useConnection()
  const { mutateAsync: connectAsync } = useConnect()
  const connectors = useConnectors()
  const { mutate: disconnect, isPending: isDisconnecting, error: disconnectError } = useDisconnect()
  const { mutate: switchChain, error: switchChainError, isPending: isSwitchingChain } = useSwitchChain()
  const [connectingConnectorUid, setConnectingConnectorUid] = useState<string | null>(null)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const isConnectionBusy = isConnecting || isReconnecting || connectingConnectorUid !== null

  async function connectConnector(connector: (typeof connectors)[number]) {
    if (isConnected || isConnectionBusy) return
    setConnectingConnectorUid(connector.uid)
    setConnectionError(null)
    try {
      await connectAsync({ connector })
    } catch (error) {
      setConnectionError(getWalletConnectionErrorMessage(error))
    } finally {
      setConnectingConnectorUid(null)
    }
  }

  function handleDisconnect() {
    setConnectionError(null)
    disconnect()
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2" aria-live="polite">
        {isReconnecting ? (
          <p className="text-sm text-muted-foreground">正在恢复钱包连接，不会在恢复完成前启用写操作…</p>
        ) : isConnected && address ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="destructive" onClick={handleDisconnect} disabled={isDisconnecting}>
                {isDisconnecting ? '断开中…' : '断开连接'}
              </Button>
              <p className="font-mono text-sm" title={address}>{truncateAddress(address)}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              已连接：{activeConnector ? connectorLabel(activeConnector) : '未知钱包'}
              {chain ? ` · ${chain.name} (${chain.id})` : chainId ? ` · chainId ${chainId}` : ''}
            </p>
          </div>
        ) : isConnecting ? (
          <Button disabled>连接中…</Button>
        ) : null}
      </div>

      {!isConnected && !isReconnecting && (
        <div id="wallet-selector" className="space-y-2 rounded-md border border-border p-3" role="region" aria-label="钱包选择">
          {connectors.map((connector) => {
            const isThisConnectorConnecting = connectingConnectorUid === connector.uid
            const label = connectorLabel(connector)
            return (
              <div key={connector.uid} className="flex items-center justify-between gap-3 rounded-md bg-muted/50 p-2">
                <div>
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">使用浏览器中已安装或已注入的钱包。</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  aria-label={`连接 ${label}`}
                  onClick={() => { void connectConnector(connector) }}
                  disabled={isConnectionBusy}
                >{isThisConnectorConnecting ? '连接中…' : '连接'}</Button>
              </div>
            )
          })}
          {connectors.length === 0 && <p className="text-sm text-destructive">未检测到浏览器钱包，请安装或打开钱包后重试。</p>}
        </div>
      )}

      {connectionError && <p className="text-sm text-destructive" role="alert">{connectionError}</p>}
      {disconnectError && <p className="text-sm text-destructive" role="alert">断开连接失败，请重试</p>}

      {isConnected && !isReconnecting && (
        <div className="space-y-2 border-t border-gray-200 pt-3 dark:border-neutral-800">
          <p className="text-xs text-muted-foreground">切换网络会请求当前钱包确认，不会自动发起交易。</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              onClick={() => switchChain({ chainId: sepolia.id })}
              disabled={isSwitchingChain || chainId === sepolia.id}
            >{isSwitchingChain ? '切换中…' : chainId === sepolia.id ? '当前：Sepolia' : '切换到 Sepolia'}</Button>
          </div>
          {switchChainError && (
            <p className="text-sm text-destructive" role="alert">切换网络失败，请在钱包中确认目标网络后重试</p>
          )}
        </div>
      )}
    </div>
  )
}
