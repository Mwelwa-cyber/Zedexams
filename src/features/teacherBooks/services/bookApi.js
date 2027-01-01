/**
 * The books' only door on the server: GET /api/teacher/books
 * (functions/teacherBooks/teacherBooksHandler.js), asked at its copy in
 * Johannesburg first (utils/booksDoor.js). There is no other way to a
 * page, no Storage link, and the browser keeps no page. Only the cover and a
 * unit's small picture, which every teacher may see, are kept by the browser
 * for a day (the server says so), so the shelf does not fetch them every visit.
 * A unit the teacher saves on purpose to read without data is kept apart, by
 * services/savedUnits.js, and only while their plan runs.
 */
import { auth, getAppCheckToken } from '../../../firebase/config'
import { askBooks } from '../../../utils/booksDoor'

/** `reason` is the server's own word: locked, no-book, signed-out, … ('' when it never answered). */
export class BookError extends Error {
  constructor(status, reason = '', message = 'The book did not load.') {
    super(message)
    this.name = 'BookError'
    this.status = status
    this.reason = reason
  }
}

async function ask(query, signal, { keep = false } = {}) {
  const user = auth.currentUser
  if (!user) throw new BookError(401, 'signed-out')
  const [idToken, appCheck] = await Promise.all([user.getIdToken(), getAppCheckToken()])
  const headers = { Authorization: `Bearer ${idToken}` }
  if (appCheck) headers['X-Firebase-AppCheck'] = appCheck
  const res = await askBooks(new URLSearchParams(query), { headers, signal, cache: keep ? 'default' : 'no-store' })
  if (!res.ok) {
    const said = await res.json().catch(() => ({}))
    throw new BookError(res.status, said.reason, said.error)
  }
  return res
}

/** The books this account may open, and whether only admins see them for now. */
export const fetchShelf = async () => (await ask({})).json()

export const fetchContents = async (bookId) => (await ask({ book: bookId })).json()

export const fetchSearch = async (bookId, words, signal) => (await ask({ book: bookId, find: words }, signal)).json()

async function picture(query, signal) {
  // A cover or unit picture may come from the browser's own copy; a page never does.
  const blob = await (await ask(query, signal, { keep: query.picture !== undefined })).blob()
  // An address with no function behind it answers with the site's own page.
  if (!blob.type.startsWith('image/')) throw new BookError(502, 'not-a-picture')
  return blob
}

/** A page. `answers` asks for the same page of a workbook with the answers on it. */
export const fetchPage = (bookId, page, signal, answers = false) => picture({ book: bookId, page, ...(answers ? { answers: 1 } : {}) }, signal)

/** The cover, as a page of the reader: the reader lets go of its pictures, so it is not the one kept below. */
export const fetchCover = (bookId, signal) => picture({ book: bookId, picture: 'cover' }, signal)

/** A workbook's PDF, by the id its contents gave: a size and a number together, such as "a4-2". */
export async function fetchFile(bookId, file) {
  const blob = await (await ask({ book: bookId, file })).blob()
  if (blob.type !== 'application/pdf') throw new BookError(502, 'not-a-file')
  return blob
}

// The cover and the units' small pictures are seen again and again, and open to
// every teacher, so they stay in memory until the page is reloaded.
const small = new Map()
export function fetchSmallPicture(bookId, name) {
  const key = `${bookId}/${name}`
  if (!small.has(key)) {
    const job = picture({ book: bookId, picture: name }).then((blob) => URL.createObjectURL(blob))
    job.catch(() => small.delete(key))
    small.set(key, job)
  }
  return small.get(key)
}
