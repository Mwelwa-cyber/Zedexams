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
export const printPath = (bookId, paper = '') => `${unitsPath(bookId)}?print=${paper || 'paper'}`
export const findPath = (bookId, words = '') => `${BOOKS_HOME}/${bookId}/find${words ? `?q=${encodeURIComponent(words)}` : ''}`

/** Unit 0 is the cover and the contents pages; the back cover follows the last unit. */
export function frontOf(book) {
  return { n: 0, title: 'Cover and contents', from: 1, to: book.units[0].from - 1, headings: [[1, 'Front cover'], [2, 'What is in this book']] }
}

/** The unit before (-1) or after (1). A workbook's units are not numbered one after another. */
export function besideOf(book, unit, step) {
  return book.units[book.units.findIndex((u) => u.n === unit.n) + step] || null
}

const lastUnit = (book) => book.units[book.units.length - 1]

export function unitAt(book, page) {
  let found = null
  for (const unit of book.units) if (unit.from <= page) found = unit
  return found || (isWorkbook(book) ? book.units[0] : frontOf(book))
}

/** The unit's last page; the last unit also holds the back cover. */
export const lastPageOf = (book, unit) => (unit.n === lastUnit(book).n ? book.pages : unit.to)

export const isLocked = (book, page) => !book.whole && page > book.freeTo
export const isUnitLocked = (book, unit) => isLocked(book, unit.from)
/** "Unit 4", or "Week 4" in an early childhood workbook, or the title of a part with no number. */
export const shortNameOf = (unit) => (unit.n && !unit.plain ? `${unit.word || 'Unit'} ${unit.n}` : unit.title)
export const nameOf = (unit) => (unit.n && !unit.plain ? `${shortNameOf(unit)}: ${unit.title}` : unit.title)
export const colourOf = (book, unit) => book.topics.find((t) => t.n === unit.topic)?.colour || 'var(--zt-sidebar-bg)'
export const freeUnitsText = (count) => (count === 1 ? 'Unit 1' : `Units 1${count > 2 ? ' to ' : ' and '}${count}`)

// ── Workbooks ───────────────────────────────────────────────────────────

export const isWorkbook = (book) => book.kind === 'workbook'
/** A set of worksheets: loose A4 pages under topics, with no cover, to pick from. */
export const isWorksheets = (book) => isWorkbook(book) && Boolean(book.worksheets)
const hasFront = (book) => isWorkbook(book) && !isWorksheets(book)
/** The last page of the unit this reader may open: in a workbook the free pages can end inside a unit. */
export const lastOpenOf = (book, unit) => (book.whole ? lastPageOf(book, unit) : Math.min(lastPageOf(book, unit), book.freeTo))
/**
 * A workbook's front cover is not among its numbered pages, so it stands before
 * page 1, as page 0, on a sheet of its own in front of the first unit.
 */
export const WORKBOOK_COVER = 0
export const firstPageOf = (book) => (hasFront(book) ? WORKBOOK_COVER : 1)
/** A book's first and last page are its covers; a workbook has its front cover only. */
export const isCover = (book, page) => (isWorkbook(book) ? hasFront(book) && page === WORKBOOK_COVER : page === 1 || page === book.pages)
/** Where the slider of this unit begins: at the cover, when the unit stands behind it. */
export const startOf = (book, unit) => (hasFront(book) && unit.n === book.units[0].n ? WORKBOOK_COVER : unit.from)

/** The number printed on a page. The notes at the end of a workbook have none ('' ). */
export function numberOf(book, page) {
  if (!isWorkbook(book)) return page
  return isCover(book, page) || unitAt(book, page).plain ? '' : page + (book.add || 0)
}
export const lastNumberOf = (book) => (isWorkbook(book) ? book.numbered + (book.add || 0) : book.pages)

/** "Page 5", "Pages 5 and 6", or the name of an unnumbered part. */
export function pagesText(book, pages) {
  const numbers = pages.map((p) => numberOf(book, p)).filter(Boolean)
  if (!numbers.length) return isWorkbook(book) && isCover(book, pages[0]) ? 'Front cover' : unitAt(book, pages[0]).title
  const word = isWorksheets(book) ? 'Sheet' : 'Page'
  return numbers.length > 1 ? `${word}s ${numbers[0]} and ${numbers[1]}` : `${word} ${numbers[0]}`
}

/** 1, 4, 22 → "Units 1, 4 and 22" */
export function unitsText(units) {
  if (units.length < 2) return units.length ? `Unit ${units[0]}` : ''
  return `Units ${units.slice(0, -1).join(', ')} and ${units[units.length - 1]}`
}

/** What a reader calls it: "the workbook", "the worksheets". */
export const kindName = (book) => (isWorksheets(book) ? 'worksheets' : 'workbook')

/** The shelf: each book with the workbooks that go with it by term, and the books of their own. */
export function shelfOf(list) {
  const workbooks = list.filter(isWorkbook)
  const books = list.filter((b) => !isWorkbook(b)).map((book) => ({ book, workbooks: workbooks.filter((w) => w.goesWith === book.id) }))
  const placed = new Set(books.flatMap((b) => b.workbooks))
  return {
    books,
    early: workbooks.filter((w) => w.section === 'early-childhood'),
    // A workbook whose book is not on the shelf is still found.
    others: workbooks.filter((w) => !placed.has(w) && w.section !== 'early-childhood'),
  }
}

/**
 * Words to try in a book's search: the titles of the units this reader may open,
 * short ones, at most five. They come from the book itself, so they fit a maths
 * book, a science book or any other; a title is always found.
 */
