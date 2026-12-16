'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { encodeFunctionData, erc20Abi, isHash, TransactionReceiptNotFoundError, WaitForTransactionReceiptTimeoutError } from 'viem'
import { useConfig, usePublicClient } from 'wagmi'
import { getConnection, sendTransaction } from 'wagmi/actions'
import { getBalanceQueryKey, readContractQueryKey } from 'wagmi/query'
import { WRITE_CHAIN } from '@/lib/chains'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { resolveNativeTransferBudget } from '@/lib/nativeTransferBudget'
import type { TransferReview } from '@/lib/transferReview'
import { getSupportedErc20Asset } from '@/lib/assetRegistry'
import { TRANSFER_OPERATION_KEY, readTransferOperation, writeTransferOperation, type TransferOperation } from '@/lib/transferOperationStorage'
import { matchesTransfer, transferPayload, verifyTransferReceipt, TransferReceiptMismatchError, waitForTransferReceipt, type TransferReceiptResult } from '@/lib/transferReceipt'

type RestoreState = 'loading' | 'ready' | 'error'
type TransferTask = 'idle' | 'validating' | 'wallet' | 'receipt' | 'clearing'

export interface TransferController {
  operation: TransferOperation | null
  restoreState: RestoreState
  task: TransferTask
  busy: boolean
  notice: string | null
  trackingState: 'idle' | 'waiting' | 'paused'
  trackingIssue: 'identity' | 'transfer-log' | null
  retryTracking(): void
  restore(): void
  clearUnreadableRecord(): Promise<void>
  submit(review: TransferReview): Promise<void>
  checkReceipt(recoveryHash?: string): Promise<void>
  finish(): Promise<void>
  discardUnresolved(): Promise<void>
}

function isRejected(error: unknown) {
  let cause = error
  for (let depth = 0; depth < 8 && cause && typeof cause === 'object'; depth++) {
    if ('code' in cause && cause.code === 4001) return true
    cause = 'cause' in cause ? cause.cause : null
  }
  return false
}

function sameIntent(candidate: TransferOperation | null, item: TransferOperation) {
  return !!candidate && candidate.id === item.id && candidate.chainId === item.chainId
    && candidate.account.toLowerCase() === item.account.toLowerCase()
    && candidate.recipient.toLowerCase() === item.recipient.toLowerCase() && candidate.amount === item.amount
    && (candidate.kind === 'native' ? item.kind === 'native' : item.kind === 'erc20'
      && candidate.assetId === item.assetId && candidate.tokenAddress.toLowerCase() === item.tokenAddress.toLowerCase() && candidate.decimals === item.decimals)
}

