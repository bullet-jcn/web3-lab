import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { PortfolioShell } from '@/components/portfolio/PortfolioShell'

export const metadata: Metadata = {
  title: {
    default: 'Bullet Portfolio',
    template: '%s | Bullet Portfolio',
  },
  description: '使用外部钱包查看 EVM 资产、复核转账并追踪交易结果。',
}

export default function PortfolioLayout({ children }: { children: ReactNode }) {
  return <PortfolioShell>{children}</PortfolioShell>
}
