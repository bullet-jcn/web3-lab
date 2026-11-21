'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useTransferOperation, type TransferController } from '@/lib/hooks/useTransferOperation'

const OperationContext = createContext<TransferController | null>(null)

export function TransferOperationProvider({ children }: { children: ReactNode }) {
  // 已发起的请求属于整个应用，离开 Portfolio 页面也要继续接收钱包结果。
  const controller = useTransferOperation()
  return <OperationContext.Provider value={controller}>{children}</OperationContext.Provider>
}

export function useTransferController() {
  const controller = useContext(OperationContext)
  if (!controller) throw new Error('TransferOperationProvider is required')
  return controller
}
