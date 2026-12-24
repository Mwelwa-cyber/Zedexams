import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useLibraryDocSave } from './useLibraryDocSave'

const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const setup = (props) => renderHook((p) => useLibraryDocSave(p), { initialProps: { docId: 'a', doc: { t: 1 }, ...props } })

describe('useLibraryDocSave', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  async function opened(write, extra = {}) {
    const hook = setup({ write, ...extra })
    act(() => hook.result.current.adopt())
    const show = (doc, more = {}) => hook.rerender({ docId: 'a', doc, write, ...extra, ...more })
    return { ...hook, show }
  }

  it('saves once typing stops, over the same document', async () => {
    const write = vi.fn(async (id) => id)
    const { result, show } = await opened(write)
    await tick(5000)
    expect(write).not.toHaveBeenCalled()
    show({ t: 2 }); await tick(1000)
    show({ t: 3 }); await tick(2600)
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('a', { t: 3 })
    expect(result.current.state).toBe('clean')
  })

  it('sends the last words when the teacher leaves the page', async () => {
    const write = vi.fn(async (id) => id)
    const { show, unmount } = await opened(write)
    show({ t: 2 })
    unmount()
    expect(write).toHaveBeenCalledWith('a', { t: 2 })
  })

  it('keeps sending later changes while a save waits for a connection', async () => {
    const write = vi.fn(() => new Promise(() => {}))
    const { result, show } = await opened(write)
    show({ t: 2 }); await tick(9000)
    expect(result.current.state).toBe('waiting')
    show({ t: 3 }); await tick(2600)
    expect(write.mock.calls.map((c) => c[1].t)).toEqual([2, 3])
    await tick(20000)
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('makes one document only: a second change waits for the first save', async () => {
    let finish
    const write = vi.fn(() => new Promise((r) => { finish = r }))
    const onSaved = vi.fn()
    const hook = setup({ docId: null, write, onSaved })
    await tick(2600)
    hook.rerender({ docId: null, doc: { t: 2 }, write, onSaved })
    await tick(10000)
    expect(write).toHaveBeenCalledTimes(1)
    await act(async () => { finish('new') })
    expect(onSaved).toHaveBeenCalledWith('new', { created: true })
    hook.rerender({ docId: 'new', doc: { t: 2 }, write, onSaved })
    await tick(2600)
    expect(write).toHaveBeenLastCalledWith('new', { t: 2 })
  })

  it('does not make a document until it may', async () => {
    const write = vi.fn(async () => 'x')
    const { rerender } = setup({ docId: null, write, canCreate: false })
    await tick(9000)
    expect(write).not.toHaveBeenCalled()
    rerender({ docId: null, doc: { t: 1 }, write, canCreate: true })
    await tick(2600)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('files a document put on screen that has no saved copy', async () => {
    const write = vi.fn(async () => 'x')
    const { result } = setup({ docId: null, write })
    act(() => result.current.adopt({ saved: false }))
    await tick(2600)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('says when a save failed and tries again later, not at once', async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue('a')
    const { result, show } = await opened(write)
    show({ t: 2 }); await tick(2600)
    expect(result.current.state).toBe('failed')
    await tick(10000)
    expect(write).toHaveBeenCalledTimes(1)
    await tick(25000)
    expect(write).toHaveBeenCalledTimes(2)
    expect(result.current.state).toBe('clean')
  })

  it('never gives a running save\'s id to the document opened next', async () => {
    let finish
    const write = vi.fn(() => new Promise((r) => { finish = r }))
    const onSaved = vi.fn()
    const hook = setup({ docId: null, write, onSaved })
    await tick(2600)
    act(() => hook.result.current.adopt())
    await act(async () => { finish('old') })
    expect(onSaved).not.toHaveBeenCalled()
  })
})
