import { describe, expect, it } from 'vitest'
import {
  getWalletConnectionErrorMessage,
  isWalletConnectionReady,
} from './walletConnection'

describe('isWalletConnectionReady', () => {
  const restored = { status: 'connected', address: '0x1111111111111111111111111111111111111111', chainId: 11155111, connector: {} }

  it('requires a completed connection with an account, chain, and connector', () => {
    expect(isWalletConnectionReady(restored)).toBe(true)
    expect(isWalletConnectionReady({ ...restored, address: undefined })).toBe(false)
    expect(isWalletConnectionReady({ ...restored, chainId: undefined })).toBe(false)
    expect(isWalletConnectionReady({ ...restored, connector: undefined })).toBe(false)
  })

  it.each(['reconnecting', 'connecting', 'disconnected'])('rejects %s even with cached identity', (status) => {
    expect(isWalletConnectionReady({ ...restored, status })).toBe(false)
  })
})

describe('getWalletConnectionErrorMessage', () => {
  it('distinguishes user rejection from a generic failure', () => {
    expect(getWalletConnectionErrorMessage(new Error('User rejected the request'))).toBe('你取消了钱包连接')
  })

  it('finds a rejection in a nested cause', () => {
    expect(getWalletConnectionErrorMessage(new Error('wrapper', {
      cause: new Error('User denied request signature'),
    }))).toBe('你取消了钱包连接')
  })

  it('identifies a missing injected provider', () => {
    expect(getWalletConnectionErrorMessage(new Error('provider not found'))).toBe(
      '未检测到所选钱包，请先安装或打开钱包后重试',
    )
  })

  it('does not expose unknown upstream details', () => {
    expect(getWalletConnectionErrorMessage(new Error('private relay endpoint leaked'))).toBe('连接钱包失败，请重试')
  })
})
