'use client'

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { useNativeTransferOperation } from '@/lib/hooks/useNativeTransferOperation'

export type TransferDraft = { recipient: string; amount: string }
const TransferDraftContext = createContext<{
  draft: TransferDraft
  setDraft: Dispatch<SetStateAction<TransferDraft>>
  submission: ReturnType<typeof useNativeTransferOperation>
} | null>(null)

export function TransferDraftProvider({ children }: { children: ReactNode }) {
  // 共享布局跨页面导航保留；只保存输入，Review 与发送权限不能放进这份草稿。
  const [draft, setDraft] = useState<TransferDraft>({ recipient: '', amount: '' })
  const submission = useNativeTransferOperation()
  return <TransferDraftContext.Provider value={{ draft, setDraft, submission }}>{children}</TransferDraftContext.Provider>
}

export function useTransferDraft() {
  const context = useContext(TransferDraftContext)
  if (!context) throw new Error('TransferDraftProvider is required')
  return context
}
