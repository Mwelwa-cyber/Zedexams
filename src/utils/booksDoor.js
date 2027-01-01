/**
 * The books' door, with its real addresses. Its rules: booksDoorCore.js. It is
 * here and not in features/teacherBooks because the teacher shell wakes it on
 * every page, and must not download the books' screens for that.
 *
 * The project's name comes from the build's settings, not from firebase/config,
 * which stops a test that only draws the shell. Without a name there is no near
 * address and everything goes to the far one.
 */
import { regionFor } from '../config/functionRegions'
import { apiUrl } from './runtime'
import { createBookDoor } from './booksDoorCore'

const TWIN = 'apiTeacherBooksAfrica'
const project = String(import.meta.env?.VITE_FIREBASE_PROJECT_ID || '').trim()

const door = createBookDoor({
  near: project ? `https://${regionFor(TWIN)}-${project}.cloudfunctions.net/${TWIN}` : '',
  far: apiUrl('/api/teacher/books'),
  fetch: (...args) => globalThis.fetch(...args),
})

export const askBooks = door.ask
export const wakeBooks = door.wake
