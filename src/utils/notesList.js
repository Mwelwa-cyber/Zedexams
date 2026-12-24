/**
 * notesList: the grade's published notes and slide lessons, as the small list
 * the learner pages work from.
 *
 * Home, the subject page, the Notes hub, Take a quiz and Study a topic need to
 * know which notes exist, never what is in them, so they read
 * `notesIndex/{grade}`, one document the server keeps (functions/notesIndex.js).
 * When it cannot be used the full notes are read, exactly as before the list
 * existed: no list yet, a refused read, or a list nobody has refreshed. The
 * server rebuilds it every hour, so one that is days old means the rebuild has
 * stopped, and a page must not go on hiding every note published since.
 *
 * It sits here, below the features, because two of them read it
 * (features/learnerHome through lib/gradeMaterials, and features/notes).
 */
import {
  collection, doc, getDoc, getDocFromCache, getDocs, getDocsFromCache, limit, query, where,
} from 'firebase/firestore'
import { db } from '../firebase/config'

export const NOTES_LIST_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000

/** The entries of a list document, or null when the page should not rely on it. */
export function usableNotesList(snap, { now = Date.now(), checkAge = true } = {}) {
  if (!snap?.exists?.()) return null
  const data = snap.data()
  if (!Array.isArray(data?.notes)) return null
  if (checkAge) {
    const updated = data.updatedAt?.toMillis?.()
    if (!Number.isFinite(updated) || now - updated > NOTES_LIST_MAX_AGE_MS) return null
  }
  return data.notes
}

/**
 * @param {string} grade
 * @param {{fromCache?: boolean}} [options] `fromCache`: only what is already on
 *   this phone, never the network.
 * @returns {Promise<{materials: object[], fromServer: boolean}>} `fromServer`
 *   is false when Firestore, offline, answered from the phone. Rejects when
 *   neither the list nor the notes could be read.
 */
export async function loadGradeMaterials(grade, { fromCache = false } = {}) {
  const listRef = doc(db, 'notesIndex', grade)
  const listSnap = await (fromCache ? getDocFromCache(listRef) : getDoc(listRef)).catch(() => null)
  const offline = fromCache || listSnap?.metadata?.fromCache === true
  // An old copy on the phone is what a saved copy is; only the server's own
  // answer says whether the list is still being kept.
  const list = usableNotesList(listSnap, { checkAge: !offline })
  if (list) return { materials: list, fromServer: !offline }

  const all = query(
    collection(db, 'lessons'),
    where('isPublished', '==', true),
    where('grade', '==', grade),
    limit(300),
  )
  const snap = await (fromCache ? getDocsFromCache(all) : getDocs(all))
  return {
    materials: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
    fromServer: !fromCache && snap.metadata?.fromCache !== true,
  }
}