export function searchIdeas(book, max = 5) {
  const seen = new Set()
  const ideas = []
  for (const unit of book?.units || []) {
    const title = String(unit.title || '').trim()
    const key = title.toLowerCase()
    if (!title || title.length > 24 || seen.has(key) || isUnitLocked(book, unit)) continue
    seen.add(key)
    ideas.push(title)
    if (ideas.length === max) break
  }
  return ideas
}

/**
 * Which grade or class a shelf entry is for: an early childhood workbook's class
 * ("Nursery One"), or the grade in the id of a book or of the book a workbook goes
 * with ("grade-3-…" is "Grade 3"). '' when it says neither.
 */
export function classOf(entry) {
  if (entry.className) return entry.className
  const m = /^grade-(\d+)-/.exec(entry.goesWith || entry.id || '')
  return m ? `Grade ${m[1]}` : ''
}

/** The grades and classes on the shelf, in the shelf's own order. */
export const classesOf = (list) => [...new Set(list.map(classOf).filter(Boolean))]

/** Early childhood workbooks by class, in the shelf's order. */
export function byClass(workbooks) {
  return [...new Set(workbooks.map(classOf))].map((name) => ({ name, workbooks: workbooks.filter((w) => classOf(w) === name) }))
}

/** Term 1 first. */
export function termsOf(workbooks) {
  return [...new Set(workbooks.map((w) => w.term))].sort((a, b) => a - b).map((term) => ({ term, workbooks: workbooks.filter((w) => w.term === term) }))
}

/** The lesson a page belongs to. A locked unit has no headings to tell. */
export function headingAt(book, page) {
  const unit = unitAt(book, page)
  if (isWorkbook(book) && isCover(book, page)) return 'Front cover'
  if (page === book.pages && isCover(book, page)) return 'Back cover'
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

/** A page number from the address, kept inside the book. With none, the book opens at its front cover. */
export function pageFrom(text, book) {
  const first = firstPageOf(book)
  const page = /^\d{1,4}$/.test(text || '') ? Number(text) : first
  return Math.min(book.pages, Math.max(first, page))
}

// ── How a page is drawn ─────────────────────────────────────────────────

// The page's shape, where its blue foot begins, and the side margin that can go.
export const RATIO = 1421 / 1001
export const FOOT = 1360 / 1421
export const TRIM = 0.07
const SHAPE = { ratio: RATIO, foot: FOOT, trim: TRIM }
/** A workbook's pages have another shape, told by its contents. */
const shapeOf = (book) => ({ ...SHAPE, ...book.shape })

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
  const shape = shapeOf(book)
  const trim = isCover(book, page) ? 0 : shape.trim
  if (mode === 'two') {
    const S = H / shape.ratio
    if (S * (1 - 2 * trim) > W / 2) return { S: W / 2 / (1 - 2 * trim), vis: W / 2, h: H }
    return { S, vis: Math.min(S, W / 2), h: H }
  }
  if (mode === 'scroll') {
    const vis = Math.min(W, 900)
    const S = vis / (1 - 2 * trim)
    return { S, vis, h: S * shape.ratio }
  }
  const S = W / (1 - 2 * trim)
  if (S * shape.ratio > H) return { S: H / shape.ratio, vis: Math.min(W, H / shape.ratio), h: H }
  return { S, vis: W, h: H }
}

/** The page's box and its two pieces, body and foot, at zoom `z`. Numbers are pixels. */
export function faceOf(page, box, book, z = 1) {
  const { S, vis, h } = sizeOf(page, box, book)
  const { ratio, foot } = shapeOf(book)
  const wide = S * z
  const tall = wide * ratio
  const spare = Math.max(0, h * z - tall)
  const cover = isCover(book, page)
  if (cover && isWorkbook(book)) {
    // White to its edges and drawn whole: what is left of a tall phone is white above and below it.
    return {
      width: vis * z, height: h * z, cover, picture: [wide, tall], left: -(wide - vis * z) / 2,
      body: { top: spare / 2, height: tall }, foot: { height: 0, from: -tall },
    }
  }
  const opensUnit = book.units.some((u) => u.from === page)
  return {
    width: vis * z,
    height: h * z,
    cover,
    picture: [wide, tall],
    left: -(wide - vis * z) / 2,
    body: { top: cover ? spare : opensUnit ? 0 : spare * 0.2, height: tall * foot + (cover ? 1 : 0) },
    foot: { height: tall * (1 - foot), from: -tall * foot },
  }
}

/** The unit's pages as sheets: pairs on a computer, one by one on a phone. None when it is locked. */
export function sheetsOf(book, unit, mode) {
  if (isUnitLocked(book, unit)) return []
  const by = mode === 'two' ? 2 : 1
  const last = lastOpenOf(book, unit)
  const sheets = startOf(book, unit) === WORKBOOK_COVER ? [[WORKBOOK_COVER]] : []
  for (let p = unit.from; p <= last; p += by) {
    sheets.push(by === 2 && p + 1 <= last ? [p, p + 1] : [p])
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

/** The books and workbooks this reader opened last on this device, newest first. */
export const RECENT_MAX = 3
const recentKey = (uid) => `zedexams:book-recent:${uid}`

export function readRecent(uid, storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage.getItem(recentKey(uid)) || '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string').slice(0, RECENT_MAX) : []
  } catch { return [] }
}

export function writePlace(uid, bookId, page, storage = globalThis.localStorage) {
  try {
    storage.setItem(placeKey(uid, bookId), String(page))
    const recent = [bookId, ...readRecent(uid, storage).filter((id) => id !== bookId)].slice(0, RECENT_MAX)
    storage.setItem(recentKey(uid), JSON.stringify(recent))
  } catch { /* storage full or shut: the book opens at the start */ }
}
