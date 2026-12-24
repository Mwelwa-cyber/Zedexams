/**
 * The Notes hub follows the server's small list, and the notes themselves
 * whenever that list cannot be used.
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const watch = vi.hoisted(() => ({ list: null, notes: null, stopped: [] }))
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../utils/deleteLessonDoc', () => ({ deleteLessonDoc: vi.fn() }))
vi.mock('firebase/firestore', () => {
  const nothing = () => ({})
  return {
    doc: (_db, ...path) => ({ path: path.join('/') }),
    collection: nothing, query: () => ({ path: 'lessons' }), where: nothing, orderBy: nothing, limit: nothing, serverTimestamp: nothing,
    addDoc: vi.fn(), updateDoc: vi.fn(), deleteDoc: vi.fn(), setDoc: vi.fn(), getDoc: vi.fn(), getDocs: vi.fn(),
    writeBatch: vi.fn(), deleteField: nothing, Timestamp: {}, documentId: nothing, startAfter: nothing, runTransaction: vi.fn(),
    onSnapshot: (target, ...rest) => {
      const fns = rest.filter((a) => typeof a === 'function')
      const kind = target.path.startsWith('notesIndex') ? 'list' : 'notes'
      watch[kind] = { path: target.path, next: fns[0], fail: fns[1] }
      return () => { watch.stopped.push(kind) }
    },
  }
})

import { useLearnerNotes } from './useLearnerNotes'

const entry = (id, over = {}) => ({ id, title: id, noteFormat: 'study', slideCount: 0, reader: true, ...over })
const listSnap = (notes, { fromCache = false, exists = true, updatedAt = Date.now() } = {}) => ({
  exists: () => exists,
  metadata: { fromCache },
  data: () => ({ notes, updatedAt: { toMillis: () => updatedAt } }),
})
const notesSnap = (ids) => {
  const docs = ids.map((id) => ({ id, data: () => ({ title: id, noteFormat: 'study', blocks: [] }) }))
  return { docs, size: docs.length, empty: docs.length === 0, forEach: (fn) => docs.forEach(fn), metadata: { fromCache: false } }
}
const ids = (hook) => hook.result.current.allNotes.map((n) => n.id)
const send = (kind, ...a) => act(async () => { watch[kind].next(...a) })
const open = () => renderHook(() => useLearnerNotes({ grade: 7 }))

beforeEach(() => { Object.assign(watch, { list: null, notes: null, stopped: [] }) })
afterEach(() => vi.useRealTimers())

describe('useLearnerNotes', () => {
  it('works from the list and never reads the notes', async () => {
    const hook = open()
    expect(watch.list.path).toBe('notesIndex/7')
    await send('list', listSnap([entry('a'), entry('b'), entry('slides', { noteFormat: null, slideCount: 4, reader: false })], { fromCache: true }))
    expect(ids(hook)).toEqual(['a', 'b'])
    expect(hook.result.current.loading).toBe(false)
    await send('list', listSnap([entry('a'), entry('c')]))
    expect(ids(hook)).toEqual(['a', 'c'])
    expect(watch.notes).toBeNull()
    hook.unmount()
    expect(watch.stopped).toEqual(['list'])
  })

  it.each([
    ['is not there', () => listSnap([], { exists: false })],
    ['is days old', () => listSnap([entry('a')], { updatedAt: Date.now() - 5 * 86400000 })],
    ['was built before it knew what the hub shows', () => listSnap([{ id: 'a', title: 'a', noteFormat: 'study' }])],
  ])('reads the notes when the list %s', async (_why, snap) => {
    const hook = open()
    await send('list', snap())
    expect(watch.notes).not.toBeNull()
    await send('notes', notesSnap(['full']))
    expect(ids(hook)).toEqual(['full'])
    hook.unmount()
    expect(watch.stopped).toEqual(['list', 'notes'])
  })

  it('reads the notes when the list is refused, and reports an error only if they fail too', async () => {
    const hook = open()
    await act(async () => { watch.list.fail(new Error('denied')) })
    expect(hook.result.current.error).toBeNull()
    await act(async () => { watch.notes.fail(new Error('offline')) })
    expect(hook.result.current.error).toBeTruthy()
    expect(hook.result.current.loading).toBe(false)
  })

  it('gives the server a moment when only this device has an old kind of list', async () => {
    vi.useFakeTimers()
    const old = () => listSnap([{ id: 'a', noteFormat: 'study' }], { fromCache: true })
    const first = open()
    await send('list', old())
    expect(watch.notes).toBeNull()
    await send('list', listSnap([entry('a')]))
    await act(async () => { vi.advanceTimersByTime(10000) })
    expect(watch.notes).toBeNull()
    first.unmount()
    open()
    await send('list', old())
    await act(async () => { vi.advanceTimersByTime(10000) })
    expect(watch.notes).not.toBeNull()
  })
})
