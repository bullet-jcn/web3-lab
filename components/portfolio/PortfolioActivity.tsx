'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, ChevronDown } from 'lucide-react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useConnection } from 'wagmi'
import type { Address } from 'viem'
import { TransactionExplorerLink } from '@/components/token/TransactionExplorerLink'
import { Button } from '@/components/ui/button'
import { ACTIVE_CHAINS, type PortfolioChain } from '@/lib/chains'
import { truncateAddress } from '@/lib/format'
import { HISTORY_LIMIT, HISTORY_WINDOW, historyEndpoint, loadTransfers, recentTransfers, type TransferEntry } from '@/lib/portfolioActivity'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { useTransferController } from './TransferOperationProvider'

export function PortfolioActivity() {
  const connection = useConnection()
  const [chain, setChain] = useState<PortfolioChain>(ACTIVE_CHAINS[0])
  if (!isWalletConnectionReady(connection) || !connection.address) {
    return <p role="status" className="rounded-2xl border px-5 py-10 text-center text-sm text-muted-foreground">
      {connection.status === 'reconnecting' ? '正在恢复钱包连接…' : '请先连接钱包查看交易记录。'}
    </p>
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="交易网络">
        {ACTIVE_CHAINS.map(network => (
          <Button key={network.id} className="min-h-11" variant={chain.id === network.id ? 'default' : 'outline'}
            aria-pressed={chain.id === network.id} onClick={() => setChain(network)}>{network.name}</Button>
        ))}
      </div>
      <History key={`${chain.id}:${connection.address}`} chain={chain} account={connection.address} />
    </>
  )
}

