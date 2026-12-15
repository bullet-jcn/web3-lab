'use client'

import { useEffect } from 'react'
import { useConnection } from 'wagmi'
import { Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { WalletConnectPanel } from '@/components/wallet/WalletConnectPanel'
import { truncateAddress } from '@/lib/format'
import { isWalletConnectionReady } from '@/lib/walletConnection'

export function PortfolioWalletEntry() {
  // 订阅 Wagmi 的共享状态；钱包切账户/链时，Connector 更新 store，随后这里重新渲染。
  const connection = useConnection()
  const ready = isWalletConnectionReady(connection)
  const restoring = connection.status === 'reconnecting'
  const connecting = connection.status === 'connecting'
  const label = restoring ? '恢复连接中…' : connecting ? '连接中…' : ready && connection.address ? truncateAddress(connection.address) : '连接钱包'

  // 只观察状态，不负责维持或恢复连接；生产环境不输出，也不记录完整地址或签名内容。
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    console.info('[钱包状态]', {
      状态: connection.status,
      账户: connection.address ? truncateAddress(connection.address) : '未连接',
      链ID: connection.chainId,
      已就绪: ready,
    })
  }, [connection.status, connection.address, connection.chainId, ready])

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" aria-label={ready ? '管理钱包' : label} disabled={restoring || connecting} className="min-h-10 max-w-full gap-2" />}>
        <Wallet aria-hidden="true" className="size-4 shrink-0" />
        <span className="flex min-w-0 flex-col items-start text-left leading-tight">
          <span className="truncate">{label}</span>
          {ready && <span className="mt-0.5 max-w-40 truncate text-[11px] text-muted-foreground">{connection.chain?.name ?? `Chain ${connection.chainId}`}</span>}
        </span>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>{ready ? '当前钱包' : '连接钱包'}</DialogTitle>
          <DialogDescription>连接用于访问所选账户。签名和转账仍需在钱包中另行确认。</DialogDescription>
        </DialogHeader>
        <WalletConnectPanel compact />
      </DialogContent>
    </Dialog>
  )
}
