/**
 * Units saved on this phone to read without data (owner, 2027-01-01): what is
 * saved can be read back, goes when the plan ends, when the server says the
 * reader no longer has the whole book, when another account opens its books
 * here, and when anyone signs out. Cache Storage is faked; the rules are
 * lib/savedUnitsCore.js (test:teacher-books-saved). The book is made up.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ fetchPage: vi.fn() }))
vi.mock('./bookApi', () => api)

import {
  confirmBook, dropOtherReaders, removeUnit, savedBooks, savedContents, savedPage, savedUnitsOf, saveUnit,
} from './savedUnits'
import { dropTeacherBookCopies, TEACHER_BOOKS_CACHE } from '../../../utils/teacherBookCopies'

function fakeCaches() {
  const stores = new Map()
  const norm = (k) => new URL(typeof k === 'string' ? k : k.url, 'https://localhost').href
  const makeCache = () => {
    const m = new Map()
    return {
      put: async (k, res) => { m.set(norm(k), { url: norm(k), body: await res.arrayBuffer(), type: res.headers.get('Content-Type') }) },
      match: async (k) => { const e = m.get(norm(k)); return e ? new Response(e.body, { headers: { 'Content-Type': e.type } }) : undefined },
      delete: async (k) => m.delete(norm(k)),
      keys: async () => [...m.values()].map((e) => ({ url: e.url })),
    }
  }
  return {
    open: async (name) => { if (!stores.has(name)) stores.set(name, makeCache()); return stores.get(name) },
    delete: async (name) => stores.delete(name),
    count: async (name) => (stores.has(name) ? (await stores.get(name).keys()).length : 0),
  }
}

const unit = (n, from, to) => ({ n, title: `Example ${n}`, topic: 1, from, to })
const book = { id: 'made-up', title: 'An example book', pages: 40, whole: true, units: [unit(1, 3, 14), unit(2, 15, 25), unit(3, 26, 39)] }
const later = () => Date.now() + 30 * 24 * 60 * 60 * 1000
// A page as the real fetch gives it. jsdom's own Blob cannot go into Node's Response
// (it has no stream()), so the test makes its pages through Response, as a browser does.
const pageBlob = (page) => new Response(`page ${page}`, { headers: { 'Content-Type': 'image/webp' } }).blob()

beforeEach(() => {
  globalThis.caches = fakeCaches()
  localStorage.clear()
  api.fetchPage.mockReset()
  api.fetchPage.mockImplementation(async (_id, page) => pageBlob(page))
})

describe('units saved on this phone', () => {
  it('keep their pages and the front pages, and open the book with no connection', async () => {
    const progress = []
    await saveUnit({ uid: 'u1', book, unit: book.units[1], planEndsAt: later(), onProgress: (d, t) => progress.push([d, t]) })
    expect(progress.at(-1)).toEqual([13, 13]) // pages 1-2 and 15-25
    expect(await (await savedPage('u1', 'made-up', 20)).text()).toBe('page 20')
    expect(await (await savedPage('u1', 'made-up', 1)).text()).toBe('page 1')
    expect(await savedPage('u1', 'made-up', 30)).toBeNull()
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([2])
    expect((await savedContents('u1', 'made-up')).offline).toBe(true)
    expect(await savedBooks('u1')).toEqual([{ id: 'made-up', title: 'An example book', units: [2] }])
    // Saving the same pages again does not download them again.
    api.fetchPage.mockClear()
    await saveUnit({ uid: 'u1', book, unit: book.units[1], planEndsAt: later() })
    expect(api.fetchPage).not.toHaveBeenCalled()
  })

  it('are deleted once the plan has ended', async () => {
    await saveUnit({ uid: 'u1', book, unit: book.units[0], planEndsAt: Date.now() - 1 })
    expect(await savedPage('u1', 'made-up', 5)).toBeNull()
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([])
    expect(await caches.count(TEACHER_BOOKS_CACHE)).toBe(0)
  })

  it('are deleted when the server says this reader no longer has the whole book', async () => {
    await saveUnit({ uid: 'u1', book, unit: book.units[0], planEndsAt: later() })
    await confirmBook('u1', { ...book, whole: false }, later())
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([])
    expect(await caches.count(TEACHER_BOOKS_CACHE)).toBe(0)
  })

  it('stay while the server still says the whole book', async () => {
    await saveUnit({ uid: 'u1', book, unit: book.units[0], planEndsAt: later() })
    await confirmBook('u1', book, later())
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([1])
  })

  it('of another account on the phone are deleted, and never read by this one', async () => {
    await saveUnit({ uid: 'u1', book, unit: book.units[0], planEndsAt: later() })
    expect(await savedPage('u2', 'made-up', 5)).toBeNull()
    await saveUnit({ uid: 'u2', book, unit: book.units[1], planEndsAt: later() })
    await dropOtherReaders('u2')
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([])
    expect(await savedUnitsOf('u2', 'made-up')).toEqual([2])
    expect(await savedPage('u2', 'made-up', 20)).not.toBeNull()
  })

  it('all go when someone signs out', async () => {
    await saveUnit({ uid: 'u1', book, unit: book.units[0], planEndsAt: later() })
    await dropTeacherBookCopies()
    expect(localStorage.getItem('zx:tbk-saved:u1')).toBeNull()
    expect(await caches.count(TEACHER_BOOKS_CACHE)).toBe(0)
  })

  it('are saved whole or not at all', async () => {
    api.fetchPage.mockImplementation(async (_id, page) => {
      if (page === 20) throw Object.assign(new Error('offline'), { name: 'TypeError' })
      return pageBlob(page)
    })
    await expect(saveUnit({ uid: 'u1', book, unit: book.units[1], planEndsAt: later() })).rejects.toThrow('offline')
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([])
    expect(await savedPage('u1', 'made-up', 15)).toBeNull()
  })

  it('leave one at a time, the front pages with the last', async () => {
    await saveUnit({ uid: 'u1', book, unit: book.units[0], planEndsAt: later() })
    await saveUnit({ uid: 'u1', book, unit: book.units[1], planEndsAt: later() })
    await removeUnit('u1', book, book.units[0])
    expect(await savedUnitsOf('u1', 'made-up')).toEqual([2])
    expect(await savedPage('u1', 'made-up', 5)).toBeNull()
    expect(await savedPage('u1', 'made-up', 1)).not.toBeNull()
    await removeUnit('u1', book, book.units[1])
    expect(await caches.count(TEACHER_BOOKS_CACHE)).toBe(0)
  })
})