export function useTransferOperation(): TransferController {
  const config = useConfig()
  const client = usePublicClient({ chainId: WRITE_CHAIN.id })
  const queryClient = useQueryClient()
  const [operation, setOperation] = useState<TransferOperation | null>(null)
  const current = useRef<TransferOperation | null>(null)
  const [restoreState, setRestoreState] = useState<RestoreState>('loading')
  const [task, setTask] = useState<TransferTask>('idle')
  const activeTask = useRef(false)
  const unsaved = useRef(false)
  const [notice, setNotice] = useState<string | null>(null)

  const restore = useCallback(() => {
    try {
      const stored = readTransferOperation(window.localStorage)
      // 可以重试读取，但不能用旧标记覆盖尚未可靠写盘的内存 Hash。
      const keepHash = unsaved.current && current.current && 'hash' in current.current
      const restored = keepHash ? current.current : stored && stored.stage !== 'awaiting-wallet' ? { ...stored, stage: 'submitted' as const } : stored
      current.current = restored
      setOperation(restored)
      setRestoreState('ready')
      if (!keepHash) unsaved.current = false
      setNotice(keepHash ? '交易记录尚未可靠保存，请先记录交易 Hash。' : null)
    } catch {
      setRestoreState('error')
      setNotice('无法读取交易记录，请先核对钱包活动；本页暂不允许发送。')
    }
  }, [])

  useEffect(() => {
    let mounted = true
    queueMicrotask(() => { if (mounted) restore() })
    const sync = (event: StorageEvent) => {
      if (!activeTask.current && event.storageArea === window.localStorage
        && (event.key === TRANSFER_OPERATION_KEY || event.key === null)) restore()
    }
    window.addEventListener('storage', sync)
    return () => { mounted = false; window.removeEventListener('storage', sync) }
  }, [restore])

  const save = useCallback((next: TransferOperation | null) => {
    current.current = next
    setOperation(next)
    try {
      writeTransferOperation(window.localStorage, next)
      unsaved.current = false
      return true
    } catch {
      unsaved.current = true
      setNotice('交易记录保存失败；请记录交易 Hash，刷新后的恢复可能受限。')
      return false
    }
  }, [])

  const invalidatePortfolio = useCallback((item: TransferOperation) => {
    for (const address of new Set([item.account, item.recipient])) {
      void queryClient.invalidateQueries({ queryKey: ['activity', item.chainId, address.toLowerCase()] })
      void queryClient.invalidateQueries({ queryKey: getBalanceQueryKey({ address, chainId: item.chainId }) })
      if (item.kind === 'erc20') void queryClient.invalidateQueries({ queryKey: readContractQueryKey({ address: item.tokenAddress, chainId: item.chainId, functionName: 'balanceOf', args: [address] }) })
    }
  }, [queryClient])

  const acceptReceipt = useCallback(async (result: TransferReceiptResult, isActive: () => boolean) => {
    try {
      // 等待在锁外执行，只有落盘时短暂排队；锁内重读，防止迟到结果覆盖新操作。
      await navigator.locks.request(TRANSFER_OPERATION_KEY, { mode: 'exclusive' }, () => {
        const item = current.current
        const matches = (candidate: TransferOperation | null) => sameIntent(candidate, result.watched) && !!candidate
          && ('hash' in candidate ? candidate.hash === result.watched.hash : unsaved.current)
        if (!isActive() || activeTask.current || item?.stage !== 'submitted' || !matches(item)) return
        if (!matches(readTransferOperation(window.localStorage))) { restore(); return }
        if (save(result.completed)) setNotice(null)
        invalidatePortfolio(item)
      })
    } catch {
      if (isActive()) {
        setRestoreState('error')
        setNotice('无法安全保存链上结果，交易记录已保留，请重新读取。')
      }
    }
  }, [invalidatePortfolio, restore, save])

  const tracked = operation && 'hash' in operation ? operation : null
  const trackingEnabled = restoreState === 'ready' && tracked?.stage === 'submitted' && task === 'idle' && !!client
  const receiptQuery = useQuery({
    queryKey: ['transfer-receipt', tracked?.chainId, tracked?.id, tracked?.hash],
    enabled: trackingEnabled,
    queryFn: ({ signal }) => waitForTransferReceipt(client!, tracked!, signal),
    retry: (count, error) => count < 1 && !(error instanceof TransferReceiptMismatchError) && !(error instanceof WaitForTransactionReceiptTimeoutError),
    retryDelay: 2_000, staleTime: Infinity, gcTime: 0,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  useEffect(() => {
    if (!trackingEnabled || !receiptQuery.data) return
    let active = true
    void acceptReceipt(receiptQuery.data, () => active)
    return () => { active = false }
  }, [trackingEnabled, receiptQuery.data, receiptQuery.dataUpdatedAt, acceptReceipt])

  async function runTask(nextTask: TransferTask, action: () => void | Promise<void>) {
    // Ref 防止同一渲染中的连点；Web Lock 负责不同页面，二者保护范围不同。
    if (activeTask.current) return
    activeTask.current = true
    setTask(nextTask)
    setNotice(null)
    try {
      if (!navigator.locks?.request) {
        setNotice('当前浏览器无法提供安全的多页面交易锁，请使用支持 Web Locks 的浏览器和 HTTPS。')
        return
      }
      await navigator.locks.request(TRANSFER_OPERATION_KEY, { ifAvailable: true }, async lock => {
        if (!lock) {
          restore()
          setNotice('另一个页面正在处理交易，请先在原页面完成或取消钱包请求。')
          return
        }
        await action()
      })
    } catch {
      setRestoreState('error')
      setNotice('无法安全访问交易记录，请核对钱包活动后重新读取。')
    } finally {
      activeTask.current = false
      setTask('idle')
    }
  }

  async function submit(review: TransferReview) {
    if (restoreState !== 'ready' || !client || current.current) return
    await runTask('validating', async () => {
      // 必须在跨页面锁内重读，不能依赖页面初次挂载时的“没有交易”。
      if (readTransferOperation(window.localStorage)) {
        restore()
        setNotice('已有交易记录，请先核对并完成原交易。')
        return
      }
      const matchingConnection = () => {
        const connection = getConnection(config)
        return isWalletConnectionReady(connection)
          && review.chainId === WRITE_CHAIN.id && connection.address?.toLowerCase() === review.account.toLowerCase()
          && `${connection.chainId}:${connection.address?.toLowerCase()}:${connection.connector?.uid}` === review.contextKey
          ? connection : null
      }
      try {
        if (!matchingConnection()) { setNotice('账户或网络已变化，请重新预览。'); return }
        let balance: bigint
        let gas: bigint
        let fees: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }
        if (review.kind === 'native') {
          [balance, gas, fees] = await Promise.all([
            client.getBalance({ address: review.account }),
            client.estimateGas({ account: review.account, to: review.recipient, value: review.value }),
            client.estimateFeesPerGas({ type: 'eip1559' }),
          ])
        } else {
          const asset = getSupportedErc20Asset(review.chainId, review.assetId)
          const parameters = { account: review.account, address: review.tokenAddress, abi: erc20Abi, functionName: 'transfer', args: [review.recipient, review.amount] } as const
          if (!asset || asset.address.toLowerCase() !== review.tokenAddress.toLowerCase() || asset.decimals !== review.decimals
            || encodeFunctionData(parameters).toLowerCase() !== review.data.toLowerCase()) {
            setNotice('代币或交易内容与登记信息不一致，请重新预览。'); return
          }
          // Review 不授权稍后任意发送；临近钱包请求仍须用同一账户重读并模拟。
          const [tokenBalance, decimals, nativeBalance] = await Promise.all([
            client.readContract({ address: asset.address, abi: erc20Abi, functionName: 'balanceOf', args: [review.account] }),
            client.readContract({ address: asset.address, abi: erc20Abi, functionName: 'decimals' }),
            client.getBalance({ address: review.account }),
          ])
          if (!matchingConnection() || decimals !== asset.decimals || tokenBalance < review.amount) {
            setNotice('账户、代币余额或精度已变化，请重新预览。'); return
          }
          const simulation = await client.simulateContract(parameters)
          if (!matchingConnection() || simulation.result !== true) {
            setNotice('代币合约未确认转账可执行，请重新预览。'); return
          }
          const [estimatedGas, estimatedFees] = await Promise.all([client.estimateContractGas(parameters), client.estimateFeesPerGas({ type: 'eip1559' })])
          balance = nativeBalance
          gas = estimatedGas
          fees = estimatedFees
        }
        const connection = matchingConnection()
        const budget = resolveNativeTransferBudget({ value: review.kind === 'native' ? review.value : BigInt(0), balance, gas: review.gas, maxFeePerGas: review.maxFeePerGas })
        if (!connection || gas > review.gas || fees.maxFeePerGas > review.maxFeePerGas
          || fees.maxPriorityFeePerGas > review.maxPriorityFeePerGas || budget.state !== 'sufficient') {
          setNotice('账户、余额或费用条件已变化，请重新预览。'); return
        }
        const base = { version: 2, id: crypto.randomUUID(), stage: 'awaiting-wallet', account: review.account,
          chainId: WRITE_CHAIN.id, recipient: review.recipient, createdAt: Date.now() } as const
        const pending: TransferOperation = review.kind === 'native'
          ? { ...base, kind: 'native', amount: review.value.toString() }
          : { ...base, kind: 'erc20', amount: review.amount.toString(), assetId: review.assetId, tokenAddress: review.tokenAddress, decimals: review.decimals }
        if (!save(pending)) {
          current.current = null; setOperation(null); setRestoreState('error')
          setNotice('无法保存提交记录，已阻止本次发送。请检查浏览器存储后重新读取。'); return
        }
        setTask('wallet')
        try {
          const hash = await sendTransaction(config, {
            account: review.account, chainId: WRITE_CHAIN.id, connector: connection.connector,
            ...transferPayload(pending), gas: review.gas,
            maxFeePerGas: review.maxFeePerGas, maxPriorityFeePerGas: review.maxPriorityFeePerGas,
          })
          if (!isHash(hash)) { setNotice('钱包未返回有效交易 Hash，请先核对钱包活动。'); return }
          save({ ...pending, stage: 'submitted', hash })
        } catch (error) {
          if (isRejected(error)) {
            if (save(null)) setNotice('你已取消钱包确认，本次未提交。')
          } else setNotice('未能确认提交结果，请先核对钱包活动。本页不会自动重新发送。')
        }
      } catch { setNotice('无法完成提交前检查，请重新预览后重试。') }
    })
  }

  async function checkReceipt(recoveryHash?: string) {
    const item = current.current
    if (!client || !item) return
    const hash = item.stage === 'awaiting-wallet' ? recoveryHash?.trim() : item.hash
    if (!hash || !isHash(hash)) { setNotice('请输入钱包活动中本次交易的完整 Hash。'); return }
    await runTask('receipt', async () => {
      const stored = readTransferOperation(window.localStorage)
      if (!sameIntent(stored, item) || (stored && 'hash' in stored
        && (item.stage === 'awaiting-wallet' || stored.hash.toLowerCase() !== hash.toLowerCase()))) {
        restore(); setNotice('交易记录已变化，请先核对当前记录。'); return
      }
      let persistenceFailed = false
      try {
        const transaction = await client.getTransaction({ hash })
        if (!matchesTransfer(transaction, item) || transaction.hash.toLowerCase() !== hash.toLowerCase()) {
          setNotice('链上交易与本地记录不一致，请通过钱包核对。'); return
        }
        const tracked = { ...item, stage: 'submitted' as const, hash }
        persistenceFailed = !save(tracked)
        const receipt = await client.getTransactionReceipt({ hash })
        const result = verifyTransferReceipt(tracked, transaction, receipt)
        if (save(result.completed)) setNotice(null)
        // 成功和 Revert 都可能改变 ETH 余额；只刷新原链相关账户的资产和历史。
        invalidatePortfolio(item)
      } catch (error) {
        const message = error instanceof TransactionReceiptNotFoundError ? '尚未取得回执，将继续自动查询。' : '暂时无法查询链上结果，交易记录已保留，请重试。'
        setNotice((persistenceFailed ? 'Hash 保存失败，请先自行记录。' : '') + message)
      }
    })
  }

  async function clearRecord(unresolved: boolean) {
    const item = current.current
    if (!item || (unresolved ? item.stage !== 'awaiting-wallet' : !['confirmed', 'reverted', 'cancelled', 'replaced'].includes(item.stage))) return
    await runTask('clearing', () => {
      const stored = readTransferOperation(window.localStorage)
      if (stored?.id !== item.id || (unresolved && stored.stage !== 'awaiting-wallet')) {
        restore(); setNotice('交易记录已变化，请重新核对，未清除记录。'); return
      }
      writeTransferOperation(window.localStorage, null)
      current.current = null
      setOperation(null)
      unsaved.current = false
    })
  }

  async function clearUnreadableRecord() {
    if (restoreState !== 'error') return
    await runTask('clearing', () => {
      try {
        readTransferOperation(window.localStorage)
        restore() // 已出现有效记录时直接恢复，不能删除其他页面刚保存的交易。
      } catch {
        writeTransferOperation(window.localStorage, null)
        unsaved.current = false
        restore()
      }
    })
  }

  return {
    operation, restoreState, task, busy: task !== 'idle', notice, restore, clearUnreadableRecord,
    trackingState: tracked?.stage !== 'submitted' ? 'idle' : receiptQuery.isError ? 'paused' : 'waiting',
    trackingIssue: receiptQuery.error instanceof TransferReceiptMismatchError ? receiptQuery.error.issue : null,
    retryTracking: () => { if (trackingEnabled) void receiptQuery.refetch() },
    submit, checkReceipt, finish: () => clearRecord(false), discardUnresolved: () => clearRecord(true),
  }
}
