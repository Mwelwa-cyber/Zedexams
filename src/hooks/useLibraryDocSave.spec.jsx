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

  const slowFirst = () => {
    let finish, fail
    const write = vi.fn(async (id) => id)
      .mockImplementationOnce(() => new Promise((a, b) => { finish = a; fail = b }))
    return { write, finish: (v) => finish(v), fail: (e) => fail(e) }
  }

  it('leaving during the first save sends the later words to the same document', async () => {
    const { write, finish } = slowFirst()
    const onSaved = vi.fn(); const onSettled = vi.fn()
    const props = { docId: null, newDocId: 'n1', write, onSaved, onSettled }
    const hook = setup(props)
    await tick(2600)
    expect(write).toHaveBeenLastCalledWith(null, { t: 1 }, 'n1')
    hook.rerender({ ...props, doc: { t: 2 } })
    hook.unmount()
    expect(write).toHaveBeenLastCalledWith('n1', { t: 2 })
    await act(async () => { finish('n1') })
    // The page has gone: its address must not be put back.
    expect(onSaved).not.toHaveBeenCalled()
    expect(onSettled).toHaveBeenCalledWith('n1', { created: false, onScreen: false })
  })

  it('another document opened during the first save does not stop the later words', async () => {
    const { write, finish } = slowFirst()
    const onSaved = vi.fn()
    const props = { docId: null, newDocId: 'n1', write, onSaved }
    const hook = setup(props)
    await tick(2600)
    hook.rerender({ ...props, doc: { t: 2 } })
    expect(hook.result.current.hasCopy).toBe(true)
    act(() => { hook.result.current.flush(); hook.result.current.adopt({ saved: false }) })
    hook.rerender({ ...props, newDocId: 'n2', doc: { t: 9 } })
    expect(hook.result.current.hasCopy).toBe(false)
    await act(async () => { finish('n1') })
    await tick(2600)
    expect(write.mock.calls.slice(1)).toEqual([['n1', { t: 2 }], [null, { t: 9 }, 'n2']])
  })

  it('says it is settled only when nothing typed is left out', async () => {
    const { write, finish } = slowFirst()
    const onSettled = vi.fn()
    const props = { docId: null, newDocId: 'n1', write, onSettled }
    const hook = setup(props)
    await tick(2600)
    hook.rerender({ ...props, doc: { t: 2 } })
    await act(async () => { finish('n1') })
    expect(onSettled).not.toHaveBeenCalled()
    hook.rerender({ ...props, docId: 'n1', doc: { t: 2 } })
    await tick(2600)
    expect(onSettled).toHaveBeenCalledWith('n1', { created: false, onScreen: true })
  })

  it('a first save refused because the document is there updates it with the newest words', async () => {
    const { write, fail } = slowFirst()
    const props = { docId: null, newDocId: 'n1', write }
    const hook = setup(props)
    await tick(2600)
    hook.rerender({ ...props, doc: { t: 2 } })
    act(() => hook.result.current.flush())
    await act(async () => { fail(Object.assign(new Error('no'), { code: 'permission-denied' })) })
    expect(write.mock.calls.slice(1)).toEqual([['n1', { t: 2 }], ['n1', { t: 2 }]])
    expect(hook.result.current.state).toBe('clean')
  })

  it('a first save that failed is tried again as a first save, under the same id', async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue('n1')
    setup({ docId: null, newDocId: 'n1', write })
    await tick(2600)
    await tick(31000)
    expect(write.mock.calls).toEqual([[null, { t: 1 }, 'n1'], [null, { t: 1 }, 'n1']])
  })
})
