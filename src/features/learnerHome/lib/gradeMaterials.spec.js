/**
 * Which copy of the grade's notes a page works from: the server's small list,
 * or every note in full when the list cannot be relied on.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const store = { list: null, cachedList: null, full: [], fullFromCache: false, listFails: false, fullFails: false }
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => name,
  doc: (_db, name, id) => `${name}/${id}`,
  query: (name) => name,
  where: () => null,
  limit: () => null,
  getDoc: vi.fn(async () => { if (store.listFails) throw new Error('permission-denied'); return store.list }),
  getDocFromCache: vi.fn(async () => { if (!store.cachedList) throw new Error('not cached'); return store.cachedList }),
  getDocs: vi.fn(async () => {
    if (store.fullFails) throw new Error('unavailable')
    return {
      docs: store.full.map((n) => ({ id: n.id, data: () => n })),
      metadata: { fromCache: store.fullFromCache },
    }
  }),
  getDocsFromCache: vi.fn(async () => ({
    docs: store.full.map((n) => ({ id: n.id, data: () => n })),
    metadata: { fromCache: true },
  })),
}))

import { getDoc, getDocs } from 'firebase/firestore'
import { loadGradeMaterials, NOTES_LIST_MAX_AGE_MS } from './gradeMaterials'

const list = (notes, { age = 0, fromCache = false, exists = true } = {}) => ({
  exists: () => exists,
  metadata: { fromCache },
  data: () => ({ notes, updatedAt: { toMillis: () => Date.now() - age } }),
})
const LIGHT = [{ id: 'light' }]

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(store, {
    list: list(LIGHT), cachedList: null, full: [{ id: 'full' }],
    fullFromCache: false, listFails: false, fullFails: false,
  })
})

const ids = (r) => r.materials.map((m) => m.id)

describe('loadGradeMaterials', () => {
  it('takes the list and leaves the notes alone', async () => {
    const r = await loadGradeMaterials('7')
    expect(getDoc).toHaveBeenCalledWith('notesIndex/7')
    expect(ids(r)).toEqual(['light'])
    expect(r.fromServer).toBe(true)
    expect(getDocs).not.toHaveBeenCalled()
  })

  it('believes an empty list: a grade with nothing published', async () => {
    store.list = list([])
    expect(ids(await loadGradeMaterials('7'))).toEqual([])
    expect(getDocs).not.toHaveBeenCalled()
  })

  it.each([
    ['there is no list', () => { store.list = list([], { exists: false }) }],
    ['the read is refused', () => { store.listFails = true }],
    ['the server has stopped refreshing it', () => { store.list = list(LIGHT, { age: NOTES_LIST_MAX_AGE_MS + 1000 }) }],
    ['it is not a list', () => { store.list = list('nonsense') }],
  ])('reads the full notes when %s', async (_why, arrange) => {
    arrange()
    const r = await loadGradeMaterials('7')
    expect(ids(r)).toEqual(['full'])
    expect(r.fromServer).toBe(true)
  })

  it('offline, takes the copy on the phone whatever its age and says it is not live', async () => {
    store.list = list(LIGHT, { age: NOTES_LIST_MAX_AGE_MS * 5, fromCache: true })
    const r = await loadGradeMaterials('7')
    expect(ids(r)).toEqual(['light'])
    expect(r.fromServer).toBe(false)
  })

  it('from the phone only: the list, or else the notes saved before it existed', async () => {
    expect(ids(await loadGradeMaterials('7', { fromCache: true }))).toEqual(['full'])
    store.cachedList = list(LIGHT, { fromCache: true })
    const r = await loadGradeMaterials('7', { fromCache: true })
    expect(ids(r)).toEqual(['light'])
    expect(r.fromServer).toBe(false)
    expect(getDoc).not.toHaveBeenCalled()
    expect(getDocs).not.toHaveBeenCalled()
  })

  it('rejects when nothing could be read, so a page can say so', async () => {
    store.listFails = true
    store.fullFails = true
    await expect(loadGradeMaterials('7')).rejects.toThrow('unavailable')
  })
})
