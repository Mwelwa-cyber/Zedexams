/**
 * duelService — the client side of the LIVE learner-vs-learner challenge
 * (PROMPT 9, server half merged as functions/duel/).
 *
 * The shape mirrors the server's rules exactly:
 * - You queue by writing YOUR OWN duelQueue doc ({grade, createdAtMs}
 *   only — anything else the rules refuse) and you learn your match by
 *   WATCHING that doc for the server-stamped matchId. No client ever
 *   lists the queue; there is no roster to browse.
 * - The match doc is server-written; the only thing a client sends is
 *   raw answer indexes to the submitDuelAnswers callable, which grades
 *   them server-side. No score ever leaves this module.
 */

import {
  doc, getDoc, setDoc, deleteDoc, onSnapshot,
} from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db, auth } from '../../../firebase/config'

const duelFunctions = getFunctions(app, 'us-central1')
const submitDuelAnswersCallable = httpsCallable(duelFunctions, 'submitDuelAnswers')

/**
 * Join the matchmaking queue and watch for a pairing.
 *
 * Returns an unsubscribe/cancel function. `onMatched(matchId)` fires
 * once when the server stamps the match; `onError` on a failed write.
 * Cancelling deletes the queue entry (leaving the queue is always the
 * caller's explicit choice — unmount included, so a closed tab does not
 * strand a ghost entry the TTL then has to age out).
 *
 * An entry left by an earlier visit (a killed app never cancels) is deleted
 * first: the rules allow create but not update, so writing over it would be
 * refused and the learner told they couldn't join.
 */
export function joinQueue({ grade, onMatched, onError }) {
  const user = auth.currentUser
  if (!user) { onError?.(new Error('not_signed_in')); return () => {} }
  const ref = doc(db, 'duelQueue', user.uid)
  let stopped = false
  let unsubscribe = () => {}

  deleteDoc(ref)
    .catch(() => { /* nothing to clear, or the create below will say why */ })
    .then(() => (stopped ? null : setDoc(ref, { grade: Number(grade), createdAtMs: Date.now() })))
    .then(() => {
      if (stopped) return null
      unsubscribe = onSnapshot(ref, (snap) => {
        const matchId = snap.exists() ? snap.get('matchId') : null
        if (matchId) {
          onMatched?.(matchId)
        }
      }, (err) => onError?.(err))
      return null
    })
    .catch((err) => onError?.(err))

  return () => {
    stopped = true
    unsubscribe()
    deleteDoc(ref).catch(() => { /* best-effort: the TTL ages out leftovers */ })
  }
}

/**
 * This account's own queue entry, if it has one — e.g. the learner is on
 * the search screen on another device. Rules allow a learner to `get` their
 * own duelQueue doc only. Resolves null when there is none or the read is
 * refused, so a failed read never blocks the race pop-up.
 *
 * @return {Promise<{createdAtMs:number, matchId?:string}|null>}
 */
export async function readMyQueueEntry() {
  const user = auth.currentUser
  if (!user) return null
  try {
    const snap = await getDoc(doc(db, 'duelQueue', user.uid))
    return snap.exists() ? snap.data() : null
  } catch {
    return null
  }
}

/** Watch a match doc. Returns the unsubscribe. */
export function watchMatch(matchId, onChange, onError) {
  return onSnapshot(
    doc(db, 'matches', matchId),
    (snap) => onChange(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    (err) => onError?.(err),
  )
}

/**
 * Submit the finished answer sheet — raw option indexes, positional
 * against the match's question order. The server grades and settles;
 * the response carries the graded score and, once both players are in,
 * the outcome.
 */
export async function submitAnswers(matchId, answers) {
  const res = await submitDuelAnswersCallable({ matchId, answers })
  return res.data
}

/**
 * Watch one grade's lobby — duelLobby/{grade}, server-written counts
 * (learners online, queue times of those waiting). Never a roster: the doc
 * holds no uid and no name. Returns the unsubscribe; `onChange(null)` when
 * the grade has no lobby doc yet or the read is refused.
 */
export function watchLobby(grade, onChange) {
  const key = Number(grade)
  if (!Number.isInteger(key) || key < 1 || key > 12) {
    onChange(null)
    return () => {}
  }
  return onSnapshot(
    doc(db, 'duelLobby', String(key)),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    () => onChange(null),
  )
}
