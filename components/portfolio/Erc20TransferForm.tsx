'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BaseError, ContractFunctionRevertedError, encodeFunctionData, erc20Abi, formatEther, formatUnits, type Address } from 'viem'
import { useConfig, usePublicClient, useReadContract } from 'wagmi'
import { getConnection } from 'wagmi/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SEPOLIA_USDC_ASSET as asset } from '@/lib/assetRegistry'
import { parseErc20TransferInput } from '@/lib/erc20TransferInput'
import { truncateAddress } from '@/lib/format'
import { resolveNativeTransferBudget } from '@/lib/nativeTransferBudget'
import { createTransferReview, type Erc20TransferReview } from '@/lib/transferReview'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { WRITE_CHAIN } from '@/lib/chains'
import type { TransferDraft } from './TransferDraftProvider'
import { useTransferController } from './TransferOperationProvider'

type Preparation = { state: 'idle' | 'checking' } | { state: 'error'; message: string } | { state: 'ready'; review: Erc20TransferReview }

export function Erc20TransferForm({ account, contextKey, draft, onDraftChange }: {
  account: Address
  contextKey: string
  draft: TransferDraft
  onDraftChange(draft: TransferDraft): void
}) {
  const config = useConfig()
  const submission = useTransferController()
  const client = usePublicClient({ chainId: asset.chainId })
  const balance = useReadContract({ address: asset.address, chainId: asset.chainId, abi: erc20Abi, functionName: 'balanceOf', args: [account], query: { staleTime: 10_000, retry: 1 } })
  const [preparation, setPreparation] = useState<Preparation>({ state: 'idle' })
  const [showErrors, setShowErrors] = useState(false)
  const requestId = useRef(0)
  const recipientInput = useRef<HTMLInputElement>(null)
  const amountInput = useRef<HTMLInputElement>(null)
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  const wasReviewing = useRef(false)
  const reviewing = preparation.state === 'ready'
  const input = parseErc20TransferInput(draft.recipient, draft.amount, asset.decimals)
  useEffect(() => () => { requestId.current += 1 }, [])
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
    if (!client) { setPreparation({ state: 'error', message: '当前网络暂不可用，请重试。' }); return }
    const id = ++requestId.current
    const isCurrent = () => {
      const current = getConnection(config)
      return requestId.current === id && isWalletConnectionReady(current)
        && `${current.chainId}:${current.address?.toLowerCase()}:${current.connector?.uid}` === contextKey
    }
    setPreparation({ state: 'checking' })
    try {
      // 展示余额可缓存，复核必须读取当前余额，并校验链上精度与登记资产一致。
      const [tokenBalance, nativeBalance, decimals] = await Promise.all([
        client.readContract({ address: asset.address, abi: erc20Abi, functionName: 'balanceOf', args: [account] }),
        client.getBalance({ address: account }),
        client.readContract({ address: asset.address, abi: erc20Abi, functionName: 'decimals' }),
      ])
      if (!isCurrent()) return
      if (decimals !== asset.decimals) { setPreparation({ state: 'error', message: '代币精度与登记信息不一致，已阻止预览。' }); return }
      if (tokenBalance < input.amount) { setPreparation({ state: 'error', message: 'USDC 余额不足，请减少转账数量。' }); return }
      if (nativeBalance === BigInt(0)) { setPreparation({ state: 'error', message: 'ETH 余额不足，USDC 转账仍需 ETH 支付网络费。' }); return }

      const parameters = { account, address: asset.address, abi: erc20Abi, functionName: 'transfer', args: [input.recipient, input.amount] } as const
      const simulation = await client.simulateContract(parameters)
      if (!isCurrent()) return
      // ERC-20 可以返回 false 而不 Revert；“没有抛错”不足以生成复核单。
      if (simulation.result !== true) { setPreparation({ state: 'error', message: '代币合约未确认转账可执行，已阻止预览。' }); return }
      const [gas, fees] = await Promise.all([
        client.estimateContractGas(parameters),
        client.estimateFeesPerGas({ type: 'eip1559' }),
      ])
      if (!isCurrent()) return
      // USDC 数量不进入 ETH 预算；本次合约调用的原生币 value 为 0。
      const budget = resolveNativeTransferBudget({ value: BigInt(0), balance: nativeBalance, gas, maxFeePerGas: fees.maxFeePerGas })
      if (budget.state === 'unavailable') throw new Error('Missing fee estimate')
      if (budget.state === 'insufficient') { setPreparation({ state: 'error', message: 'ETH 余额不足，无法覆盖 USDC 转账的网络费预算。' }); return }
      setPreparation({ state: 'ready', review: createTransferReview({
        kind: 'erc20', account, contextKey, chainId: asset.chainId, chainName: WRITE_CHAIN.name,
        assetId: asset.id, tokenAddress: asset.address, symbol: asset.symbol, decimals,
        recipient: input.recipient, amount: input.amount, displayAmount: formatUnits(input.amount, decimals),
        data: encodeFunctionData(parameters), balance: tokenBalance, nativeBalance,
        gas, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas, gasCostLimit: budget.gasCostLimit,
      }) })
      if (process.env.NODE_ENV === 'development') console.info('[USDC 预检]', { 状态: '已生成复核', 链ID: asset.chainId })
    } catch (error) {
      if (!isCurrent()) return
      const reverted = error instanceof BaseError && error.walk(cause => cause instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError
      setPreparation({ state: 'error', message: reverted ? '代币合约拒绝本次转账，请核对账户、收款地址及代币限制。' : '无法完成 USDC 转账预检，请稍后重试；尚未发起钱包交易。' })
    }
  }

  if (preparation.state === 'ready') {
    const review = preparation.review
    return <section aria-labelledby="usdc-review-title" className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <h2 ref={reviewHeading} id="usdc-review-title" tabIndex={-1} className="rounded-md text-lg font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">复核 USDC 转账</h2>
      <p className="mt-4 text-xs text-muted-foreground">发送金额</p>
      <p translate="no" className="mt-1 break-all text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{review.displayAmount} USDC</p>
      <dl className="mt-4 divide-y text-sm">
        <div className="pb-4"><dt className="text-xs text-muted-foreground">收款地址</dt><dd translate="no" className="mt-2 break-all font-mono leading-6">{review.recipient}</dd></div>
        <div className="py-3"><dt className="text-xs text-muted-foreground">代币合约</dt><dd translate="no" className="mt-2 break-all font-mono text-xs leading-5">{review.tokenAddress}</dd></div>
        <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2 py-3"><dt className="text-muted-foreground">付款账户</dt><dd translate="no" className="break-all text-right font-mono text-xs leading-5">{review.account}</dd></div>
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">网络</dt><dd>{review.chainName} · {review.chainId}</dd></div>
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">网络费预算</dt><dd translate="no" className="break-all font-mono text-xs leading-5">{formatEther(review.gasCostLimit)} ETH</dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">下一步将在钱包中请求确认。网络费使用 ETH 支付，实际费用以链上回执为准。</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Button className="h-12 min-w-0 px-3" disabled={submission.restoreState !== 'ready' || submission.busy || !!submission.operation} onClick={async () => {
          const id = requestId.current
          await submission.submit(review)
          if (requestId.current === id) setPreparation({ state: 'idle' })
        }}>{submission.busy ? '正在核对提交条件…' : '前往钱包确认'}</Button>
        <Button className="h-12 px-3" variant="outline" disabled={submission.busy} onClick={() => setPreparation({ state: 'idle' })}>返回修改</Button>
      </div>
    </section>
  }

  return <form onSubmit={prepare} noValidate aria-label="USDC 转账准备" className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4 text-xs">
      <p className="text-muted-foreground">付款账户 <span translate="no" title={account} className="ml-1 font-mono text-foreground">{truncateAddress(account)}</span></p>
      <span className="rounded-full bg-muted px-2.5 py-1 font-medium">Sepolia</span>
    </div>
    <fieldset className="grid min-w-0 gap-6">
      <div className="grid gap-2">
        <label htmlFor="usdc-recipient" className="text-sm font-medium">收款地址</label>
        <Input ref={recipientInput} id="usdc-recipient" name="recipient" className="h-12 font-mono text-sm" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="0x…" value={draft.recipient} onChange={event => changeDraft({ recipient: event.target.value })} aria-invalid={showErrors && !input.ok && !!input.recipientError} aria-describedby={showErrors && !input.ok && input.recipientError ? 'usdc-recipient-error' : undefined} />
        {showErrors && !input.ok && input.recipientError && <p id="usdc-recipient-error" aria-live="polite" className="text-sm text-destructive">{input.recipientError}</p>}
      </div>
      <div className="rounded-xl border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="usdc-amount" className="text-sm font-medium">USDC 数量</label>
          <p aria-live="polite" className="text-xs text-muted-foreground">{balance.isError
            ? <Button type="button" variant="link" className="min-h-11 px-0 text-xs" aria-label="重新读取 USDC 余额" disabled={balance.isFetching} onClick={() => { void balance.refetch() }}>余额读取失败，重试</Button>
            : balance.data === undefined ? '余额读取中…' : `余额：${formatUnits(balance.data, asset.decimals)} USDC`}</p>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border bg-background text-xl">$</span>
          <Input ref={amountInput} id="usdc-amount" name="amount" className="h-12 min-w-0 border-transparent bg-transparent text-right text-2xl font-medium tabular-nums shadow-none md:text-3xl dark:bg-transparent" inputMode="decimal" autoComplete="off" spellCheck={false} placeholder="0.0" value={draft.amount} onChange={event => changeDraft({ amount: event.target.value })} aria-invalid={showErrors && !input.ok && !!input.amountError} aria-describedby={showErrors && !input.ok && input.amountError ? 'usdc-amount-error' : 'usdc-amount-hint'} />
        </div>
        {showErrors && !input.ok && input.amountError && <p id="usdc-amount-error" aria-live="polite" className="mt-2 text-sm text-destructive">{input.amountError}</p>}
        <p id="usdc-amount-hint" className="mt-3 text-xs text-muted-foreground">最多 6 位小数；网络费使用 ETH 支付。</p>
      </div>
      <Button type="submit" className="h-12 w-full" disabled={preparation.state === 'checking'}>{preparation.state === 'checking' ? '正在检查与模拟…' : '预览 USDC 转账'}</Button>
      {preparation.state === 'checking' && <p role="status" className="text-sm text-muted-foreground">正在核对余额、模拟合约并估算网络费。</p>}
      {preparation.state === 'error' && <p role="alert" className="text-sm text-destructive">{preparation.message}</p>}
    </fieldset>
  </form>
}
