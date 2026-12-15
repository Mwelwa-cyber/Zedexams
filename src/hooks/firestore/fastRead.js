/**
 * Reads that stop waiting for a slow server when this phone already has the
 * answer.
 *
 * `getDoc` / `getDocs` with the persistent cache (src/firebase/config.js)
 * still go to the server first whenever the SDK believes it is online, and on
 * a weak connection "online" can mean a reply that takes twenty seconds. The
 * learner then waits on a spinner for a quiz they opened yesterday and whose
 * every word is already in IndexedDB.
 *
 * These helpers start the normal read and, if it has not answered within
 * `waitMs`, look in the cache. A usable cached answer is returned at once; an
 * empty cache means there is nothing better to show, so the live read is
 * awaited exactly as before. The live read is never cancelled — when it lands
 * it refreshes the cache for next time. Errors from the live read propagate
 * unchanged, so callers keep their existing error handling.
 *
 * OPT-IN, and only for read-only screens. An editor must not use them: an
 * author who loads a cached copy and saves it back would overwrite newer work.
 */
import { getDoc, getDocs, getDocFromCache, getDocsFromCache } from 'firebase/firestore'
import { settleWithin } from './resultOutbox.js'

/** How long a learner screen waits on the server before using the cache. */
export const SLOW_READ_MS = 4000

const WAITING = Symbol('waiting')

async function preferLiveThenCache(live, fromCache, usable, waitMs) {
  // Attach a handler now so a late rejection after we returned the cached
  // copy is not reported as unhandled.
  live.catch(() => {})
  const early = await settleWithin(live, waitMs, WAITING)
  if (early !== WAITING) return early
  let cached = null
  try {
    cached = await fromCache()
  } catch {
    cached = null // not in the cache: getDocFromCache rejects rather than returning empty
  }
  if (cached && usable(cached)) return cached
  return live
}

/** `getDoc`, but a cached copy is used once the server has taken `waitMs`. */
export function getDocPreferCache(ref, { waitMs = SLOW_READ_MS } = {}) {
  return preferLiveThenCache(
    getDoc(ref),
    () => getDocFromCache(ref),
    (snap) => snap.exists(),
    waitMs,
  )
}

/** `getDocs`, but a non-empty cached result is used once the server has taken `waitMs`. */
export function getDocsPreferCache(q, { waitMs = SLOW_READ_MS } = {}) {
  return preferLiveThenCache(
    getDocs(q),
    () => getDocsFromCache(q),
    (snap) => !snap.empty,
    waitMs,
  )
}
