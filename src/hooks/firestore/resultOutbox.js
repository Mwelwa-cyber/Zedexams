/**
 * Finished-quiz results that have not reached the server yet.
 *
 * ## Why this exists
 *
 * Submitting a quiz used to `await addDoc(...)`, and a Firestore write promise
 * only settles when the SERVER acknowledges it. On a weak network that is
 * tens of seconds, during which the learner stares at "Saving results..."
 * for a score the phone already knows. The write itself was never at risk:
 * with the persistent cache (src/firebase/config.js) Firestore queues it in
 * IndexedDB and replays it on reconnect. Only the waiting was.
 *
 * So the submit path now writes with a client-chosen id, waits a few seconds
 * for the acknowledgement, and moves on if it has not come. This module is the
 * second copy that makes moving on safe:
 *
 *   - A JSON copy of every result goes into localStorage BEFORE the write is
 *     started, keyed by learner and result id, and leaves only when the server
 *     has confirmed the document (the write's own acknowledgement, or a
 *     server read that finds it). Nothing else ever removes an entry.
 *   - That covers the two cases the Firestore queue alone does not: a device
 *     where IndexedDB is unavailable (private mode, a locked-down WebView —
 *     the SDK silently falls back to a memory cache, which a closed app
 *     loses), and a write the server rejected after the learner had already
 *     moved on.
 *   - `drainResultOutbox` (learnerData.js) re-sends what is left, on the next
 *     start with a learner signed in.
 *
 * The second half is an in-memory registry of the acknowledgements still in
 * flight in this tab, so the results page can say "saved on this phone, it
 * will send when the network is better" and change to nothing once it has.
 *
 * Firebase-free on purpose, so it unit-tests under plain `node`
 * (resultOutbox.test.js) — the storage is injectable.
 */

const KEY_PREFIX = 'zedexams:resultOutbox:v1:'

/** After this many failed re-sends an entry is kept but no longer retried. */
export const OUTBOX_RETRY_LIMIT = 5

function pickStorage(storage) {
  if (storage) return storage
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage
  } catch {
    // Accessing localStorage can itself throw (blocked third-party storage).
    return null
  }
}

function keyFor(uid) {
  return `${KEY_PREFIX}${uid}`
}

function readMap(uid, storage) {
  const store = pickStorage(storage)
  if (!store || !uid) return {}
  try {
    const raw = store.getItem(keyFor(uid))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeMap(uid, map, storage) {
  const store = pickStorage(storage)
  if (!store || !uid) return false
  try {
    if (Object.keys(map).length === 0) store.removeItem(keyFor(uid))
    else store.setItem(keyFor(uid), JSON.stringify(map))
    return true
  } catch {
    // Quota exceeded or storage blocked. The Firestore queue still holds the
    // write; this copy is the belt, not the braces.
    return false
  }
}

/**
 * Keep a copy of a result until the server confirms it.
 * `payload` must be the plain result object (no sentinels such as
 * serverTimestamp() — those cannot be stored as JSON).
 */
export function addToOutbox(uid, resultId, payload, { nowMs = Date.now(), storage } = {}) {
  if (!uid || !resultId || !payload) return false
  const map = readMap(uid, storage)
  map[resultId] = { payload, savedAtMs: nowMs, attempts: 0, lastError: null }
  return writeMap(uid, map, storage)
}

/** The server has the document: forget the copy. */
export function removeFromOutbox(uid, resultId, { storage } = {}) {
  if (!uid || !resultId) return false
  const map = readMap(uid, storage)
  if (!(resultId in map)) return false
  delete map[resultId]
  return writeMap(uid, map, storage)
}

/** Record a failed send so a permanently refused result stops being retried. */
export function noteOutboxFailure(uid, resultId, errorCode, { storage } = {}) {
  const map = readMap(uid, storage)
  const entry = map[resultId]
  if (!entry) return false
  entry.attempts = (Number(entry.attempts) || 0) + 1
  entry.lastError = errorCode ? String(errorCode) : 'unknown'
  return writeMap(uid, map, storage)
}

/** Every waiting result for this learner, oldest first. */
export function listOutbox(uid, { storage } = {}) {
  const map = readMap(uid, storage)
  return Object.entries(map)
    .filter(([, e]) => e && typeof e === 'object' && e.payload && typeof e.payload === 'object')
    .map(([resultId, e]) => ({
      resultId,
      payload: e.payload,
      savedAtMs: Number(e.savedAtMs) || 0,
      attempts: Number(e.attempts) || 0,
      lastError: e.lastError ?? null,
    }))
    .sort((a, b) => a.savedAtMs - b.savedAtMs)
}

// ── In-tab acknowledgement registry ─────────────────────────────────────────

const inFlight = new Map()

/**
 * Register the server acknowledgement of a result write. The promise must
 * resolve on acknowledgement and reject on a refusal; the registry never lets
 * a rejection go unhandled.
 */
export function trackResultSync(resultId, ackPromise) {
  if (!resultId || !ackPromise) return
  const entry = { state: 'pending', promise: null }
  entry.promise = Promise.resolve(ackPromise).then(
    () => { entry.state = 'synced'; return true },
    () => { entry.state = 'failed'; return false },
  )
  inFlight.set(resultId, entry)
}

/** 'pending' | 'synced' | 'failed' | 'unknown' (never tracked in this tab). */
export function resultSyncState(resultId) {
  return inFlight.get(resultId)?.state ?? 'unknown'
}

/**
 * Resolves `true` once the server has the result, `false` if it refused it.
 * Null when this tab never wrote it (a reload, or an old result).
 */
export function whenResultSynced(resultId) {
  return inFlight.get(resultId)?.promise ?? null
}

/**
 * Settle with the promise's value, or with `fallback` after `ms` — whichever
 * comes first. A rejection inside the window is passed through.
 */
export function settleWithin(promise, ms, fallback) {
  let timer = null
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms) })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/** Test seam: forget the in-tab registry. */
export function _resetResultSyncRegistry() {
  inFlight.clear()
}
