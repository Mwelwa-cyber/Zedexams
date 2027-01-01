/**
 * Units of a book saved on this device, to read without data. The rules are in
 * lib/savedUnitsCore.js; this file only moves the bytes.
 *
 * Pages are kept in Cache Storage under made-up same-site names
 * (`/__teacher-books/{uid}/{bookId}/page/{n}`), which nothing ever fetches: they
 * are read with `cache.match` alone. The list of what is saved is in
 * localStorage, one per reader. Signing out deletes both
 * (utils/teacherBookCopies.js), and so does a plan that has ended.
 *
 * Every function here degrades to "nothing saved" rather than throwing, except
 * saveUnit, which says when the phone is full or the internet dropped.
 */
import {
  contentsKey, frontPages, listKey, okBookId, pageKey, parseList, pagesToDrop, savedStillGood, uidOfKey, unitPages, withUnit, withoutUnit,
} from '../lib/savedUnitsCore'
import { fetchPage } from './bookApi'

// Must match TEACHER_BOOKS_CACHE in utils/teacherBookCopies.js (and SAVED_CONTENT_CACHES).
const CACHE_NAME = 'zx-teacher-books-saved-v1'

export function savingSupported() {
  return typeof caches !== 'undefined' && typeof caches.open === 'function' && typeof localStorage !== 'undefined'
}

function readList(uid) {
  try { return parseList(localStorage.getItem(listKey(uid))) } catch { return {} }
}
function writeList(uid, list) {
  try {
    if (Object.keys(list).length) localStorage.setItem(listKey(uid), JSON.stringify(list))
    else localStorage.removeItem(listKey(uid))
  } catch { /* the pages stay until the next look tidies them */ }
}

const open = () => caches.open(CACHE_NAME)

async function deletePages(cache, uid, bookId, pages) {
  await Promise.all(pages.map((p) => cache.delete(pageKey(uid, bookId, p)).catch(() => false)))
}

/** Delete everything saved for one book. */
async function dropBook(uid, bookId) {
  if (!okBookId(bookId)) return
  const list = readList(uid)
  writeList(uid, Object.fromEntries(Object.entries(list).filter(([id]) => id !== bookId)))
  try {
    const cache = await open()
    const mine = `/__teacher-books/${encodeURIComponent(uid)}/${encodeURIComponent(bookId)}/`
    const keys = await cache.keys()
    await Promise.all(keys.filter((r) => new URL(r.url).pathname.startsWith(mine)).map((r) => cache.delete(r)))
  } catch { /* nothing to delete */ }
}

/** Everything saved for this reader and book, if it may still be read; else it is deleted and null comes back. */
export async function savedEntry(uid, bookId, now = Date.now()) {
  if (!uid || !okBookId(bookId) || !savingSupported()) return null
  const list = readList(uid)
  const entry = Object.prototype.hasOwnProperty.call(list, bookId) ? list[bookId] : null
  if (!entry) return null
  if (savedStillGood(entry, now)) return entry
  await dropBook(uid, bookId)
  return null
}

/** The unit numbers saved for this book (those that may still be read). */
export async function savedUnitsOf(uid, bookId) {
  return (await savedEntry(uid, bookId))?.units || []
}

/** A saved page, or null. */
export async function savedPage(uid, bookId, page) {
  if (!(await savedEntry(uid, bookId))) return null
  try {
    const hit = await (await open()).match(pageKey(uid, bookId, page))
    return hit ? await hit.blob() : null
  } catch {
    return null
  }
}

/** The book's contents as they were when a unit was last saved or the book last opened with a connection. */
export async function savedContents(uid, bookId) {
  if (!(await savedEntry(uid, bookId))) return null
  try {
    const hit = await (await open()).match(contentsKey(uid, bookId))
    return hit ? { ...(await hit.json()), offline: true } : null
  } catch {
    return null
  }
}

/**
 * The server has just answered for this book with a connection. A reader who
 * still has the whole book keeps their saved units, trusted afresh; anyone else
 * (the plan ended) loses them.
 */
