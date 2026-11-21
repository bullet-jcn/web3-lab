import type { Metadata } from 'next'
import { TransferAssetSelect, TransferPanel } from '@/components/portfolio/TransferPanel'
import { NativeTransferStatus } from '@/components/portfolio/NativeTransferStatus'

export const metadata: Metadata = { title: '发送资产' }

export default function SendPage() {
  return <section aria-labelledby="send-title" className="mx-auto max-w-xl">
    <div className="flex items-center justify-between gap-3">
      <h1 id="send-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">发送资产</h1>
      <TransferAssetSelect />
    </div>
    <p className="mt-2 mb-6 text-sm text-muted-foreground">核对资产与网络，复核后再确认。</p>
    <NativeTransferStatus />
    <TransferPanel />
  </section>
}
