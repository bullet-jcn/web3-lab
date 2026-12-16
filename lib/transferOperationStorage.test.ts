import { describe, expect, it } from 'vitest'
import { TRANSFER_OPERATION_KEY, readTransferOperation, writeTransferOperation, type TransferOperation } from './transferOperationStorage'
import { SEPOLIA_USDC_ASSET } from './assetRegistry'

const base: TransferOperation = { version: 2, kind: 'native', id: 'operation-1', account: '0x1111111111111111111111111111111111111111', recipient: '0x2222222222222222222222222222222222222222', chainId: 11155111, amount: '100000000000000000', createdAt: 1000, stage: 'awaiting-wallet' }
const hash = `0x${'a'.repeat(64)}` as const
function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

describe('native transfer operation storage', () => {
  it('updates the marker and hash together, and keeps unresolved records beyond a day', () => {
    const storage = memoryStorage()
    writeTransferOperation(storage, base)
    expect(readTransferOperation(storage)).toEqual(base)
    const submitted = { ...base, stage: 'submitted' as const, hash }
    writeTransferOperation(storage, submitted)
    expect(readTransferOperation(storage)).toEqual(submitted)
    writeTransferOperation(storage, null)
    expect(readTransferOperation(storage)).toBeNull()
  })

  it.each([
    { ...base, stage: 'submitted' }, { ...base, chainId: 1 }, { ...base, amount: '0.1' },
    { ...base, amount: '-1' }, { ...base, account: 'invalid' }, { ...base, recipient: '0x0000000000000000000000000000000000000000' },
    { ...base, stage: 'awaiting-wallet', hash }, { ...base, stage: 'confirmed', hash: '0x123' },
    { ...base, stage: 'cancelled', hash },
    { ...base, stage: 'submitted', hash, replacement: { originalHash: hash, nonce: 0, reason: 'repriced' } },
    { ...base, stage: 'submitted', hash, replacement: { originalHash: `0x${'b'.repeat(64)}`, nonce: -1, reason: 'repriced' } },
    { ...base, stage: 'confirmed', hash, replacement: { originalHash: `0x${'b'.repeat(64)}`, nonce: 0, reason: 'cancelled' } },
  ])('rejects malformed records without silently deleting them %#', value => {
    const storage = memoryStorage()
    storage.setItem(TRANSFER_OPERATION_KEY, JSON.stringify(value))
    expect(() => readTransferOperation(storage)).toThrow()
    expect(storage.getItem(TRANSFER_OPERATION_KEY)).not.toBeNull()
  })

  it.each(['awaiting-wallet', 'submitted', 'confirmed'] as const)('reads legacy ETH %s records without deleting or rewriting them', stage => {
    const storage = memoryStorage()
    const { kind, amount, ...old } = base
    expect(kind).toBe('native')
    const legacy = { ...old, version: 1, value: amount, stage, ...(stage !== 'awaiting-wallet' ? { hash } : {}) }
    const raw = JSON.stringify(legacy)
    storage.setItem(TRANSFER_OPERATION_KEY, raw)
    expect(readTransferOperation(storage)).toEqual({ ...base, stage, ...(stage !== 'awaiting-wallet' ? { hash } : {}) })
    expect(storage.getItem(TRANSFER_OPERATION_KEY)).toBe(raw)
  })

  it('round-trips the token identity and rejects tampered contract, precision and asset metadata', () => {
    const storage = memoryStorage()
    const token = { ...base, kind: 'erc20' as const, assetId: 'usdc', tokenAddress: SEPOLIA_USDC_ASSET.address, decimals: 6, amount: '1250000', stage: 'submitted' as const, hash }
    writeTransferOperation(storage, token)
    expect(readTransferOperation(storage)).toEqual(token)
    for (const patch of [{ tokenAddress: base.account }, { decimals: 18 }, { assetId: 'unknown' }, { version: 3 }, { kind: 'unknown' }]) {
      storage.setItem(TRANSFER_OPERATION_KEY, JSON.stringify({ ...token, ...patch }))
      expect(() => readTransferOperation(storage)).toThrow()
    }
  })

  it.each(['confirmed', 'cancelled', 'replaced'] as const)('round-trips the latest hash and verified %s replacement identity', stage => {
    const storage = memoryStorage()
    const operation = { ...base, stage, hash, replacement: { originalHash: `0x${'b'.repeat(64)}` as const, nonce: 7, reason: stage === 'confirmed' ? 'repriced' as const : stage } }
    writeTransferOperation(storage, operation)
    expect(readTransferOperation(storage)).toEqual(operation)
  })
})
