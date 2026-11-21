'use client'

import { useTransferController } from './TransferOperationProvider'
import { Button } from '@/components/ui/button'
import { TransactionExplorerLink } from '@/components/token/TransactionExplorerLink'
import { formatUnits } from 'viem'
import { useState } from 'react'
import { Input } from '@/components/ui/input'

export function TransferStatus() {
  const submission = useTransferController()
  const { operation, notice, busy, task, restoreState, trackingState, trackingIssue } = submission
  const [recoveryHash, setRecoveryHash] = useState('')
  if (!operation && !notice && restoreState === 'ready') return null
  let label = trackingState === 'paused' ? '暂时无法确认交易结果' : '等待链上确认'
  if (operation?.stage === 'awaiting-wallet') {
    label = '提交结果待核对'
    if (task === 'wallet') label = '等待钱包确认'
    if (task === 'receipt') label = '正在核对交易'
  }
  if (operation?.stage === 'confirmed') label = '链上执行成功'
  if (operation?.stage === 'reverted') label = '链上执行失败'
  if (operation?.stage === 'cancelled') label = '原转账已取消'
  if (operation?.stage === 'replaced') label = '原转账已被替换'
  return <section aria-label="转账状态" className="mb-6 space-y-3 rounded-2xl border p-5 text-sm" aria-live="polite">
    {restoreState === 'loading' && <p>正在读取转账记录…</p>}
    {restoreState === 'error' && <div className="space-y-3">
      <h2 className="font-semibold">交易记录暂不可用</h2>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" disabled={busy} onClick={submission.restore}>重新读取记录</Button>
        <Button variant="outline" disabled={busy} onClick={() => {
          if (window.confirm('请先取消仍在等待的钱包请求并核对钱包活动。仅清理无法读取的本地记录，不会取消链上交易；新出现的有效记录会保留。确认清理？')) void submission.clearUnreadableRecord()
        }}>核对钱包后清理损坏记录</Button>
      </div>
    </div>}
    {operation && <>
      <h2 className="font-semibold">{label}</h2>
      <p className="break-all font-mono">原交易付款账户：{operation.account}</p>
      <p>网络：Sepolia · {operation.chainId}</p>
      <p className="break-all font-mono">原交易收款地址：{operation.recipient}</p>
      <p>{formatUnits(BigInt(operation.amount), operation.kind === 'native' ? 18 : operation.decimals)} {operation.kind === 'native' ? 'ETH' : 'USDC'}</p>
      {operation.kind === 'erc20' && <p className="break-all font-mono">代币合约：{operation.tokenAddress}</p>}
      {'hash' in operation && <>
        <TransactionExplorerLink chainId={operation.chainId} hash={operation.hash} label="查看交易" />
        {operation.replacement && <div className="space-y-2">
          <TransactionExplorerLink chainId={operation.chainId} hash={operation.replacement.originalHash} label="查看原交易" />
          <p>{operation.replacement.reason === 'repriced' ? '费用已调整，正在展示同一笔转账的新 Hash。' : '原交易已由同一账户、同一 nonce 的另一笔交易替换，不代表原收款地址收到资产。'}</p>
        </div>}
        {operation.stage === 'submitted' && <p>{trackingState === 'paused'
          ? trackingIssue === 'transfer-log' ? '已取得回执，但未找到与本次 USDC 转账匹配的 Transfer 记录。请核对钱包活动；不会自动重新发送。'
            : trackingIssue === 'identity' ? '查询到的交易与原记录不一致，请先核对钱包活动。Hash 和记录已保留。' : '查询超时或网络暂不可用，Hash 和记录已保留；恢复查询不会重新转账。'
          : '正在自动查询回执，刷新或切换页面后仍可继续追踪。'}</p>}
        {operation.stage === 'submitted' && trackingState === 'paused' && <Button variant="outline" disabled={busy} onClick={submission.retryTracking}>继续查询链上结果</Button>}
      </>}
      {operation.stage === 'awaiting-wallet' && !busy && restoreState === 'ready' && <div className="space-y-3">
        <p>尚未获得交易 Hash，当前无法判断是否已发送。请先核对钱包活动，本页不会自动重发。</p>
        <form className="space-y-2" onSubmit={event => {
          event.preventDefault()
          void submission.checkReceipt(recoveryHash)
        }}>
          <label htmlFor="eth-recovery-hash" className="block">本次交易 Hash</label>
          <Input id="eth-recovery-hash" autoComplete="off" spellCheck={false} placeholder="从钱包活动复制 0x…" value={recoveryHash} onChange={event => setRecoveryHash(event.target.value)} />
          <p className="text-xs text-muted-foreground">请使用本次操作的 Hash，不要使用同地址、同金额的历史交易。</p>
          <Button type="submit" variant="outline">核对并恢复查询</Button>
        </form>
        <Button variant="outline" onClick={() => {
          if (window.confirm('请先取消钱包中仍在等待的请求，并核对钱包活动。仅清除本地记录不会取消可能已发送的链上交易。确认清除？')) void submission.discardUnresolved()
        }}>已核对钱包，清除本地记录</Button>
      </div>}
      {['confirmed', 'reverted', 'cancelled', 'replaced'].includes(operation.stage) && <>
        <p className="text-xs text-muted-foreground">结果依据当前查询到的区块回执，尚不等于最终确定性。</p>
        <Button variant="outline" onClick={() => { void submission.finish() }} disabled={busy}>开始新的转账</Button>
      </>}
    </>}
    {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
  </section>
}
