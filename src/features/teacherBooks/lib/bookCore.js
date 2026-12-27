/**
 * A ZedExams book on the screen: which unit a page is in, what may be opened,
 * and how big a page is drawn. Pure; test:teacher-books-core.
 *
 * The lock itself is on the server (functions/teacherBooks/). What is here only
 * draws it: `book.whole` and `book.freeTo` are the server's own answer, and a
 * locked page asked for anyway is refused there.
 */

export const BOOKS_HOME = '/teacher/notes-guides'
// Under Books & Guides, so the sidebar, the page title and "open where I was" know them.
export const unitsPath = (bookId) => `${BOOKS_HOME}/${bookId}`
export const readPath = (bookId, page) => `${BOOKS_HOME}/${bookId}/read?page=${page}`
export const findPath = (bookId, words = '') => `${BOOKS_HOME}/${bookId}/find${words ? `?q=${encodeURIComponent(words)}` : ''}`

/** Unit 0 is the cover and the contents pages; the back cover follows the last unit. */
export function frontOf(book) {
  return { n: 0, title: 'Cover and contents', from: 1, to: book.units[0].from - 1, headings: [[1, 'Front cover'], [2, 'What is in this book']] }
}

const lastUnit = (book) => book.units[book.units.length - 1]

export function unitAt(book, page) {
  let found = null
  for (const unit of book.units) if (unit.from <= page) found = unit
  return found || frontOf(book)
}

/** The unit's last page; the last unit also holds the back cover. */
export const lastPageOf = (book, unit) => (unit.n === lastUnit(book).n ? book.pages : unit.to)

export const isLocked = (book, page) => !book.whole && page > book.freeTo
export const isUnitLocked = (book, unit) => isLocked(book, unit.from)
export const nameOf = (unit) => (unit.n ? `Unit ${unit.n}: ${unit.title}` : unit.title)
export const colourOf = (book, unit) => book.topics.find((t) => t.n === unit.topic)?.colour || 'var(--zt-sidebar-bg)'
export const freeUnitsText = (count) => (count === 1 ? 'Unit 1' : `Units 1${count > 2 ? ' to ' : ' and '}${count}`)

/** The lesson a page belongs to. A locked unit has no headings to tell. */
export function headingAt(book, page) {
  const unit = unitAt(book, page)
  if (page === book.pages) return 'Back cover'
  if (unit.n && unit.answers && page >= unit.answers) return 'Answers for the teacher'
  if (unit.n && unit.test && page >= unit.test) return `Unit ${unit.n} test`
  let heading = unit.title
  for (const [from, words] of unit.headings || []) if (from <= page) heading = words
  return heading
}

/** Lessons, test or answers: which of the three buttons a page belongs to. */
export function partAt(unit, page) {
  if (!unit.n || !page) return ''
  if (page >= unit.answers) return 'answers'
  return page >= unit.test ? 'test' : 'lessons'
}

/** A page number from the address, kept inside the book. */
export function pageFrom(text, book) {
  const page = /^\d{1,4}$/.test(text || '') ? Number(text) : 1
  return Math.min(book.pages, Math.max(1, page))
}

// ── How a page is drawn ─────────────────────────────────────────────────

// The page's shape, where its blue foot begins, and the side margin that can go.
export const RATIO = 1421 / 1001
export const FOOT = 1360 / 1421
export const TRIM = 0.07

/**
 * two:    a computer, two pages side by side
 * scroll: a phone held sideways, one wide page that scrolls down
 * one:    a phone, one page that fills the screen
 */
export function boxFor(W, H) {
  return { W, H, mode: W / H > 1.15 && H >= 560 ? 'two' : H < 500 && W > H ? 'scroll' : 'one' }
}

/**
 * S = the picture's full width, vis = how much of that width shows, h = the
 * height the page takes. On a tall phone the page is cut to its text and its
 * blue foot sits on the bottom edge, with the white between them filling the
 * screen, so nothing of the page is lost.
 */
export function sizeOf(page, box, book) {
  const { W, H, mode } = box
  const trim = page === 1 || page === book.pages ? 0 : TRIM
  if (mode === 'two') {
    const S = H / RATIO
    if (S * (1 - 2 * trim) > W / 2) return { S: W / 2 / (1 - 2 * trim), vis: W / 2, h: H }
    return { S, vis: Math.min(S, W / 2), h: H }
  }
  if (mode === 'scroll') {
    const vis = Math.min(W, 900)
    const S = vis / (1 - 2 * trim)
    return { S, vis, h: S * RATIO }
  }
  const S = W / (1 - 2 * trim)
  if (S * RATIO > H) return { S: H / RATIO, vis: Math.min(W, H / RATIO), h: H }
  return { S, vis: W, h: H }
}

/** The page's box and its two pieces, body and foot, at zoom `z`. Numbers are pixels. */
export function faceOf(page, box, book, z = 1) {
  const { S, vis, h } = sizeOf(page, box, book)
  const wide = S * z
  const tall = wide * RATIO
  const spare = Math.max(0, h * z - tall)
  const cover = page === 1 || page === book.pages
  const opensUnit = book.units.some((u) => u.from === page)
  return {
    width: vis * z,
    height: h * z,
    cover,
    picture: [wide, tall],
    left: -(wide - vis * z) / 2,
    body: { top: cover ? spare : opensUnit ? 0 : spare * 0.2, height: tall * FOOT + (cover ? 1 : 0) },
    foot: { height: tall * (1 - FOOT), from: -tall * FOOT },
  }
}

/** The unit's pages as sheets: pairs on a computer, one by one on a phone. None when it is locked. */
export function sheetsOf(book, unit, mode) {
  if (isUnitLocked(book, unit)) return []
  const by = mode === 'two' ? 2 : 1
  const sheets = []
  for (let p = unit.from; p <= lastPageOf(book, unit); p += by) {
    sheets.push(by === 2 && p + 1 <= lastPageOf(book, unit) ? [p, p + 1] : [p])
  }
  return sheets
}

/** The pages to fetch, soonest needed first: the open sheet, the next two, the one before. */
export function pagesToLoad(sheets, at) {
  return [at, at + 1, at + 2, at - 1].flatMap((i) => sheets[i] || [])
}

// ── The reader's place, kept on this device ─────────────────────────────

const placeKey = (uid, bookId) => `zedexams:book-place:${uid}:${bookId}`

export function readPlace(uid, bookId, storage = globalThis.localStorage) {
  try {
    const page = Number(storage.getItem(placeKey(uid, bookId)))
    return Number.isInteger(page) && page > 0 ? page : null
  } catch { return null }
}

export function writePlace(uid, bookId, page, storage = globalThis.localStorage) {
  try { storage.setItem(placeKey(uid, bookId), String(page)) } catch { /* storage full or shut: the book opens at the start */ }
}
