'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatEther, type Address } from 'viem'
import { useConfig, useConnection, usePublicClient, useSwitchChain } from 'wagmi'
import { getConnection } from 'wagmi/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { WRITE_CHAIN } from '@/lib/chains'
import { parseNativeTransferInput } from '@/lib/nativeTransferInput'
import { resolveNativeTransferBudget } from '@/lib/nativeTransferBudget'
import { createTransferReview, type NativeTransferReview } from '@/lib/transferReview'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { useTransferDraft, type TransferDraft } from './TransferDraftProvider'
import { useNativeTransferController } from './NativeTransferOperationProvider'

type Preparation = { state: 'idle' | 'checking' } | { state: 'error'; message: string } | { state: 'ready'; review: NativeTransferReview }

export function NativeTransferPanel() {
  const connection = useConnection()
  const { mutate: switchChain, isPending: switching, error: switchError } = useSwitchChain()
  // 草稿归共享布局所有；离开 Send 仍保留，预检与 Review 则随表单卸载而丢弃。
  const { draft, setDraft } = useTransferDraft()
  const submission = useNativeTransferController()

  // 有原操作时只展示其状态与恢复入口，避免把当前账户的新表单混在原交易下面。
  if (submission.operation || submission.restoreState !== 'ready') return null

  if (!isWalletConnectionReady(connection) || !connection.address || !connection.connector) {
    return <p role="status" className="rounded-2xl border p-5 text-sm text-muted-foreground">{connection.status === 'reconnecting' || connection.status === 'connecting' ? '等待钱包连接完成后准备转账。' : '请先使用右上角连接钱包。'}</p>
  }
  if (connection.chainId !== WRITE_CHAIN.id) {
    return <div className="space-y-3 rounded-2xl border p-5">
      <p role="status" className="text-sm">当前钱包网络：{connection.chain?.name ?? `Chain ${connection.chainId}`}。请切换到 Sepolia 后准备 ETH 转账。</p>
      <Button onClick={() => switchChain({ chainId: WRITE_CHAIN.id })} disabled={switching}>{switching ? '等待钱包切换…' : '切换到 Sepolia'}</Button>
      {switchError && <p role="alert" className="text-sm text-destructive">网络切换未完成，请在钱包确认后重试。</p>}
    </div>
  }
  const contextKey = `${connection.chainId}:${connection.address.toLowerCase()}:${connection.connector.uid}`
  return <NativeTransferForm key={contextKey} account={connection.address} contextKey={contextKey} draft={draft} onDraftChange={setDraft} />
}

