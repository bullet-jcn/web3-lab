import type { Metadata } from 'next'
import { NativeTransferPanel } from '@/components/portfolio/NativeTransferPanel'
import { NativeTransferStatus } from '@/components/portfolio/NativeTransferStatus'

export const metadata: Metadata = { title: '发送 ETH' }

export default function SendPage() {
  return <section aria-labelledby="send-title" className="mx-auto max-w-xl">
    <h1 id="send-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">发送 ETH</h1>
    <p className="mt-2 mb-6 text-sm text-muted-foreground">通过已连接的钱包在 Sepolia 转账，复核后再确认。</p>
    <NativeTransferStatus />
    <NativeTransferPanel />
  </section>
}
