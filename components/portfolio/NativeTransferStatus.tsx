'use client'

import { useTransferDraft } from './TransferDraftProvider'
import { Button } from '@/components/ui/button'
import { TransactionExplorerLink } from '@/components/token/TransactionExplorerLink'
import { formatEther } from 'viem'
import { useState } from 'react'
import { Input } from '@/components/ui/input'

export function NativeTransferStatus() {
  const { submission } = useTransferDraft()
  const { operation, notice, busy } = submission
  const [recoveryHash, setRecoveryHash] = useState('')
  const [recovering, setRecovering] = useState(false)
  if (!operation && !notice) return null
  const label = !operation ? '' : operation.stage === 'awaiting-wallet' ? busy ? recovering ? '正在核对交易' : '等待钱包确认' : '提交结果待核对'
    : operation.stage === 'confirmed' ? '链上执行成功' : operation.stage === 'reverted' ? '链上执行失败' : '已提交，待查询链上结果'
  return <section aria-label="ETH 交易状态" className="mb-6 space-y-3 rounded-2xl border p-5 text-sm" aria-live="polite">
    {operation && <>
      <h2 className="font-semibold">{label}</h2>
      <p className="break-all font-mono">原交易付款账户：{operation.account}</p>
      <p>网络：Sepolia · {operation.chainId}</p>
      <p className="break-all font-mono">原交易收款地址：{operation.recipient}</p>
      <p>{formatEther(BigInt(operation.value))} ETH</p>
      {'hash' in operation && <>
        <TransactionExplorerLink chainId={operation.chainId} hash={operation.hash} label="查看交易" />
        <Button variant="outline" disabled={busy} onClick={() => { void submission.checkReceipt() }}>{busy ? '正在查询…' : '查询链上结果'}</Button>
      </>}
      {operation.stage === 'awaiting-wallet' && !busy && <div className="space-y-3">
        <p>刷新时尚未保存 Hash，当前无法判断是否已发送。请先核对钱包活动，本页不会自动重发。</p>
        <form className="space-y-2" onSubmit={async event => {
          event.preventDefault(); setRecovering(true)
          try { await submission.checkReceipt(recoveryHash) } finally { setRecovering(false) }
        }}>
          <label htmlFor="eth-recovery-hash" className="block">本次交易 Hash</label>
          <Input id="eth-recovery-hash" autoComplete="off" spellCheck={false} placeholder="从钱包活动复制 0x…" value={recoveryHash} onChange={event => setRecoveryHash(event.target.value)} />
          <p className="text-xs text-muted-foreground">请使用本次操作的 Hash，不要使用同地址、同金额的历史交易。</p>
          <Button type="submit" variant="outline">核对并恢复查询</Button>
        </form>
        <Button variant="outline" onClick={() => {
          if (window.confirm('请先取消钱包中仍在等待的请求，并核对钱包活动。仅清除本地记录不会取消可能已发送的链上交易。确认清除？')) submission.discardUnresolved()
        }}>已核对钱包，清除本地记录</Button>
      </div>}
      {['confirmed', 'reverted'].includes(operation.stage) && <>
        <p className="text-xs text-muted-foreground">结果依据当前查询到的区块回执，尚不等于最终确定性。</p>
        <Button variant="outline" onClick={submission.finish} disabled={busy}>开始新的转账</Button>
      </>}
    </>}
    {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
  </section>
}
