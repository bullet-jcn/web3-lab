'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { erc20Abi, formatEther, formatUnits } from 'viem'
import { useBalance, useConnection, useReadContract, useSwitchChain } from 'wagmi'
import { Button } from '@/components/ui/button'
import { SEPOLIA_USDC_ASSET as usdc } from '@/lib/assetRegistry'
import { ACTIVE_CHAINS, WRITE_CHAIN } from '@/lib/chains'
import { useMultiChainBalance } from '@/lib/hooks/useMultiChainBalance'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { ReceiveDialog } from './ReceiveDialog'

const readOnlyChains = ACTIVE_CHAINS.filter(chain => !chain.writeEnabled)

export function PortfolioBalances() {
  const connection = useConnection()
  const address = isWalletConnectionReady(connection) ? connection.address : undefined
  const [network, setNetwork] = useState('all')
  const { mutate: switchChain, isPending: switching, error: switchError } = useSwitchChain()

  // 写入链沿用 Send 的 wagmi 缓存，回执到达后两处同时失效。其他网络只读，不切换钱包。
  const query = { enabled: !!address, staleTime: 10_000, retry: 1 }
  const native = useBalance({ address, chainId: WRITE_CHAIN.id, query })
  const token = useReadContract({
    address: usdc.address, chainId: usdc.chainId, abi: erc20Abi, functionName: 'balanceOf',
    args: address ? [address] : undefined, query,
  })
  const readOnly = useMultiChainBalance(address, readOnlyChains)

  if (!address) {
    return <p role="status" className="rounded-2xl border px-5 py-10 text-center text-sm text-muted-foreground">{connection.status === 'reconnecting' ? '正在恢复钱包连接，完成后读取余额。' : connection.status === 'connecting' ? '请在钱包中完成连接。' : '使用右上角连接钱包，查看测试网资产余额。'}</p>
  }

  const balances = [
    { chainId: WRITE_CHAIN.id, symbol: 'ETH', value: native.data && formatEther(native.data.value), query: native },
    { chainId: usdc.chainId, symbol: usdc.symbol, value: token.data !== undefined ? formatUnits(token.data, usdc.decimals) : undefined, query: token },
    ...readOnly.map(item => ({ chainId: item.chainId, symbol: 'ETH', value: item.balance, query: item })),
  ].filter(item => network === 'all' || String(item.chainId) === network)
  const refreshing = balances.some(item => item.query.isFetching)
  const empty = balances.every(item => !item.query.isError && item.value === '0')
  const canReceive = connection.chainId === WRITE_CHAIN.id && (network === 'all' || network === String(WRITE_CHAIN.id))

  return (
    <div>
      {connection.chainId !== WRITE_CHAIN.id && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm">
          <p role="status">当前钱包网络：{connection.chain?.name ?? `Chain ${connection.chainId}`}。可只读查看，收发前请切换网络。</p>
          <Button onClick={() => switchChain({ chainId: WRITE_CHAIN.id })} disabled={switching}>{switching ? '等待钱包切换…' : '切换到 Sepolia'}</Button>
          {switchError && <p role="alert" className="text-destructive">网络切换未完成，请在钱包确认后重试。</p>}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select aria-label="筛选资产网络" className="mr-auto h-11 rounded-lg border bg-background px-3 text-sm" value={network} onChange={event => setNetwork(event.target.value)}>
          <option value="all">全部网络</option>
          {ACTIVE_CHAINS.map(chain => <option key={chain.id} value={chain.chainId}>{chain.name}</option>)}
        </select>
        <Button variant="outline" className="min-h-11 px-4" aria-label="刷新资产余额" disabled={refreshing} onClick={() => {
          for (const item of balances) void item.query.refetch()
        }}>{refreshing ? '更新中…' : '刷新余额'}</Button>
        {canReceive && <ReceiveDialog address={address} />}
      </div>
      <ul aria-label="资产余额" className="divide-y overflow-hidden rounded-2xl border bg-card">
        {balances.map(({ symbol, chainId, value, query }) => {
          const network = ACTIVE_CHAINS.find(chain => chain.chainId === chainId)!
          const isToken = symbol === usdc.symbol
          const balance = query.isError ? '—' : value ?? '读取中…'
          const testId = `${network.writeEnabled ? '' : 'base-'}${symbol.toLowerCase()}-balance`
          return (
            <li key={`${address}:${chainId}:${symbol}`} className="px-4 sm:px-5">
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 py-5 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-lg">{isToken ? '$' : 'Ξ'}</span>
                  <span className="min-w-0 flex-1 text-sm font-medium">{symbol}
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">{network.name}{!network.writeEnabled && ' · 只读'}</span>
                  </span>
                  <span data-testid={testId} className="max-w-[45%] break-all text-right font-mono text-sm" aria-live="polite">{balance}</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
                </summary>
                <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 border-t py-4 text-sm [&_dt]:text-muted-foreground [&_dd]:break-all [&_dd]:text-right">
                  <dt>网络</dt><dd>{network.name} · {chainId}</dd>
                  <dt>账户</dt><dd className="font-mono">{address}</dd>
                  <dt>资产</dt><dd>{isToken ? `${usdc.name} · ERC-20` : 'Ether · 原生币'}</dd>
                  {isToken && <><dt>代币合约</dt><dd className="font-mono">{usdc.address}</dd></>}
                  <dt>区块浏览器</dt><dd><a className="underline underline-offset-4" href={`${network.chain.blockExplorers.default.url}/address/${address}`} target="_blank" rel="noopener noreferrer">查看账户</a></dd>
                </dl>
              </details>
              {query.isError && <Button variant="link" size="xs" className="mb-3" aria-label={`重新读取 ${network.writeEnabled ? '' : network.name + ' '}${symbol} 余额`} onClick={() => { void query.refetch() }} disabled={query.isFetching}>读取失败，重试</Button>}
            </li>
          )
        })}
      </ul>
      {empty && <p className="mt-4 text-xs leading-6 text-muted-foreground">所选范围内的支持资产余额为 0。收款请使用 Ethereum Sepolia。</p>}
    </div>
  )
}
