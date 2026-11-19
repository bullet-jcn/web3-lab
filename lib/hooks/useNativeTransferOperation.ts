'use client'

import { useEffect, useRef, useState } from 'react'
import { isHash, TransactionReceiptNotFoundError } from 'viem'
import { useConfig, usePublicClient } from 'wagmi'
import { getConnection, sendTransaction } from 'wagmi/actions'
import { WRITE_CHAIN } from '@/lib/chains'
import { isWalletConnectionReady } from '@/lib/walletConnection'
import { resolveNativeTransferBudget } from '@/lib/nativeTransferBudget'
import type { NativeTransferReview } from '@/lib/transferReview'
import { readNativeTransferOperation, writeNativeTransferOperation, type NativeTransferOperation } from '@/lib/nativeTransferOperationStorage'

function isRejected(error: unknown) {
  let cause = error
  for (let depth = 0; depth < 8 && cause && typeof cause === 'object'; depth++) {
    if ('code' in cause && cause.code === 4001) return true
    cause = 'cause' in cause ? cause.cause : null
  }
  return false
}

export function useNativeTransferOperation() {
  const config = useConfig()
  const client = usePublicClient({ chainId: WRITE_CHAIN.id })
  const [operation, setOperation] = useState<NativeTransferOperation | null>(null)
  const current = useRef<NativeTransferOperation | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      try {
        const stored = readNativeTransferOperation(window.localStorage)
        // 本地终态也可能过期或被修改；有 Hash 就恢复查询，不直接信任本地“成功”。
        const restored = stored && stored.stage !== 'awaiting-wallet' ? { ...stored, stage: 'submitted' as const } : stored
        current.current = restored
        setOperation(restored)
        setLoaded(true)
      } catch { setNotice('无法读取交易记录，请先核对钱包活动；本页暂不允许发送。') }
    })
    return () => { active = false }
  }, [])

  function save(next: NativeTransferOperation | null) {
    // Hash 先进入内存，再尝试写入磁盘；存储故障不能吞掉已经获得的 Hash。
    current.current = next
    setOperation(next)
    try { writeNativeTransferOperation(window.localStorage, next); return true }
    catch { setNotice('交易记录保存失败；请记录交易 Hash，刷新后的恢复可能受限。'); return false }
  }

  async function submit(review: NativeTransferReview) {
    if (lock.current || !loaded || !client || current.current) return
    lock.current = true
    setBusy(true)
    setNotice(null)
    const matchingConnection = () => {
      const connection = getConnection(config)
      return isWalletConnectionReady(connection)
        && `${connection.chainId}:${connection.address?.toLowerCase()}:${connection.connector?.uid}` === review.contextKey
        ? connection : null
    }
    try {
      if (!matchingConnection()) { setNotice('账户或网络已变化，请重新预览。'); return }
      const [balance, gas, fees] = await Promise.all([
        client.getBalance({ address: review.account }),
        client.estimateGas({ account: review.account, to: review.recipient, value: review.value }),
        client.estimateFeesPerGas({ type: 'eip1559' }),
      ])
      const connection = matchingConnection()
      const budget = resolveNativeTransferBudget({ value: review.value, balance, gas: review.gas, maxFeePerGas: review.maxFeePerGas })
      if (!connection || gas > review.gas || fees.maxFeePerGas > review.maxFeePerGas
        || fees.maxPriorityFeePerGas > review.maxPriorityFeePerGas || budget.state !== 'sufficient') {
        setNotice('账户、余额或费用条件已变化，请重新预览。'); return
      }
      const pending: NativeTransferOperation = {
        version: 1, id: crypto.randomUUID(), stage: 'awaiting-wallet', account: review.account,
        chainId: WRITE_CHAIN.id, recipient: review.recipient, value: review.value.toString(), createdAt: Date.now(),
      }
      // 钱包请求前必须可靠留下标记；写入失败时，本次不向钱包发送请求。
      if (!save(pending)) {
        current.current = null; setOperation(null)
        setNotice('无法保存提交记录，已阻止本次发送。请检查浏览器存储后重试。'); return
      }
      try {
        const hash = await sendTransaction(config, {
          account: review.account, chainId: WRITE_CHAIN.id, connector: connection.connector,
          to: review.recipient, value: review.value, gas: review.gas,
          maxFeePerGas: review.maxFeePerGas, maxPriorityFeePerGas: review.maxPriorityFeePerGas,
        })
        if (!isHash(hash)) { setNotice('钱包未返回有效交易 Hash，请先核对钱包活动。'); return }
        // 回调属于原请求；用户此时切账户/换页面，也必须保存原账户的 Hash。
        save({ ...pending, stage: 'submitted', hash })
      } catch (error) {
        if (isRejected(error)) { save(null); setNotice('你已取消钱包确认，本次未提交。') }
        else setNotice('未能确认提交结果，请先核对钱包活动。本页不会自动重新发送。')
      }
    } catch { setNotice('无法完成提交前检查，请重新预览后重试。') }
    finally { lock.current = false; setBusy(false) }
  }

  async function checkReceipt(recoveryHash?: string) {
    const item = current.current
    if (lock.current || !client || !item) return
    const hash = item.stage === 'awaiting-wallet' ? recoveryHash?.trim() : item.hash
    if (!hash || !isHash(hash)) { setNotice('请输入钱包活动中本次交易的完整 Hash。'); return }
    lock.current = true; setBusy(true); setNotice(null)
    let persistenceFailed = false
    try {
      const transaction = await client.getTransaction({ hash })
      if (transaction.from.toLowerCase() !== item.account.toLowerCase()
        || transaction.to?.toLowerCase() !== item.recipient.toLowerCase() || transaction.value !== BigInt(item.value)
        || transaction.hash.toLowerCase() !== hash.toLowerCase()) {
        setNotice('链上交易与本地记录不一致，请通过钱包核对。'); return
      }
      // 用户手工指定本次 Hash；先核对原账户/收款人/金额，再保存，未出回执也能继续追踪。
      const tracked = { ...item, stage: 'submitted' as const, hash }
      persistenceFailed = !save(tracked)
      const receipt = await client.getTransactionReceipt({ hash })
      if (receipt.transactionHash.toLowerCase() !== hash.toLowerCase() || !['success', 'reverted'].includes(receipt.status)) {
        setNotice('回执暂时无法核实，交易 Hash 已保留，请重试。'); return
      }
      if (save({ ...tracked, stage: receipt.status === 'success' ? 'confirmed' : 'reverted' })) setNotice(null)
    } catch (error) {
      const message = error instanceof TransactionReceiptNotFoundError ? '尚未取得回执，请稍后重新查询。' : '暂时无法查询链上结果，交易记录已保留，请重试。'
      setNotice((persistenceFailed ? 'Hash 保存失败，请先自行记录。' : '') + message)
    } finally { lock.current = false; setBusy(false) }
  }

  function clearRecord() {
    try { writeNativeTransferOperation(window.localStorage, null); current.current = null; setOperation(null); setNotice(null) }
    catch { setNotice('无法清理本地记录，请检查浏览器存储后重试。') }
  }
  function finish() {
    if (!lock.current && current.current && ['confirmed', 'reverted'].includes(current.current.stage)) clearRecord()
  }
  function discardUnresolved() {
    // 仅供用户核对钱包并显式确认后使用；这是删除本地记录，不是链上取消。
    if (!lock.current && current.current?.stage === 'awaiting-wallet') clearRecord()
  }
  return { operation, loaded, busy, notice, submit, checkReceipt, finish, discardUnresolved }
}
