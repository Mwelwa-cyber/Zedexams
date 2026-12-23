/**
 * contentCache.getOrFetch — the cache-first read behind the learner note
 * reader. Pins the revalidate option: a note has no version marker, and
 * without a re-check a copy cached before the note was rewritten on the
 * server opened forever (the old note's "being rebuilt" screen on a phone
 * that had read it before).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const store = new Map()
vi.mock('./offlineStore.js', () => ({
  getContent: vi.fn(async (type, id) => store.get(`${type}:${id}`) || null),
  putContent: vi.fn(async (entry, payload) => { store.set(`${entry.type}:${entry.id}`, { entry, payload }) }),
  listEntries: vi.fn(async () => []),
  deleteEntries: vi.fn(async () => {}),
}))

const { getOrFetch, downloadForOffline } = await import('./contentCache.js')
const { putContent } = await import('./offlineStore.js')

const OLD = { id: 'n1', title: '2.1 Diseases', blocks: [{ type: 'paragraph', text: 'old' }] }
const NEW = { id: 'n1', title: '2.1 Diseases', noteFormat: 'study', blocks: [{ type: 'keypoints', items: ['new'] }] }

async function seedCache(payload) {
  await getOrFetch({ type: 'note', id: 'n1', fetcher: async () => payload })
}

beforeEach(() => { store.clear() })

describe('getOrFetch', () => {
  it('serves a copy cached with no version marker without re-checking, unless asked to', async () => {
    await seedCache(OLD)
    const fetcher = vi.fn(async () => NEW)
    const onFresh = vi.fn()
    expect(await getOrFetch({ type: 'note', id: 'n1', fetcher, onFresh })).toEqual(OLD)
    await new Promise((r) => setTimeout(r, 0))
    expect(fetcher).not.toHaveBeenCalled()
    expect(onFresh).not.toHaveBeenCalled()
  })

  it('revalidate: returns the cached copy at once, then hands over the changed server copy', async () => {
    await seedCache(OLD)
    const onFresh = vi.fn()
    const first = await getOrFetch({ type: 'note', id: 'n1', fetcher: async () => NEW, onFresh, revalidate: true })
    expect(first).toEqual(OLD)
    await vi.waitFor(() => expect(onFresh).toHaveBeenCalledWith(NEW))
    expect(store.get('note:n1').payload).toEqual(NEW)
  })

  it('revalidate: an unchanged server copy does not re-render the reader', async () => {
    await seedCache(NEW)
    const fetcher = vi.fn(async () => JSON.parse(JSON.stringify(NEW)))
    const onFresh = vi.fn()
    await getOrFetch({ type: 'note', id: 'n1', fetcher, onFresh, revalidate: true })
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(onFresh).not.toHaveBeenCalled()
  })

  it('revalidate: a null answer (offline, no access) keeps the cached copy', async () => {
    await seedCache(OLD)
    const fetcher = vi.fn(async () => null)
    const onFresh = vi.fn()
    await getOrFetch({ type: 'note', id: 'n1', fetcher, onFresh, revalidate: true })
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(onFresh).not.toHaveBeenCalled()
    expect(store.get('note:n1').payload).toEqual(OLD)
  })
})

describe('downloadForOffline', () => {
  const save = (fetcher) => downloadForOffline({ type: 'note', id: 'n1', fetcher })

  it('stores the note pinned', async () => {
    await save(async () => NEW)
    expect(store.get('note:n1').entry.pinned).toBe(true)
  })

  it('throws when the device refuses the write, so nothing says "Saved"', async () => {
    putContent.mockImplementationOnce(async () => ({ ok: false, reason: 'QuotaExceededError' }))
    await expect(save(async () => NEW)).rejects.toThrow('QuotaExceededError')
  })

  it('throws, and stores nothing, when no note came back', async () => {
    await expect(save(async () => null)).rejects.toThrow()
    expect(store.size).toBe(0)
  })
})
