'use client'

import { erc20Abi, formatUnits } from 'viem'
import { useBalance, useConnection, useReadContract, useSwitchChain } from 'wagmi'
import { Button } from '@/components/ui/button'
import { SEPOLIA_USDC_ASSET } from '@/lib/assetRegistry'
import { WRITE_CHAIN } from '@/lib/chains'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { ReceiveDialog } from './ReceiveDialog'

export function PortfolioBalances() {
  const connection = useConnection()
  const ready = isWalletConnectionReady(connection)
  // 恢复完成且钱包处于目标链才启用查询；下方展示也遵守这道门禁，不能只看缓存里有没有值。
  const enabled = ready && connection.chainId === WRITE_CHAIN.id
  const { mutate: switchChain, isPending: switching, error: switchError } = useSwitchChain()
  // 地址、链及合约参数参与查询身份；切换账户后读取新查询，不把上一账户的余额挪过来。
  const native = useBalance({
    address: connection.address,
    chainId: WRITE_CHAIN.id,
    query: { enabled, staleTime: 10_000, retry: 1 },
  })
  const usdc = useReadContract({
    address: SEPOLIA_USDC_ASSET.address,
    chainId: WRITE_CHAIN.id,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: connection.address ? [connection.address] : undefined,
    query: { enabled, staleTime: 10_000, retry: 1 },
  })

  if (!ready) {
    return <p role="status" className="rounded-2xl border px-5 py-10 text-center text-sm text-muted-foreground">{connection.status === 'reconnecting' ? '正在恢复钱包连接，完成后读取余额。' : connection.status === 'connecting' ? '请在钱包中完成连接。' : '使用右上角连接钱包，查看 Sepolia 资产余额。'}</p>
  }

  if (!enabled) {
    return (
      <div className="space-y-3 rounded-2xl border p-5">
        <p role="status" className="text-sm">当前钱包网络：{connection.chain?.name ?? `Chain ${connection.chainId}`}。此处仅展示 Sepolia 资产。</p>
        <Button onClick={() => switchChain({ chainId: WRITE_CHAIN.id })} disabled={switching}>{switching ? '等待钱包切换…' : '切换到 Sepolia'}</Button>
        {switchError && <p role="alert" className="text-sm text-destructive">网络切换未完成，请在钱包确认后重试。</p>}
      </div>
    )
  }

  const assets = [
    { symbol: 'ETH', name: 'Ethereum', mark: 'Ξ', decimals: 18, value: native.data?.value, query: native },
    { symbol: SEPOLIA_USDC_ASSET.symbol, name: SEPOLIA_USDC_ASSET.name, mark: '$', decimals: SEPOLIA_USDC_ASSET.decimals, value: usdc.data, query: usdc },
  ]
  const empty = !native.isError && !usdc.isError && native.data?.value === BigInt(0) && usdc.data === BigInt(0)
  const refreshing = native.isFetching || usdc.isFetching

  return (
    <div>
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" className="min-h-11 px-4" aria-label="刷新资产余额" disabled={refreshing} onClick={() => {
          void native.refetch()
          void usdc.refetch()
        }}>{refreshing ? '更新中…' : '刷新余额'}</Button>
        {connection.address && <ReceiveDialog address={connection.address} />}
      </div>
      <ul aria-label="Sepolia 资产余额" className="divide-y overflow-hidden rounded-2xl border bg-card">
        {assets.map(({ symbol, name, mark, decimals, value, query }) => (
          <li key={symbol} className="flex items-center gap-3 px-5 py-5 sm:gap-4" aria-label={`${symbol} 余额`}>
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xl">{mark}</span>
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{symbol}</p><p className="mt-1 truncate text-xs text-muted-foreground">{name} · Sepolia</p></div>
            <div className="min-w-0 max-w-[55%] text-right" aria-live="polite">
              <p className="break-all font-mono text-sm" data-testid={`${symbol.toLowerCase()}-balance`}>{query.isError ? '—' : value === undefined ? '读取中…' : formatUnits(value, decimals)}</p>
              {query.isError ? <Button variant="link" size="xs" aria-label={`重新读取 ${symbol} 余额`} onClick={() => { void query.refetch() }} disabled={query.isFetching}>读取失败，重试</Button> : query.isFetching && value !== undefined ? <p className="mt-1 text-xs text-muted-foreground">更新中…</p> : null}
            </div>
          </li>
        ))}
      </ul>
      {empty && <p className="mt-4 text-xs leading-6 text-muted-foreground">当前账户的支持资产余额为 0。接收测试资产前，请核对钱包地址和 Sepolia 网络。</p>}
    </div>
  )
}
