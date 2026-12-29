import { beforeEach, describe, expect, it } from 'vitest'
import {
  getPaperFile,
  isPaperSavedOffline,
  putPaperFile,
  listSavedPapers,
  removePaperOffline,
  replacePaperFile,
  sourcePaths,
} from './paperOfflineStore'

// jsdom has no Cache Storage; a minimal in-memory one is enough to prove the
// save → read → remove contract and that papers do not see each other's files.
function installFakeCaches() {
  const stores = new Map()
  globalThis.caches = {
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map())
      const m = stores.get(name)
      const abs = (k) => new URL(typeof k === 'string' ? k : k.url, 'https://app.test').href
      return {
        put: async (k, res) => { m.set(abs(k), res) },
        match: async (k) => m.get(abs(k)),
        keys: async () => [...m.keys()].map((url) => ({ url })),
        delete: async (req) => m.delete(abs(req)),
      }
    },
  }
  // jsdom's Blob is not a stream node's Response accepts; the store only needs
  // a Response it can hand back and call .blob() on.
  globalThis.Response = class { constructor(b, { headers } = {}) { this.b = b; this.headers = new Headers(headers) } blob() { return Promise.resolve(this.b) } }
}

beforeEach(installFakeCaches)

describe('paperOfflineStore', () => {
  it('saves, reads back and removes a paper without touching another', async () => {
    const file = new Blob(['x'], { type: 'application/pdf' })
    await putPaperFile('p1', 'papers/a/p1/paper.pdf', file)
    await putPaperFile('p2', 'papers/a/p2/paper.pdf', new Blob(['y']))
    expect(await isPaperSavedOffline('p1')).toBe(true)
    expect(await getPaperFile('p1', 'papers/a/p1/paper.pdf')).toBe(file)
    expect(await getPaperFile('p1', 'papers/a/p1/other.pdf')).toBeNull()
    await removePaperOffline('p1')
    expect(await isPaperSavedOffline('p1')).toBe(false)
    expect(await isPaperSavedOffline('p2')).toBe(true)
  })

  it('mends a saved file and keeps its name, and never saves one the learner did not', async () => {
    const good = new Blob(['good'])
    await putPaperFile('p1', 'a.pdf', new Blob(['']), { title: 'Maths 2026' })
    await replacePaperFile('p1', 'a.pdf', good)
    expect(await getPaperFile('p1', 'a.pdf')).toBe(good)
    expect(await listSavedPapers()).toEqual([{ id: 'p1', title: 'Maths 2026', size: 4 }])
    await replacePaperFile('p2', 'a.pdf', good)
    expect(await isPaperSavedOffline('p2')).toBe(false)
  })

  it('degrades to "not saved" when Cache Storage is missing', async () => {
    delete globalThis.caches
    expect(await isPaperSavedOffline('p1')).toBe(false)
    expect(await getPaperFile('p1', 'x')).toBeNull()
    expect(await putPaperFile('p1', 'x', new Blob(['z']))).toBe(false)
  })

  it('lists the files a source is made of', () => {
    expect(sourcePaths({ kind: 'pdf', path: 'a.pdf' })).toEqual(['a.pdf'])
    expect(sourcePaths({ kind: 'images', assets: [{ path: '1.jpg' }, { path: '2.jpg' }] })).toEqual(['1.jpg', '2.jpg'])
    expect(sourcePaths(null)).toEqual([])
  })
})
