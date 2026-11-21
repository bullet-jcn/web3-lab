'use client'

import { useState } from 'react'
import { ArrowDownLeft, Check, Copy } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { Address } from 'viem'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { WRITE_CHAIN } from '@/lib/chains'

// 只接收父级已核对的当前地址；不保存钱包信息，也不发起签名或链上请求。
export function ReceiveDialog({ address }: { address: Address }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" className="min-h-11 px-4" />}>
        <ArrowDownLeft aria-hidden="true" className="size-4" />
        收款
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>接收资产</DialogTitle>
          <DialogDescription>向此账户接收 Sepolia ETH 或 USDC，无需签名。</DialogDescription>
        </DialogHeader>
        {/* 账户变化时重建局部反馈，避免新地址沿用旧地址的“已复制”。 */}
        <ReceiveAddress key={address} address={address} />
      </DialogContent>
    </Dialog>
  )
}

function ReceiveAddress({ address }: { address: Address }) {
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle')

  async function copyAddress() {
    setCopyState('copying')
    try {
      await navigator.clipboard.writeText(address)
      setCopyState('copied')
    } catch {
      setCopyState('error')
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      <p className="text-center text-sm font-medium">{WRITE_CHAIN.name} · Chain ID {WRITE_CHAIN.id}</p>
      <div className="mx-auto w-fit max-w-full rounded-xl border bg-white p-2">
        <QRCodeSVG value={address} size={208} level="M" marginSize={4} role="img" aria-label="收款地址二维码" className="h-auto max-w-full" />
      </div>
      <dl className="rounded-lg bg-muted/50 p-3">
        <dt className="text-xs text-muted-foreground">收款地址</dt>
        <dd translate="no" className="mt-2 break-all font-mono text-sm leading-6 select-all">{address}</dd>
      </dl>
      <p className="text-xs leading-5 text-muted-foreground">二维码仅包含地址，付款时仍需选择 Sepolia 网络。</p>
      <Button onClick={() => { void copyAddress() }} disabled={copyState === 'copying'} className="min-h-12 w-full">
        {copyState === 'copied' ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
        {copyState === 'copying' ? '复制中…' : copyState === 'copied' ? '已复制地址' : '复制地址'}
      </Button>
      <p role="status" className={`min-h-5 text-xs leading-5 ${copyState === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
        {copyState === 'error' ? '复制失败，请长按或选中上方地址手动复制。' : copyState === 'copied' ? '已复制，请在付款钱包核对地址和网络。' : null}
      </p>
    </div>
  )
}
