import type { Metadata } from 'next'
import { NativeTransferPanel } from '@/components/portfolio/NativeTransferPanel'
import { NativeTransferStatus } from '@/components/portfolio/NativeTransferStatus'

export const metadata: Metadata = { title: '发送 ETH' }

export default function SendPage() {
  return <section aria-labelledby="send-title" className="mx-auto max-w-2xl">
    <h1 id="send-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">准备 ETH 转账</h1>
    <p className="mt-2 mb-6 text-sm text-muted-foreground">核对账户与网络，填写收款地址和金额后预览。</p>
    <NativeTransferStatus />
    <NativeTransferPanel />
  </section>
}
