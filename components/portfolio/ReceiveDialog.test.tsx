import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReceiveDialog } from './ReceiveDialog'

const ALICE = '0x1111111111111111111111111111111111111111'
const BOB = '0x2222222222222222222222222222222222222222'
const writeText = vi.fn()
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

function openReceive() {
  fireEvent.click(screen.getByRole('button', { name: '收款' }))
}

describe('ReceiveDialog', () => {
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  })

  afterEach(() => {
    if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
    else Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('shows the full account, network and locally rendered QR only when opened', () => {
    render(<ReceiveDialog address={ALICE} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    openReceive()
    expect(screen.getByRole('dialog', { name: '接收资产' })).toBeInTheDocument()
    expect(screen.getByText(ALICE, { exact: true })).toBeInTheDocument()
    expect(screen.getByText('Sepolia · Chain ID 11155111')).toBeInTheDocument()
    const qr = screen.getByRole('img', { name: '收款地址二维码' })
    expect(qr.tagName.toLowerCase()).toBe('svg')
    expect(qr.querySelector('path')).not.toBeNull()
    expect(screen.getByText(/二维码仅包含地址/)).toBeInTheDocument()
    expect(writeText).not.toHaveBeenCalled()
  })

  it('reports success only after the clipboard accepts the exact address', async () => {
    let finish!: () => void
    writeText.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    render(<ReceiveDialog address={ALICE} />)
    openReceive()
    fireEvent.click(screen.getByRole('button', { name: '复制地址' }))
    expect(writeText).toHaveBeenCalledWith(ALICE)
    expect(screen.getByRole('button', { name: '复制中…' })).toBeDisabled()
    expect(screen.queryByText('已复制，请在付款钱包核对地址和网络。')).not.toBeInTheDocument()
    await act(async () => { finish() })
    expect(screen.getByRole('status')).toHaveTextContent('已复制，请在付款钱包核对地址和网络。')
  })

  it.each(['denied', 'unavailable'])('keeps the address selectable when clipboard access is %s', async (mode) => {
    if (mode === 'denied') writeText.mockRejectedValueOnce(new Error('Permission denied'))
    else Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    render(<ReceiveDialog address={ALICE} />)
    openReceive()
    fireEvent.click(screen.getByRole('button', { name: '复制地址' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('复制失败'))
    expect(screen.getByText(ALICE, { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '复制地址' })).toBeEnabled()
  })

  it('updates the QR and copy target without accepting an old account clipboard result', async () => {
    let finish!: () => void
    writeText.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    const { rerender } = render(<ReceiveDialog address={ALICE} />)
    openReceive()
    const originalQr = screen.getByRole('img', { name: '收款地址二维码' }).innerHTML
    fireEvent.click(screen.getByRole('button', { name: '复制地址' }))
    rerender(<ReceiveDialog address={BOB} />)
    expect(screen.queryByText(ALICE, { exact: true })).not.toBeInTheDocument()
    expect(screen.getByText(BOB, { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '收款地址二维码' }).innerHTML).not.toBe(originalQr)
    await act(async () => { finish() })
    expect(screen.getByRole('status')).not.toHaveTextContent('已复制')
    fireEvent.click(screen.getByRole('button', { name: '复制地址' }))
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(BOB))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('已复制'))
  })
})
