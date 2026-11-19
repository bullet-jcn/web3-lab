'use client'

import { useTransferDraft } from './TransferDraftProvider'
import { Button } from '@/components/ui/button'
import { TransactionExplorerLink } from '@/components/token/TransactionExplorerLink'
import { formatEther } from 'viem'

export function NativeTransferStatus() {
  const { submission } = useTransferDraft()
  const { operation, notice, busy } = submission
  if (!operation && !notice) return null
  const label = !operation ? '' : operation.stage === 'awaiting-wallet' ? busy ? '等待钱包确认' : '提交结果待核对'
    : operation.stage === 'confirmed' ? '链上执行成功' : operation.stage === 'reverted' ? '链上执行失败' : '已提交，待查询链上结果'
  return <section aria-label="ETH 交易状态" className="mb-6 space-y-3 rounded-2xl border p-5 text-sm" aria-live="polite">
    {operation && <>
      <h2 className="font-semibold">{label}</h2>
      <p className="break-all font-mono">付款账户：{operation.account}</p>
      <p>网络：Sepolia · {operation.chainId}</p>
      <p className="break-all font-mono">收款地址：{operation.recipient}</p>
      <p>{formatEther(BigInt(operation.value))} ETH</p>
      {'hash' in operation && <>
        <TransactionExplorerLink chainId={operation.chainId} hash={operation.hash} label="查看交易" />
        <Button variant="outline" disabled={busy} onClick={() => { void submission.checkReceipt() }}>{busy ? '正在查询…' : '查询链上结果'}</Button>
      </>}
      {operation.stage === 'awaiting-wallet' && !busy && <p>请先在钱包活动中核对是否已发送，本页不会自动重新请求签名。</p>}
      {['confirmed', 'reverted'].includes(operation.stage) && <>
        <p className="text-xs text-muted-foreground">结果依据当前查询到的区块回执，尚不等于最终确定性。</p>
        <Button variant="outline" onClick={submission.finish} disabled={busy}>开始新的转账</Button>
      </>}
    </>}
    {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
  </section>
}
