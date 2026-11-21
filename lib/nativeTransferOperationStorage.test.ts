import { describe, expect, it } from 'vitest'
import { NATIVE_OPERATION_KEY, readNativeTransferOperation, writeNativeTransferOperation, type NativeTransferOperation } from './nativeTransferOperationStorage'

const base: NativeTransferOperation = { version: 1, id: 'operation-1', account: '0x1111111111111111111111111111111111111111', recipient: '0x2222222222222222222222222222222222222222', chainId: 11155111, value: '100000000000000000', createdAt: 1000, stage: 'awaiting-wallet' }
const hash = `0x${'a'.repeat(64)}` as const
function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

describe('native transfer operation storage', () => {
  it('updates the marker and hash together, and keeps unresolved records beyond a day', () => {
    const storage = memoryStorage()
    writeNativeTransferOperation(storage, base)
    expect(readNativeTransferOperation(storage)).toEqual(base)
    const submitted = { ...base, stage: 'submitted' as const, hash }
    writeNativeTransferOperation(storage, submitted)
    expect(readNativeTransferOperation(storage)).toEqual(submitted)
    writeNativeTransferOperation(storage, null)
    expect(readNativeTransferOperation(storage)).toBeNull()
  })

  it.each([
    { ...base, stage: 'submitted' }, { ...base, chainId: 1 }, { ...base, value: '0.1' },
    { ...base, value: '-1' }, { ...base, account: 'invalid' }, { ...base, recipient: '0x0000000000000000000000000000000000000000' },
    { ...base, stage: 'awaiting-wallet', hash }, { ...base, stage: 'confirmed', hash: '0x123' },
    { ...base, stage: 'cancelled', hash },
    { ...base, stage: 'submitted', hash, replacement: { originalHash: hash, nonce: 0, reason: 'repriced' } },
    { ...base, stage: 'submitted', hash, replacement: { originalHash: `0x${'b'.repeat(64)}`, nonce: -1, reason: 'repriced' } },
    { ...base, stage: 'confirmed', hash, replacement: { originalHash: `0x${'b'.repeat(64)}`, nonce: 0, reason: 'cancelled' } },
  ])('rejects malformed records without silently deleting them %#', value => {
    const storage = memoryStorage()
    storage.setItem(NATIVE_OPERATION_KEY, JSON.stringify(value))
    expect(() => readNativeTransferOperation(storage)).toThrow()
    expect(storage.getItem(NATIVE_OPERATION_KEY)).not.toBeNull()
  })

  it.each(['confirmed', 'cancelled', 'replaced'] as const)('round-trips the latest hash and verified %s replacement identity', stage => {
    const storage = memoryStorage()
    const operation = { ...base, stage, hash, replacement: { originalHash: `0x${'b'.repeat(64)}` as const, nonce: 7, reason: stage === 'confirmed' ? 'repriced' as const : stage } }
    writeNativeTransferOperation(storage, operation)
    expect(readNativeTransferOperation(storage)).toEqual(operation)
  })
})
