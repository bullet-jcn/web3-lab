'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatEther, type Address } from 'viem'
import { useBalance, useConfig, useConnection, usePublicClient, useSwitchChain } from 'wagmi'
import { getConnection } from 'wagmi/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { WRITE_CHAIN } from '@/lib/chains'
import { parseNativeTransferInput } from '@/lib/nativeTransferInput'
import { resolveNativeTransferBudget } from '@/lib/nativeTransferBudget'
import { createTransferReview, type NativeTransferReview } from '@/lib/transferReview'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { truncateAddress } from '@/lib/format'
import { useTransferDraft, type TransferDraft } from './TransferDraftProvider'
import { useTransferController } from './TransferOperationProvider'
import { Erc20TransferForm } from './Erc20TransferForm'

type Preparation = { state: 'idle' | 'checking' } | { state: 'error'; message: string } | { state: 'ready'; review: NativeTransferReview }

export function TransferAssetSelect() {
  const { asset, setAsset } = useTransferDraft()
  const submission = useTransferController()
  // 恢复中的交易归原资产所有，不用刷新后默认的 ETH 草稿冒充它。
  const selectedAsset = submission.operation ? submission.operation.kind === 'native' ? 'eth' : 'usdc' : asset
  return <div className="shrink-0">
    <label htmlFor="transfer-asset" className="sr-only">发送资产</label>
    <select id="transfer-asset" className="h-11 rounded-lg border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring" value={selectedAsset} disabled={submission.restoreState !== 'ready' || submission.busy || !!submission.operation} onChange={event => setAsset(event.target.value === 'usdc' ? 'usdc' : 'eth')}>
      <option value="eth">ETH</option><option value="usdc">USDC</option>
    </select>
  </div>
}

export function TransferPanel() {
  const connection = useConnection()
  const { mutate: switchChain, isPending: switching, error: switchError } = useSwitchChain()
  // 草稿归共享布局所有；离开 Send 仍保留，预检与 Review 则随表单卸载而丢弃。
  const { asset, draft, setDraft } = useTransferDraft()
  const submission = useTransferController()

  // 有原操作时只展示其状态与恢复入口，避免把当前账户的新表单混在原交易下面。
  if (submission.operation || submission.restoreState !== 'ready') return null

  if (!isWalletConnectionReady(connection) || !connection.address || !connection.connector) {
    return <p role="status" className="rounded-2xl border p-5 text-sm text-muted-foreground">{connection.status === 'reconnecting' || connection.status === 'connecting' ? '等待钱包连接完成后准备转账。' : '请先使用右上角连接钱包。'}</p>
  }
  if (connection.chainId !== WRITE_CHAIN.id) {
    return <div className="space-y-3 rounded-2xl border p-5">
      <p role="status" className="text-sm">当前钱包网络：{connection.chain?.name ?? `Chain ${connection.chainId}`}。请切换到 Sepolia 后准备转账。</p>
      <Button onClick={() => switchChain({ chainId: WRITE_CHAIN.id })} disabled={switching}>{switching ? '等待钱包切换…' : '切换到 Sepolia'}</Button>
      {switchError && <p role="alert" className="text-sm text-destructive">网络切换未完成，请在钱包确认后重试。</p>}
    </div>
  }
  const contextKey = `${connection.chainId}:${connection.address.toLowerCase()}:${connection.connector.uid}`
  return asset === 'eth'
      ? <NativeTransferForm key={contextKey} account={connection.address} contextKey={contextKey} draft={draft} onDraftChange={setDraft} />
      : <Erc20TransferForm key={contextKey} account={connection.address} contextKey={contextKey} draft={draft} onDraftChange={setDraft} />
}