export async function confirmBook(uid, book, planEndsAt) {
  if (!uid || !okBookId(book?.id) || !savingSupported()) return
  const list = readList(uid)
  const entry = Object.prototype.hasOwnProperty.call(list, book.id) ? list[book.id] : null
  if (!entry) return
  if (book.whole !== true) { await dropBook(uid, book.id); return }
  writeList(uid, { ...list, [book.id]: { ...entry, confirmedAt: Date.now(), planEndsAt: planEndsAt ?? null } })
  try { await (await open()).put(contentsKey(uid, book.id), new Response(JSON.stringify(book), { headers: { 'Content-Type': 'application/json' } })) } catch { /* kept copy stays */ }
}

/**
 * Save one unit's pages, a few at a time. The book's front pages come with it,
 * so the book opens on its cover offline too.
 * @returns {Promise<number>} the bytes saved
 */
export async function saveUnit({ uid, book, unit, planEndsAt, onProgress = () => {}, signal }) {
  if (!savingSupported()) throw new Error('not-supported')
  if (!okBookId(book?.id)) throw new Error('not-a-book')
  const cache = await open()
  const pages = [...frontPages(book), ...unitPages(book, unit)]
  let done = 0
  let bytes = 0
  onProgress(0, pages.length)
  const queue = [...pages]
  let failed = false
  const worker = async () => {
    while (queue.length && !failed) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
      const page = queue.shift()
      const key = pageKey(uid, book.id, page)
      const had = await cache.match(key)
      const blob = had ? await had.blob() : await fetchPage(book.id, page, signal)
      if (!had) await cache.put(key, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/webp' } }))
      bytes += blob.size || 0
      done += 1
      onProgress(done, pages.length)
    }
  }
  // All three stop at the first failure, and every one has stopped before anything is tidied.
  const runs = await Promise.allSettled([0, 1, 2].map(() => worker().catch((err) => { failed = true; throw err })))
  const bad = runs.find((r) => r.status === 'rejected')
  if (bad) {
    const err = bad.reason
    // A unit is saved whole or not at all: what came of this one goes, the front pages stay if another unit needs them.
    const had = readList(uid)
    const left = (Object.prototype.hasOwnProperty.call(had, book.id) ? had[book.id].units : null) || []
    if (!left.includes(unit.n)) await deletePages(cache, uid, book.id, pagesToDrop(book, unit, left)).catch(() => {})
    throw err
  }
  writeList(uid, withUnit(readList(uid), { bookId: book.id, title: book.title, unitN: unit.n, planEndsAt }))
  await cache.put(contentsKey(uid, book.id), new Response(JSON.stringify({ ...book, offline: undefined }), { headers: { 'Content-Type': 'application/json' } }))
  return bytes
}

/** Take one unit off this phone. */
export async function removeUnit(uid, book, unit) {
  const next = withoutUnit(readList(uid), book.id, unit.n)
  const left = next[book.id]?.units || []
  if (!left.length) { await dropBook(uid, book.id); return }
  writeList(uid, next)
  try { await deletePages(await open(), uid, book.id, pagesToDrop(book, unit, left)) } catch { /* tidied next time */ }
}

/** What this reader has saved, book by book, for the shelf when there is no connection. */
export async function savedBooks(uid) {
  if (!uid || !savingSupported()) return []
  const out = []
  for (const bookId of Object.keys(readList(uid))) {
    const entry = await savedEntry(uid, bookId)
    if (entry) out.push({ id: bookId, title: entry.title, units: entry.units })
  }
  return out
}

/** A shared phone: anything another account saved here is deleted when this one opens its books. */
export async function dropOtherReaders(uid) {
  if (!uid || !savingSupported()) return
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('zx:tbk-saved:') && key !== listKey(uid)) localStorage.removeItem(key)
    }
    const cache = await open()
    const keys = await cache.keys()
    await Promise.all(keys.filter((r) => uidOfKey(new URL(r.url).pathname) !== uid).map((r) => cache.delete(r)))
  } catch { /* tried again next time */ }
}
