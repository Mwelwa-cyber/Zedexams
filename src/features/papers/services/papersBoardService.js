/**
 * Reads of the past papers weekly board:
 *
 *   papersLeaderboards/{grade}/weeks/{weekId}/entries/{uid}
 *
 * Reads only. The board is written by the server when an exam attempt is
 * marked (functions/papersLeaderboard/rollup.js), and firestore.rules denies
 * every client write. Every query is one grade's one week, ordered by
 * `points` alone, which the automatic single-field index serves; ties are
 * ordered on the client (`compareEntries`).
 */

import {
  collection, doc, getCountFromServer, getDoc, getDocs,
  limit as fsLimit, onSnapshot, orderBy, query, where,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { BOARD_SIZE } from '../lib/papersBoardCore'

const COLLECTION = 'papersLeaderboards'

function entries(grade, weekId) {
  return collection(db, COLLECTION, String(grade), 'weeks', String(weekId), 'entries')
}

/**
 * Live top of a grade's week. `onUpdate({ entries, error })`; an error gives
 * `entries: null` (we could not find out), never `[]` (nobody has played).
 */
export function subscribeToPapersBoard({ grade, weekId, max = BOARD_SIZE }, onUpdate) {
  if (!grade || !weekId) {
    onUpdate({ entries: [], error: null })
    return () => {}
  }
  return onSnapshot(
    query(entries(grade, weekId), orderBy('points', 'desc'), fsLimit(max)),
    (snap) => onUpdate({ entries: snap.docs.map((d) => ({ uid: d.id, ...d.data() })), error: null }),
    (err) => {
      console.warn('papers board read failed', err?.code || err?.message)
      onUpdate({ entries: null, error: err })
    },
  )
}

/** One-shot read of a learner's own row for a week (null when they have none). */
export async function getMyPapersEntry({ grade, weekId, uid }) {
  if (!grade || !weekId || !uid) return null
  try {
    const snap = await getDoc(doc(db, COLLECTION, String(grade), 'weeks', String(weekId), 'entries', String(uid)))
    return snap.exists() ? { uid: snap.id, ...snap.data() } : null
  } catch (err) {
    console.warn('papers board own row read failed', err?.code || err?.message)
    return null
  }
}

/**
 * Competition rank without reading the grade: `1 + count(points > mine)`.
 * A failure is null, never a guess.
 */
export async function getMyPapersRank({ grade, weekId, points }) {
  const mine = Number(points)
  if (!grade || !weekId || !Number.isFinite(mine)) return null
  try {
    const snap = await getCountFromServer(query(entries(grade, weekId), where('points', '>', mine)))
    return (snap.data().count || 0) + 1
  } catch (err) {
    console.warn('papers board rank count failed', err?.code || err?.message)
    return null
  }
}

/** One-shot read of a week's top rows (last week's final board). */
export async function getPapersBoard({ grade, weekId, max = BOARD_SIZE }) {
  if (!grade || !weekId) return []
  const snap = await getDocs(query(entries(grade, weekId), orderBy('points', 'desc'), fsLimit(max)))
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
}
