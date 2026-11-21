'use client'

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'

export type TransferDraft = { recipient: string; amount: string }
export type TransferAsset = 'eth' | 'usdc'
const TransferDraftContext = createContext<{
  asset: TransferAsset
  setAsset: Dispatch<SetStateAction<TransferAsset>>
  draft: TransferDraft
  setDraft: Dispatch<SetStateAction<TransferDraft>>
} | null>(null)

export function TransferDraftProvider({ children }: { children: ReactNode }) {
  // 共享布局跨页面导航保留；只保存输入，Review 与发送权限不能放进这份草稿。
  const [asset, setAsset] = useState<TransferAsset>('eth')
  // 每种资产独立保留输入，不能把上一种币的金额直接解释成另一种币。
  const [drafts, setDrafts] = useState<Record<TransferAsset, TransferDraft>>({ eth: { recipient: '', amount: '' }, usdc: { recipient: '', amount: '' } })
  const setDraft: Dispatch<SetStateAction<TransferDraft>> = update => setDrafts(current => ({
    ...current, [asset]: typeof update === 'function' ? update(current[asset]) : update,
  }))
  return <TransferDraftContext.Provider value={{ asset, setAsset, draft: drafts[asset], setDraft }}>{children}</TransferDraftContext.Provider>
}

export function useTransferDraft() {
  const context = useContext(TransferDraftContext)
  if (!context) throw new Error('TransferDraftProvider is required')
  return context
}
