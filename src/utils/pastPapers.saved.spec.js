/** The past-papers list is kept on the phone, so another day opens at once. */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const server = { index: null, fromCache: false, full: [] }
vi.mock('../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: () => ({}),
  doc: () => ({}),
  query: () => ({}),
  where: () => null,
  orderBy: () => null,
  limit: () => null,
  getDoc: async () => ({
    exists: () => Boolean(server.index),
    data: () => ({ papers: server.index }),
    metadata: { fromCache: server.fromCache },
  }),
  getDocs: async () => ({ docs: server.full.map((p) => ({ id: p.id, data: () => p })) }),
}))

const SAVED = 'zx_published_papers_saved_v1'
const PAPERS = [{ id: 'p1', grade: '7', subject: 'mathematics', year: 2025 }]
// A new day: a fresh module (no memory) and a new tab (no session).
const openApp = async () => {
  vi.resetModules()
  window.sessionStorage.clear()
  return import('./pastPapers')
}

beforeEach(() => {
  window.localStorage.clear()
  Object.assign(server, { index: PAPERS, fromCache: false, full: [] })
})

describe('saved past-papers list', () => {
  it('is there the next time the app opens, before any read', async () => {
    const first = await openApp()
    expect(first.getCachedPublishedPapers()).toBe(null)
    expect(await first.loadPublishedPapersWithSource()).toEqual({ papers: PAPERS, fromCache: false })
    const nextDay = await openApp()
    expect(nextDay.getCachedPublishedPapers()).toEqual(PAPERS)
  })

  it('says when the answer came from this phone and not the server', async () => {
    server.fromCache = true
    const app = await openApp()
    expect((await app.loadPublishedPapersWithSource()).fromCache).toBe(true)
    expect(window.localStorage.getItem(SAVED)).toBe(null)
  })

  it('without internet the list is always the saved one, even where Firestore does not say so', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      expect((await (await openApp()).loadPublishedPapersWithSource()).fromCache).toBe(true)
      window.localStorage.setItem(SAVED, JSON.stringify(PAPERS))
      server.index = null
      const app = await openApp()
      if (app.getCachedPublishedPapers()) {
        expect(await app.loadPublishedPapersWithSource()).toEqual({ papers: PAPERS, fromCache: true })
      }
    } finally { online.mockRestore() }
  })

  it('does not keep the heavy full collection on the phone', async () => {
    server.index = null
    server.full = [{ ...PAPERS[0], assets: [{ url: 'x' }] }]
    const app = await openApp()
    expect(await app.loadPublishedPapers()).toHaveLength(1)
    expect(window.localStorage.getItem(SAVED)).toBe(null)
  })

  it('ignores a broken saved list', async () => {
    window.localStorage.setItem(SAVED, '{not json')
    const app = await openApp()
    expect(app.getCachedPublishedPapers()).toBe(null)
  })
})
