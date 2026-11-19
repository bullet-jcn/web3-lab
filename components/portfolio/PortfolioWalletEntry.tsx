'use client'

import { useConnection } from 'wagmi'
import { Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { WalletConnectPanel } from '@/components/wallet/WalletConnectPanel'
import { truncateAddress } from '@/lib/format'
import { isWalletConnectionReady } from '@/lib/walletConnection'

export function PortfolioWalletEntry() {
  const connection = useConnection()
  const ready = isWalletConnectionReady(connection)
  const restoring = connection.status === 'reconnecting'
  const connecting = connection.status === 'connecting'
  const label = restoring ? '恢复连接中…' : connecting ? '连接中…' : ready && connection.address ? truncateAddress(connection.address) : '连接钱包'

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" aria-label={ready ? '管理钱包' : label} disabled={restoring || connecting} className="min-h-10 max-w-full gap-2" />}>
        <Wallet aria-hidden="true" className="size-4 shrink-0" />
        <span className="flex min-w-0 flex-col items-start text-left leading-tight">
          <span className="truncate">{label}</span>
          {ready && <span className="mt-0.5 max-w-40 truncate text-[11px] text-muted-foreground">{connection.chain?.name ?? `Chain ${connection.chainId}`}</span>}
        </span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{ready ? '当前钱包' : '连接钱包'}</DialogTitle>
          <DialogDescription>连接用于访问所选账户。签名和转账仍需在钱包中另行确认。</DialogDescription>
        </DialogHeader>
        <WalletConnectPanel compact />
      </DialogContent>
    </Dialog>
  )
}
