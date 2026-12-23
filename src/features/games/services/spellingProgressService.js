/**
 * Where a learner's spelling record lives: `spellingProgress/{uid}`, mirrored
 * to this device.
 *
 * The mirror is not a cache of convenience — it is what makes the two halves
 * of the promise in §25 both true at once. Firestore is the record, so mastery
 * survives a new browser, a sign-out and a different device. The device copy is
 * what makes the map paint instantly on a slow connection, what keeps a
 * signed-out visitor playing, and what holds the work of a learner whose
 * network dropped mid-stage until they come back.
 *
 * THE ORDER MATTERS AND IS THE OPPOSITE OF WHAT IT LOOKS LIKE. On load the
 * device copy is read FIRST and rendered, then the server copy arrives and the
 * two are MERGED (`mergeProgress` — better of the two, never newer of the two)
 * rather than one replacing the other. A learner who played offline on a phone
 * and then signs in on a laptop has two honest records and "last write wins"
 * would throw one of them away.
 *
 * WRITES ARE COALESCED, NOT PER ANSWER. A stage is eight words with a miss
 * queue behind it, so answer-by-answer writes would be twenty document writes
 * per stage per learner. The device copy is written on every answer (it is
 * free and it is what a refresh reads back); the server is written when a
 * stage settles, and on leaving a stage part-way so the resume survives.
 *
 * NOTHING ON THE LEARNER'S PATH THROWS AT ITS CALLER. A spelling round must
 * not be interrupted because a write failed — the device copy has already
 * succeeded, so the work is not lost, and the next successful sync carries it
 * up. `readSpellingCohortPools` is the one function here that DOES throw, and
 * it is not on that path: it is the admin cohort read, where reporting a
 * failure as an empty result would read as "nobody is struggling".
 */

import { collection, doc, getDoc, getDocs, limit as fsLimit, query, setDoc, serverTimestamp } from 'firebase/firestore'
import { db, auth } from '../../../firebase/config'
import { readJson, removeKey, writeJson } from '../../../shared/utils/safeStorage'
import { withFirestoreReadTimeout } from '../../../utils/firestoreTimeout'
import {
  emptyProgress,
  mergeProgress,
  normaliseProgress,
  serialiseProgress,
} from '../lib/spellingProgressCore'
import { learnerProgressKey } from '../lib/learnerProgressStore'

const COLLECTION = 'spellingProgress'

/** A save waits longer than a load: nobody is looking at a blank map while it runs. */
const SAVE_READ_TIMEOUT_MS = 15000

/**
 * The device key: one record per LEARNER, plus one for signed-out play.
 *
 *   Signed out → `zedexams:spelling:{game}`
 *   Signed in  → `zedexams:spelling:{game}:learner:{uid}`
 *
 * It used to be one record for the whole device, merged into whoever was
 * signed in. On a shared phone that wrote one child's stars and mastered words
 * into the next child's account, and a best-of merge can never be undone.
 */
export function deviceKey(gameId, uid = null) {
  return learnerProgressKey(`zedexams:spelling:${gameId || 'default'}`, uid)
}

const movedToKey = (gameId) => `${deviceKey(gameId)}:moved-to`

/**
 * The signed-out record, and whether it is known to be signed-out work only.
 *
 * `signedOut` is stamped on every signed-out write. A record WITHOUT it dates
 * from before the split and may hold any learner's practice. Once an account
 * has settled that old record (`movedToKey`) it is nobody's to read again.
 */
function readSignedOutRecord(gameId) {
  const raw = readJson(deviceKey(gameId), null)
  if (!raw || typeof raw !== 'object') return { raw: null, clean: true }
  if (raw.signedOut === true) return { raw, clean: true }
  if (readJson(movedToKey(gameId), null)) return { raw: null, clean: true }
  return { raw, clean: false }
}

export function readDeviceProgress(gameId, uid = auth.currentUser?.uid || null) {
  if (uid) return normaliseProgress(readJson(deviceKey(gameId, uid), null))
  return normaliseProgress(readSignedOutRecord(gameId).raw)
}

export function writeDeviceProgress(gameId, progress, uid = auth.currentUser?.uid || null) {
  const record = normaliseProgress(progress)
  const stamped = { ...record, updatedAtMs: Date.now() }
  if (!uid && readSignedOutRecord(gameId).clean) stamped.signedOut = true
  writeJson(deviceKey(gameId, uid), stamped)
  return record
}

/**
 * Work done signed out on this device, for the account that has just opened
 * the game — once, for the first account in.
 *
 * Signed-out play is handed over and removed, so the next learner on the
 * phone starts clean. The old whole-device record has no owner written on it,
 * so it is only taken by an account the server says has no record of its own;
 * an account that has one already holds its own work. When the server could
 * not be read the question is left for the next visit.
 */
function claimSignedOutProgress(gameId, uid, { serverRead, serverHasRecord }) {
  const { raw, clean } = readSignedOutRecord(gameId)
  if (!raw) return null
  if (clean) {
    removeKey(deviceKey(gameId))
    return normaliseProgress(raw)
  }
  if (!serverRead) return null
  writeJson(movedToKey(gameId), uid)
  return serverHasRecord ? null : normaliseProgress(raw)
}

