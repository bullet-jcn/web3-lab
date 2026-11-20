'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useNativeTransferOperation, type NativeTransferController } from '@/lib/hooks/useNativeTransferOperation'

const OperationContext = createContext<NativeTransferController | null>(null)

export function NativeTransferOperationProvider({ children }: { children: ReactNode }) {
  // 已发起的请求属于整个应用，离开 Portfolio 页面也要继续接收钱包结果。
  const controller = useNativeTransferOperation()
  return <OperationContext.Provider value={controller}>{children}</OperationContext.Provider>
}

export function useNativeTransferController() {
  const controller = useContext(OperationContext)
  if (!controller) throw new Error('NativeTransferOperationProvider is required')
  return controller
}
