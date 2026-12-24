import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { PLAN_AUTOSAVE_MS, PLAN_SAVE_WAIT_MS, usePlanLibrarySave } from './usePlanLibrarySave.js'
import { confirmShellNavigation } from '../../../shared/utils/shellNavGuardCore.js'

const planOf = (text) => ({ planJson: { goal: text }, meta: {}, diagrams: [], scope: {} })
const later = () => {
  let resolve, reject
  const promise = new Promise((a, b) => { resolve = a; reject = b })
  return { promise, resolve, reject }
}
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

let createDoc, updateDoc
/** The studio adopts a plan and puts it on screen in one go; so does this. */
function mount(start, autosave = true) {
  const hook = renderHook((props) => usePlanLibrarySave({ createDoc, updateDoc, ...props }), {
    initialProps: { plan: null, autosave },
  })
  act(() => { start(hook.result.current) })
  hook.rerender({ plan: planOf('a'), autosave })
  return hook
}
const opened = (library) => library.adoptSaved('plan-1', planOf('a'))

beforeEach(() => {
  vi.useFakeTimers()
  createDoc = vi.fn(async () => 'new-id')
  updateDoc = vi.fn(async (id) => id)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('usePlanLibrarySave', () => {
  it('saves a change by itself, into the same document', async () => {
    const hook = mount(opened)
    expect(hook.result.current).toMatchObject({ status: 'saved', dirty: false, savedId: 'plan-1' })

    hook.rerender({ plan: planOf('b'), autosave: true })
    hook.rerender({ plan: planOf('bc'), autosave: true })
    expect(hook.result.current.dirty).toBe(true)
    await tick(PLAN_AUTOSAVE_MS)
    expect(updateDoc).toHaveBeenCalledTimes(1)
    expect(updateDoc).toHaveBeenCalledWith('plan-1', planOf('bc'))
    expect(createDoc).not.toHaveBeenCalled()
    expect(hook.result.current).toMatchObject({ status: 'saved', dirty: false })
  })

  it('with autosave off, waits for Save and asks before the website is left', async () => {
    const hook = mount(opened, false)
    hook.rerender({ plan: planOf('b'), autosave: false })
    await tick(PLAN_AUTOSAVE_MS * 3)
    expect(updateDoc).not.toHaveBeenCalled()

    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    expect(confirmShellNavigation()).toBe(false)
    expect(ask).toHaveBeenCalledTimes(1)
    await act(async () => { await hook.result.current.saveNow() })
    expect(updateDoc).toHaveBeenCalledTimes(1)
    expect(confirmShellNavigation()).toBe(true)
  })

  it('an edit made while the first save is on its way updates that document, never a second one', async () => {
    const first = later()
    const hook = mount((library) => library.adoptCreated(planOf('a'), first.promise))
    hook.rerender({ plan: planOf('b'), autosave: true })
    await tick(PLAN_AUTOSAVE_MS)
    expect(createDoc).not.toHaveBeenCalled()
    await act(async () => { first.resolve('plan-9') })
    await tick()
    expect(updateDoc).toHaveBeenCalledWith('plan-9', planOf('b'))
    expect(createDoc).not.toHaveBeenCalled()
    expect(hook.result.current).toMatchObject({ status: 'saved', savedId: 'plan-9', dirty: false })
  })

  it('a failed first save says so in plain words, and Save tries again', async () => {
    const hook = mount((library) => {
      library.adoptCreated(planOf('a'), Promise.reject(new Error('FirebaseError: x'))).catch(() => {})
    })
    await tick()
    expect(hook.result.current.status).toBe('error')
    expect(hook.result.current.error).toBe('Your plan is not saved. Check your internet, then try again.')
    await tick(PLAN_AUTOSAVE_MS * 3)
    expect(createDoc).not.toHaveBeenCalled()
    await act(async () => { await hook.result.current.saveNow() })
    expect(createDoc).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toMatchObject({ status: 'saved', savedId: 'new-id', error: null })
  })

  it('says it is waiting when there is no answer', async () => {
    const slow = later()
    updateDoc = vi.fn(() => slow.promise)
    const hook = mount(opened)
    hook.rerender({ plan: planOf('b'), autosave: true })
    await tick(PLAN_AUTOSAVE_MS)
    expect(hook.result.current.status).toBe('saving')
    await tick(PLAN_SAVE_WAIT_MS)
    expect(hook.result.current.status).toBe('waiting')
    await act(async () => { slow.resolve('plan-1') })
    expect(hook.result.current.status).toBe('saved')
  })

  it('sends the last change when the page is left', () => {
    const hook = mount(opened)
    hook.rerender({ plan: planOf('b'), autosave: true })
    hook.unmount()
    expect(updateDoc).toHaveBeenCalledWith('plan-1', planOf('b'))
  })

  it('a new plan taking the screen sends off the last edits of the old one first', async () => {
    const hook = mount(opened)
    hook.rerender({ plan: planOf('edited'), autosave: true })
    await act(async () => { await hook.result.current.adoptCreated(planOf('new'), Promise.resolve('plan-2')) })
    hook.rerender({ plan: planOf('new'), autosave: true })
    expect(updateDoc).toHaveBeenCalledTimes(1)
    expect(updateDoc).toHaveBeenCalledWith('plan-1', planOf('edited'))
    expect(hook.result.current).toMatchObject({ savedId: 'plan-2', status: 'saved', dirty: false })
  })

  it('"Save a copy" files a second document and carries on with it', async () => {
    const hook = mount(opened)
    await act(async () => { await hook.result.current.saveCopy() })
    expect(createDoc).toHaveBeenCalledWith(planOf('a'), { copy: true })
    expect(hook.result.current.savedId).toBe('new-id')
    hook.rerender({ plan: planOf('b'), autosave: true })
    await tick(PLAN_AUTOSAVE_MS)
    expect(updateDoc).toHaveBeenCalledWith('new-id', planOf('b'))
  })
})
