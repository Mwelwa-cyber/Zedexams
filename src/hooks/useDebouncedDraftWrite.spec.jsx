import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useDebouncedDraftWrite } from './useDebouncedDraftWrite'

const setup = (props) => {
  const write = vi.fn()
  const view = renderHook((p) => useDebouncedDraftWrite({ write, delay: 60_000, ...p }), { initialProps: props })
  return { write, ...view }
}

describe('useDebouncedDraftWrite', () => {
  it('writes after the delay, once', async () => {
    const write = vi.fn()
    renderHook(() => useDebouncedDraftWrite({ write, delay: 20, payload: { a: 1 } }))
    await new Promise((r) => setTimeout(r, 50))
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith({ a: 1 })
  })

  it('writes the pending edit synchronously on pagehide, before the debounce fires', () => {
    const { write } = setup({ payload: { a: 1 } })
    expect(write).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pagehide'))
    expect(write).toHaveBeenCalledWith({ a: 1 })
  })

  it('writes the LATEST payload, not a superseded one', () => {
    const { write, rerender } = setup({ payload: { v: 1 } })
    rerender({ payload: { v: 2 } })
    window.dispatchEvent(new Event('pagehide'))
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith({ v: 2 })
  })

  it('writes when the tab is hidden (mobile app switch)', () => {
    const { write } = setup({ payload: { a: 1 } })
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(write).toHaveBeenCalledWith({ a: 1 })
  })

  it('writes on unmount', () => {
    const { write, unmount } = setup({ payload: { a: 1 } })
    unmount()
    expect(write).toHaveBeenCalledWith({ a: 1 })
  })

  it('writes nothing for a null payload (an untouched editor), and drops what was pending', () => {
    const { write, rerender, unmount } = setup({ payload: { a: 1 } })
    rerender({ payload: null })
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    expect(write).not.toHaveBeenCalled()
  })

  it('writes nothing when disabled (autosave switched off)', () => {
    const { write, unmount } = setup({ enabled: false, payload: { a: 1 } })
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    expect(write).not.toHaveBeenCalled()
  })

  it('cancel() stops the unmount flush resurrecting a draft that was just cleared', () => {
    const { write, result, unmount } = setup({ payload: { a: 1 } })
    result.current.cancel()
    unmount()
    expect(write).not.toHaveBeenCalled()
  })

  it('does not rewrite after the debounce has already written', async () => {
    const write = vi.fn()
    const { unmount } = renderHook(() => useDebouncedDraftWrite({ write, delay: 10, payload: { a: 1 } }))
    await new Promise((r) => setTimeout(r, 40))
    write.mockClear()
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    expect(write).not.toHaveBeenCalled()
  })

  it('a throwing write never breaks the editor', () => {
    const write = vi.fn(() => { throw new Error('quota') })
    renderHook(() => useDebouncedDraftWrite({ write, payload: { a: 1 }, delay: 60_000 }))
    expect(() => window.dispatchEvent(new Event('pagehide'))).not.toThrow()
  })
})