function NativeTransferForm({ account, contextKey, draft, onDraftChange }: {
  account: Address
  contextKey: string
  draft: TransferDraft
  onDraftChange(draft: TransferDraft): void
}) {
  const config = useConfig()
  const submission = useTransferController()
  const client = usePublicClient({ chainId: WRITE_CHAIN.id })
  const balance = useBalance({ address: account, chainId: WRITE_CHAIN.id, query: { staleTime: 10_000, retry: 1 } })
  const [preparation, setPreparation] = useState<Preparation>({ state: 'idle' })
  const [showErrors, setShowErrors] = useState(false)
  const requestId = useRef(0)
  const recipientInput = useRef<HTMLInputElement>(null)
  const amountInput = useRef<HTMLInputElement>(null)
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  const wasReviewing = useRef(false)
  const reviewing = preparation.state === 'ready'
  const input = parseNativeTransferInput(draft.recipient, draft.amount)
  // 卸载与输入修改都会使旧请求失效；迟到的 RPC 结果不得生成新的复核单。
  useEffect(() => () => { requestId.current += 1 }, [])
  // 阶段替换后把键盘与读屏焦点带到新内容；首次进入不自动弹出手机键盘。
  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus()
    else if (wasReviewing.current) recipientInput.current?.focus()
    wasReviewing.current = reviewing
  }, [reviewing])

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
    if (!input.ok) {
      if (input.recipientError) recipientInput.current?.focus()
      else amountInput.current?.focus()
      return
    }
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

  if (preparation.state === 'ready') {
    const review = preparation.review
    return <section aria-labelledby="eth-review-title" className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <h2 ref={reviewHeading} id="eth-review-title" tabIndex={-1} className="rounded-md text-lg font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">复核 ETH 转账</h2>
      <p className="mt-4 text-xs text-muted-foreground sm:mt-5">发送金额</p>
      <p translate="no" className="mt-1 break-all text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{review.displayAmount} ETH</p>
      <dl className="mt-4 divide-y text-sm sm:mt-6">
        <div className="pb-4"><dt className="text-xs text-muted-foreground">收款地址</dt><dd translate="no" className="mt-2 break-all font-mono leading-6">{review.recipient}</dd></div>
        <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2 py-3 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-3"><dt className="text-muted-foreground">付款账户</dt><dd translate="no" className="break-all text-right font-mono text-xs leading-5">{review.account}</dd></div>
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">网络</dt><dd>{review.chainName} · {review.chainId}</dd></div>
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">网络费预算</dt><dd translate="no" className="break-all font-mono text-xs leading-5">{formatEther(review.gasCostLimit)} ETH</dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-muted-foreground sm:mt-4">下一步将在钱包中请求确认。网络费按最高预算预留，实际费用以链上回执为准。</p>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3 sm:mt-6">
        <Button className="h-12 min-w-0 px-3" disabled={submission.restoreState !== 'ready' || submission.busy || !!submission.operation} onClick={async () => {
          const id = requestId.current
          await submission.submit(review)
          if (requestId.current === id) setPreparation({ state: 'idle' })
        }}>{submission.busy ? '正在核对提交条件…' : '前往钱包确认'}</Button>
        <Button className="h-12 px-3" variant="outline" disabled={submission.busy} onClick={() => setPreparation({ state: 'idle' })}>返回修改</Button>
      </div>
    </section>
  }

  return <form onSubmit={prepare} noValidate className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6" aria-label="ETH 转账准备">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4 text-xs">
      <p className="text-muted-foreground">付款账户 <span translate="no" title={account} className="ml-1 font-mono text-foreground">{truncateAddress(account)}</span></p>
      <span className="rounded-full bg-muted px-2.5 py-1 font-medium">Sepolia</span>
    </div>
    <fieldset disabled={submission.busy || !!submission.operation} className="grid min-w-0 gap-6">
      <div className="grid gap-2">
        <label htmlFor="eth-recipient" className="text-sm font-medium">收款地址</label>
        <Input ref={recipientInput} id="eth-recipient" name="recipient" className="h-12 font-mono text-sm" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="0x…" value={draft.recipient} onChange={event => changeDraft({ recipient: event.target.value })} aria-invalid={showErrors && !input.ok && !!input.recipientError} aria-describedby={showErrors && !input.ok && input.recipientError ? 'eth-recipient-error' : undefined} />
        {showErrors && !input.ok && input.recipientError && <p id="eth-recipient-error" aria-live="polite" className="text-sm text-destructive">{input.recipientError}</p>}
      </div>
      <div className="rounded-xl border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="eth-amount" className="text-sm font-medium">ETH 数量</label>
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {balance.isError ? <Button type="button" variant="link" className="min-h-11 px-0 text-xs" aria-label="重新读取 ETH 余额" onClick={() => { void balance.refetch() }} disabled={balance.isFetching}>余额读取失败，重试</Button>
              : balance.data?.value === undefined ? '余额读取中…' : `余额：${formatEther(balance.data.value)} ETH`}
          </p>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border bg-background text-xl">Ξ</span>
          <Input ref={amountInput} id="eth-amount" name="amount" className="h-12 min-w-0 border-transparent bg-transparent text-right text-2xl font-medium tabular-nums shadow-none md:text-3xl dark:bg-transparent" inputMode="decimal" autoComplete="off" spellCheck={false} placeholder="0.0" value={draft.amount} onChange={event => changeDraft({ amount: event.target.value })} aria-invalid={showErrors && !input.ok && !!input.amountError} aria-describedby={showErrors && !input.ok && input.amountError ? 'eth-amount-error' : 'eth-amount-hint'} />
        </div>
        {showErrors && !input.ok && input.amountError && <p id="eth-amount-error" aria-live="polite" className="mt-2 text-sm text-destructive">{input.amountError}</p>}
        <p id="eth-amount-hint" className="mt-3 text-xs text-muted-foreground">网络费另计，预览时会核对余额与费用。</p>
      </div>
      <Button type="submit" className="h-12 w-full" disabled={preparation.state === 'checking'}>{preparation.state === 'checking' ? '正在检查余额与费用…' : '预览转账'}</Button>
      {preparation.state === 'checking' && <p role="status" className="text-sm text-muted-foreground">正在读取余额、估算 Gas 和网络费。</p>}
      {preparation.state === 'error' && <p role="alert" className="text-sm text-destructive">{preparation.message}</p>}
    </fieldset>
  </form>
}
