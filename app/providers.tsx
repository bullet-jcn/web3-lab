'use client'

import { useState } from 'react'
import { WagmiProvider } from 'wagmi'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import { config } from '@/lib/wagmiConfig'
import { ThemeProvider } from 'next-themes'
import { NativeTransferOperationProvider } from '@/components/portfolio/NativeTransferOperationProvider'

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {/* 默认 reconnectOnMount=true：浏览器挂载后读取连接记录，向钱包重新确认授权。 */}
      <WagmiProvider config={config}>
        <QueryClientProvider client={queryClient}>
          <NativeTransferOperationProvider>{children}</NativeTransferOperationProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </ThemeProvider>
  )
}