/**
 * The signed-in learner's record from the server: `{ progress, exists }`, or
 * null when there is no one signed in or the read failed. No document yet is
 * an empty record with `exists: false`.
 *
 * A FAILED READ IS NULL, NOT AN EMPTY RECORD. The difference decides whether
 * the next write is a merge or an overwrite: treating "we could not read your
 * progress" as "you have no progress" is how a learner's stars are silently
 * replaced with a fresh device's blank record on the first sync after an
 * outage.
 */
async function readServerRecord(uid, timeoutMs) {
  if (!uid) return null
  try {
    const snap = await withFirestoreReadTimeout(getDoc(doc(db, COLLECTION, uid)), 'spelling progress', timeoutMs)
    return snap.exists()
      ? { progress: normaliseProgress(snap.data()), exists: true }
      : { progress: emptyProgress(), exists: false }
  } catch {
    return null
  }
}

/**
 * Load the learner's record: the device copy merged with the server's.
 *
 * Returns `{ progress, synced }`. `synced: false` means the server was not
 * reachable or nobody is signed in, so the caller knows this record has not
 * been reconciled and a screen can say so rather than implying it has.
 */
export async function loadSpellingProgress(gameId) {
  const uid = auth.currentUser?.uid || null
  if (!uid) return { progress: readDeviceProgress(gameId, null), synced: false }
  const remote = await readServerRecord(uid)
  let merged = readDeviceProgress(gameId, uid)
  const carried = claimSignedOutProgress(gameId, uid, {
    serverRead: !!remote,
    serverHasRecord: !!remote?.exists,
  })
  if (carried) merged = mergeProgress(merged, carried)
  if (remote) merged = mergeProgress(merged, remote.progress)
  // The merge is written straight back to the device, so a refresh before the
  // next sync reads the reconciled record rather than the stale local one.
  if (carried || remote) writeDeviceProgress(gameId, merged, uid)
  return { progress: merged, synced: !!remote }
}

/**
 * Push the record to the server. Merged against what is already there rather
 * than written over it, for the same reason the load merges: another device
 * may have moved on since this one last read.
 *
 * Returns `true` when the server holds it. `false` is not an error the caller
 * has to handle — the device copy is already written and the next sync
 * carries it — but it IS the honest answer, and screens that say "saved" read
 * it before saying so.
 */
export async function saveSpellingProgress(gameId, progress) {
  const uid = auth.currentUser?.uid || null
  // Added to the device copy, never put over it: a learner can start a stage
  // before `loadSpellingProgress` has answered, while the screen still holds a
  // blank record.
  writeDeviceProgress(gameId, mergeProgress(readDeviceProgress(gameId, uid), progress), uid)
  if (!uid) return false
  try {
    const remote = await readServerRecord(uid, SAVE_READ_TIMEOUT_MS)
    // A failed read is null and MUST NOT be written past: the server may hold
    // a fuller record than this device, and this write replaces the document.
    // The work is on the device and the next save carries it up.
    if (!remote) return false
    // With the device copy as it is NOW: a save that was slow to read must not
    // put an older position over the finished stage a later save wrote.
    const merged = mergeProgress(mergeProgress(readDeviceProgress(gameId, uid), progress), remote.progress)
    await setDoc(
      doc(db, COLLECTION, uid),
      { ...serialiseProgress(merged, { uid }), updatedAt: serverTimestamp() },
      { merge: false },
    )
    // Merged with the device copy as it is NOW: the learner may have answered
    // another word while this save was on its way.
    writeDeviceProgress(gameId, mergeProgress(readDeviceProgress(gameId, uid), merged), uid)
    return true
  } catch {
    return false
  }
}

/**
 * Every learner's spelling pool, for the admin cohort view.
 *
 * ADMIN ONLY, AND THE RULE IS WHAT SAYS SO — `spellingProgress` is
 * `isOwner(userId) || isAdmin()` on read, so this query is simply refused for
 * anybody else and the `<AdminRoute>` around the page is the client asking
 * nicely. Nothing here checks a role, because a check here would be the
 * weakest of the two and would read as the one doing the work.
 *
 * ONLY THE POOLS COME BACK. The uid is deliberately dropped at this boundary
 * rather than in the screen: the cohort answers "which words is this grade
 * failing", and a function that returned names would make it one refactor away
 * from being a list of children who cannot spell. See `spellingCohortCore`.
 *
 * A FAILED READ THROWS. This one is not a learner-facing path where an empty
 * list can stand in for a failure — an admin looking at an empty cohort table
 * would read it as "nobody is struggling", which is the opposite of what an
 * unreadable collection means.
 */
export async function readSpellingCohortPools({ max = 500 } = {}) {
  const snap = await withFirestoreReadTimeout(
    getDocs(query(collection(db, COLLECTION), fsLimit(max))),
    'spelling cohort',
  )
  return snap.docs.map((d) => normaliseProgress(d.data()).pool)
}
