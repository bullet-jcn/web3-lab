import { useQueries } from '@tanstack/react-query'
import { formatEther, type Address } from 'viem'
import { ACTIVE_CHAINS, type ChainBalanceConfig } from '@/lib/chains'

export function useMultiChainBalance(
  address: Address | undefined,
  chains: readonly ChainBalanceConfig[] = ACTIVE_CHAINS,
) {
  const results = useQueries({
    queries: chains.map((chain) => ({
      queryKey: ['portfolio-native', chain.chainId, address?.toLowerCase()] as const,
      queryFn: () => {
        if (!address) throw new Error('账户未连接')
        return chain.client.getBalance({ address })
      },
      enabled: !!address,
      staleTime: 10_000,
      retry: 1,
      select: formatEther,
    })),
  })

  return chains.map((chain, index) => {
    const result = results[index]
    return {
      id: chain.id,
      name: chain.name,
      chainId: chain.chainId,
      balance: result.isError ? null : result.data ?? null,
      isFetching: result.isFetching,
      isError: result.isError,
      refetch: result.refetch,
      isLoading: result.isLoading,
      error: result.error ? '读取余额失败，请稍后重试' : null,
    }
  })
}
