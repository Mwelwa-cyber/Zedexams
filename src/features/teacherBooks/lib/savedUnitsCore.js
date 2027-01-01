/**
 * Reading a book without data: the rules for units a teacher saves on this
 * device. Pure; test:teacher-books-saved.
 *
 * The owner's choice (Lydia, 2027-01-01): a teacher whose plan opens the whole
 * book may save whole units on the phone, and the saved pages go when the plan
 * ends or they sign out. So a saved unit is read only while:
 *   - the server said this reader has the whole book, at most CONFIRM_DAYS ago
 *     (it is asked again each time the book opens with a connection), and
 *   - the plan's end date on the account, when it has one, has not passed.
 * Anything else is deleted on sight. This keeps paid pages off a phone whose
 * plan has ended; it cannot stop somebody determined from copying the saved
 * files off a phone while the plan runs, and the screens do not say it can.
 */

/** How long a saved unit is trusted with no connection. */
export const CONFIRM_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

/** The saved copies' names. A uid and a book id are only ever letters, numbers, - and _. */
export const SAVED_PREFIX = '/__teacher-books/'
const safe = (s) => encodeURIComponent(String(s || ''))
export const userPrefix = (uid) => `${SAVED_PREFIX}${safe(uid)}/`
export const pageKey = (uid, bookId, page) => `${userPrefix(uid)}${safe(bookId)}/page/${Number(page)}`
export const contentsKey = (uid, bookId) => `${userPrefix(uid)}${safe(bookId)}/contents`

/** The uid a saved copy's name belongs to, or ''. */
export function uidOfKey(key) {
  const path = String(key || '').replace(/^https?:\/\/[^/]+/, '')
  if (!path.startsWith(SAVED_PREFIX)) return ''
  return decodeURIComponent(path.slice(SAVED_PREFIX.length).split('/')[0] || '')
}

/** A plan's end as milliseconds, from a Firestore Timestamp, a Date, seconds or ms. null when there is none. */
export function endMs(value) {
  if (value == null || value === '') return null
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return null
  return n < 1e12 ? n * 1000 : n
}

/**
 * May the units saved for this book still be read?
 * @param {{confirmedAt?: number, planEndsAt?: number|null}} entry what was kept when it was saved or last confirmed
 * @param {number} now
 */
export function savedStillGood(entry, now = Date.now()) {
  if (!entry || !Number.isFinite(entry.confirmedAt)) return false
  if (now - entry.confirmedAt > CONFIRM_DAYS * DAY_MS || entry.confirmedAt > now + DAY_MS) return false
  if (entry.planEndsAt != null && now >= entry.planEndsAt) return false
  return true
}

/** May this reader save units of this book? Only a book (not a workbook) they have whole. */
export const maySaveUnits = (book) => Boolean(book && book.whole === true && book.kind !== 'workbook')

/** The pages of a unit, first to last. The last unit also holds the back cover. */
export function unitPages(book, unit) {
  const last = book.units[book.units.length - 1]
  const to = unit.n === last.n ? book.pages : unit.to
  const pages = []
  for (let p = unit.from; p <= to; p += 1) pages.push(p)
  return pages
}

/** The front cover and contents pages come with the first saved unit, so the book opens offline. */
export function frontPages(book) {
  const first = book.units[0]?.from || 1
  const pages = []
  for (let p = 1; p < first; p += 1) pages.push(p)
  return pages
}

// ── The list of what is saved, one per reader ────────────────────────────

/**
 * A book's id as the server names them (lower-case words joined by dashes).
 * Anything else, __proto__ among them, is never used as a key in the list.
 */
const OBJECT_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype))
export const okBookId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(id) && !OBJECT_NAMES.has(id)

export const listKey = (uid) => `zx:tbk-saved:${uid}`

/** Read a reader's list; anything malformed reads as nothing saved. */
export function parseList(text) {
  try {
    const list = JSON.parse(text || '{}')
    if (!list || typeof list !== 'object' || Array.isArray(list)) return {}
    const out = {}
    for (const [bookId, e] of Object.entries(list)) {
      if (!okBookId(bookId)) continue
      if (!e || !Array.isArray(e.units)) continue
      out[bookId] = {
        title: String(e.title || ''),
        units: [...new Set(e.units.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b),
        confirmedAt: Number(e.confirmedAt) || 0,
        planEndsAt: e.planEndsAt == null ? null : Number(e.planEndsAt) || null,
      }
    }
    return out
  } catch {
    return {}
  }
}

/** The list with one unit added, confirmed now. */
export function withUnit(list, { bookId, title, unitN, planEndsAt, now = Date.now() }) {
  if (!okBookId(bookId)) return list
  const had = (Object.prototype.hasOwnProperty.call(list, bookId) && list[bookId]) || { units: [] }
  return { ...list, [bookId]: { title: title || had.title || '', units: [...new Set([...had.units, unitN])].sort((a, b) => a - b), confirmedAt: now, planEndsAt: planEndsAt ?? null } }
}

/** The list with one unit taken out; a book with none left leaves the list. */
export function withoutUnit(list, bookId, unitN) {
  if (!okBookId(bookId) || !Object.prototype.hasOwnProperty.call(list, bookId)) return list
  const had = list[bookId]
  if (!had) return list
  const units = had.units.filter((n) => n !== unitN)
  const next = { ...list }
  if (units.length) next[bookId] = { ...had, units }
  else delete next[bookId]
  return next
}

/** The pages to delete when a unit goes: its own, and the front pages too once no unit of the book is left. */
export function pagesToDrop(book, unit, unitsLeft) {
  const own = unitPages(book, unit)
  return unitsLeft.length ? own : [...frontPages(book), ...own]
}

/** "3.4 MB" or "640 KB": what the saved pages take on this phone, measured, for the screen. */
export function sizeText(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(n / 1024))} KB`
}