function History({ chain, account }: { chain: PortfolioChain; account: Address }) {
  const { operation } = useTransferController()
  const enabled = !!historyEndpoint(chain.chainId)
  const results = useQueries({
    queries: (['toAddress', 'fromAddress'] as const).map(side => ({
      queryKey: ['activity', chain.chainId, account.toLowerCase(), side],
      queryFn: ({ signal }: { signal: AbortSignal }) => loadTransfers(chain, account, side, signal),
      enabled, staleTime: 30_000, refetchInterval: 60_000, retry: false,
    })),
  })
  const loading = results.some(item => item.isFetching)
  const failed = results.flatMap((result, index) => result.isError ? [index === 0 ? '转入' : '转出'] : [])
  const entries = recentTransfers(results.flatMap(result => result.isError ? [] : result.data ?? []))
  const pending = operation?.account.toLowerCase() === account.toLowerCase() && operation.chainId === chain.chainId
    && (operation.stage === 'submitted' || operation.stage === 'awaiting-wallet')

  return (
    <div className="space-y-4">
      {pending && <Link href="/portfolio/send" className="block rounded-xl border bg-muted/40 p-4 text-sm underline underline-offset-4">
        {operation.stage === 'submitted' ? '有一笔转账待确认，查看追踪进度' : '有一笔提交结果待核对，返回发送页'}
      </Link>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground sm:text-sm"><span className="font-mono">{truncateAddress(account)}</span> · {chain.writeEnabled ? 'ETH / USDC' : 'ETH'}</p>
        {enabled && <Button variant="outline" disabled={loading} onClick={() => {
          for (const item of results) void item.refetch()
        }}>{loading ? '更新中…' : '刷新记录'}</Button>}
      </div>
      {!enabled && <p role="status">当前环境未配置交易历史服务。</p>}
      {failed.length > 0 && <p role="alert" className="text-sm text-destructive">{failed.join('、')}记录读取失败，请刷新重试。</p>}
      {enabled && !entries.length && !failed.length && (
        <p role="status" className="rounded-2xl border px-5 py-10 text-center text-sm text-muted-foreground">
          {loading ? '正在查询链上记录…' : '在近期查询范围内暂无匹配记录。'}
        </p>
      )}
      {entries.length > 0 && <ul className="divide-y overflow-hidden rounded-2xl border bg-card" aria-label="近期转账">
        {entries.map(entry => <ActivityRow key={entry.id} chain={chain} entry={entry} />)}
      </ul>}
      <div className="space-y-2 text-xs leading-5 text-muted-foreground">
        {enabled && <p>从转入、转出各最近 {HISTORY_WINDOW} 条中筛选，最多展示 {HISTORY_LIMIT} 条。仅含普通 ETH 转账{chain.writeEnabled && '和登记的 USDC 转账'}。索引可能延迟，展开可查询回执。</p>}
        <a className="underline underline-offset-4" href={`${chain.chain.blockExplorers.default.url}/address/${account}`} target="_blank" rel="noopener noreferrer">在区块浏览器查看完整账户记录</a>
      </div>
    </div>
  )
}

function ActivityRow({ chain, entry }: { chain: PortfolioChain; entry: TransferEntry }) {
  const [open, setOpen] = useState(false)
  // 列表来自转账索引，按需独立读取回执，避免用列表命中推断执行成功。
  const receipt = useQuery({
    queryKey: ['activity-receipt', chain.chainId, entry.hash],
    queryFn: async () => {
      const result = await chain.client.getTransactionReceipt({ hash: entry.hash })
      if (result.transactionHash.toLowerCase() !== entry.hash.toLowerCase() || result.blockNumber !== BigInt(entry.block)) throw new Error('Receipt mismatch')
      return result.status
    },
    enabled: open, retry: false, staleTime: 30_000,
  })
  const incoming = entry.direction === '转入'
  const self = entry.direction === '自转'
  const Icon = self ? ArrowLeftRight : incoming ? ArrowDownLeft : ArrowUpRight
  const time = new Date(entry.timestamp)
  return (
    <li className="px-4 sm:px-5">
      <details className="group" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center gap-3 py-5 text-sm [&::-webkit-details-marker]:hidden">
          <span className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-muted sm:flex"><Icon aria-hidden="true" className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="font-medium">{entry.direction}</span>
            <span className="block font-mono text-xs whitespace-nowrap text-muted-foreground sm:ml-2 sm:inline">{truncateAddress(incoming ? entry.from : entry.to)}</span>
            <time dateTime={time.toISOString()} className="mt-1 block text-xs text-muted-foreground">{time.toLocaleString('zh-CN', { hour12: false })}</time>
          </span>
          <span className="max-w-[45%] break-all text-right">
            <span className={incoming ? 'font-mono text-emerald-700 dark:text-emerald-400' : 'font-mono'}>{self ? '' : incoming ? '+' : '−'}{entry.amount} {entry.symbol}</span>
            <span className="mt-1 block text-xs text-muted-foreground"><span className="hidden sm:inline">{chain.name} · </span>已收录</span>
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t py-4 text-sm">
          <dl className="grid gap-1 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-4 sm:gap-y-2 sm:text-sm [&_dt]:text-muted-foreground [&_dd]:mb-2 [&_dd]:break-all sm:[&_dd]:mb-0 sm:[&_dd]:text-right">
            <dt>网络</dt><dd>{chain.name} · {chain.chainId}</dd>
            <dt>付款地址</dt><dd className="font-mono">{entry.from}</dd>
            <dt>收款地址</dt><dd className="font-mono">{entry.to}</dd>
            {entry.token && <><dt>代币合约</dt><dd className="font-mono">{entry.token}</dd></>}
            <dt>区块</dt><dd>{entry.block}</dd>
            <dt>交易回执</dt><dd>{receipt.isError ? '暂时无法核对' : receipt.data === 'success' ? '执行成功' : receipt.data === 'reverted' ? '执行失败' : '查询中…'}</dd>
          </dl>
          <TransactionExplorerLink chainId={chain.chainId} hash={entry.hash} label="查看交易" />
        </div>
      </details>
    </li>
  )
}