function NativeTransferForm({ account, contextKey, draft, onDraftChange }: {
  account: Address
  contextKey: string
  draft: TransferDraft
  onDraftChange(draft: TransferDraft): void
}) {
  const config = useConfig()
  const submission = useNativeTransferController()
  const client = usePublicClient({ chainId: WRITE_CHAIN.id })
  const [preparation, setPreparation] = useState<Preparation>({ state: 'idle' })
  const [showErrors, setShowErrors] = useState(false)
  const requestId = useRef(0)
  const input = parseNativeTransferInput(draft.recipient, draft.amount)
  // 卸载与输入修改都会使旧请求失效；迟到的 RPC 结果不得生成新的复核单。
  useEffect(() => () => { requestId.current += 1 }, [])

  function changeDraft(patch: Partial<TransferDraft>) {
    requestId.current += 1
    setPreparation({ state: 'idle' })
    setShowErrors(false)
    onDraftChange({ ...draft, ...patch })
  }

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (preparation.state === 'checking') return
    setShowErrors(true)
    if (!input.ok) return
    if (!client) {
      setPreparation({ state: 'error', message: '当前网络暂不可用，请重试。' })
      return
    }
    const id = ++requestId.current
    // 完成时直接核对 SDK 的最新状态，避免依赖发起请求时捕获的旧账户或链。
    const isCurrent = () => {
      const current = getConnection(config)
      return requestId.current === id && isWalletConnectionReady(current)
        && `${current.chainId}:${current.address?.toLowerCase()}:${current.connector?.uid}` === contextKey
    }
    setPreparation({ state: 'checking' })
    try {
      const balance = await client.getBalance({ address: account })
      if (!isCurrent()) return
      if (balance <= input.value) {
        setPreparation({ state: 'error', message: 'ETH 余额不足，需同时覆盖转账金额和网络费。' })
        return
      }
      const [gas, fees] = await Promise.all([
        client.estimateGas({ account, to: input.recipient, value: input.value }),
        client.estimateFeesPerGas({ type: 'eip1559' }),
      ])
      if (!isCurrent()) return
      // RPC 负责估算执行；前端再用 bigint 比较：余额 >= 金额 + gas × maxFeePerGas。
      const budget = resolveNativeTransferBudget({ value: input.value, balance, gas, maxFeePerGas: fees.maxFeePerGas })
      if (budget.state === 'unavailable') throw new Error('Missing fee estimate')
      if (budget.state === 'insufficient') {
        setPreparation({ state: 'error', message: 'ETH 余额不足，需同时覆盖转账金额和网络费。' })
        return
      }
      const review = createTransferReview({
        kind: 'native', account, contextKey, chainId: WRITE_CHAIN.id, chainName: WRITE_CHAIN.name,
        recipient: input.recipient, displayAmount: formatEther(input.value), symbol: 'ETH',
        value: input.value, balance, gas, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas, gasCostLimit: budget.gasCostLimit,
      })
      setPreparation({ state: 'ready', review })
      if (process.env.NODE_ENV === 'development') console.info('[ETH 预检]', { 状态: '已生成复核', 链ID: review.chainId })
    } catch {
      if (isCurrent()) setPreparation({ state: 'error', message: '无法完成转账预检，请核对余额和收款地址后重试。' })
    }
  }

  return <div className="space-y-6">
    <dl className="grid gap-3 rounded-2xl border p-5 text-sm">
      <div><dt className="text-xs text-muted-foreground">付款账户</dt><dd className="mt-1 break-all font-mono">{account}</dd></div>
      <div><dt className="text-xs text-muted-foreground">网络</dt><dd className="mt-1">Sepolia · {WRITE_CHAIN.id}</dd></div>
    </dl>
    <form onSubmit={prepare} noValidate className="space-y-5 rounded-2xl border bg-card p-5 sm:p-6" aria-label="ETH 转账准备">
      <fieldset disabled={submission.busy || !!submission.operation} className="contents">
      <div className="space-y-2">
        <label htmlFor="eth-recipient" className="text-sm font-medium">收款地址</label>
        <Input id="eth-recipient" autoComplete="off" spellCheck={false} placeholder="0x…" value={draft.recipient} onChange={event => changeDraft({ recipient: event.target.value })} aria-invalid={showErrors && !input.ok && !!input.recipientError} aria-describedby={showErrors && !input.ok && input.recipientError ? 'eth-recipient-error' : undefined} />
        {showErrors && !input.ok && input.recipientError && <p id="eth-recipient-error" className="text-sm text-destructive">{input.recipientError}</p>}
      </div>
      <div className="space-y-2">
        <label htmlFor="eth-amount" className="text-sm font-medium">ETH 数量</label>
        <Input id="eth-amount" inputMode="decimal" autoComplete="off" placeholder="0.0" value={draft.amount} onChange={event => changeDraft({ amount: event.target.value })} aria-invalid={showErrors && !input.ok && !!input.amountError} aria-describedby={showErrors && !input.ok && input.amountError ? 'eth-amount-error' : undefined} />
        {showErrors && !input.ok && input.amountError && <p id="eth-amount-error" className="text-sm text-destructive">{input.amountError}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={preparation.state === 'checking'}>{preparation.state === 'checking' ? '正在检查余额与费用…' : '预览转账'}</Button>
      {preparation.state === 'checking' && <p role="status" className="text-sm text-muted-foreground">正在读取余额、估算 Gas 和网络费。</p>}
      {preparation.state === 'error' && <p role="alert" className="text-sm text-destructive">{preparation.message}</p>}
      </fieldset>
    </form>
    {preparation.state === 'ready' && <section aria-labelledby="eth-review-title" className="space-y-4 rounded-2xl border p-5 sm:p-6">
      <h2 id="eth-review-title" className="text-lg font-semibold">复核 ETH 转账</h2>
      <dl className="grid gap-4 text-sm">
        {[
          ['付款账户', preparation.review.account],
          ['网络', `${preparation.review.chainName} · ${preparation.review.chainId}`],
          ['收款地址', preparation.review.recipient],
          ['转账数量', `${preparation.review.displayAmount} ETH`],
          ['网络费预算', `${formatEther(preparation.review.gasCostLimit)} ETH`],
        ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-all font-mono">{value}</dd></div>)}
      </dl>
      <p className="text-xs leading-6 text-muted-foreground">复核不会发送交易。网络费预算基于当前估算，最终费用以钱包确认和链上执行为准。</p>
      <div className="flex flex-wrap gap-3">
        <Button disabled={submission.restoreState !== 'ready' || submission.busy || !!submission.operation} onClick={async () => {
          const id = requestId.current
          await submission.submit(preparation.review)
          if (requestId.current === id) setPreparation({ state: 'idle' })
        }}>{submission.busy ? '正在处理，请在钱包确认…' : '确认并请求钱包'}</Button>
        <Button variant="outline" disabled={submission.busy} onClick={() => setPreparation({ state: 'idle' })}>返回修改</Button>
      </div>
    </section>}
  </div>
}
