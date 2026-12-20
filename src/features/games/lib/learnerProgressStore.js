/**
 * Where a game's on-device progress lives: one record per LEARNER on this
 * device, not one per device.
 *
 * Number Path and Fraction Ladder keep their path progress in localStorage,
 * and that record also decides which plays count for the leaderboard — the
 * first play of a level or stage counts, a replay is practice for stars
 * (owner decision, 2026-12-19). A record shared by the whole device meant a
 * second learner on the same phone found every level the first one had
 * finished already "played", and could never earn points on it.
 *
 *   Signed out → the game's original key, exactly as before.
 *   Signed in  → `${baseKey}:learner:${uid}`.
 *
 * The first learner to open the game signed in on a device takes over what
 * the original key held — stars, unlocked levels, a half-finished stage — so
 * nobody who updates the app opens it to an empty path. The original key is
 * left as it was (it stays the signed-out record), and a marker stops the
 * NEXT learner on the device inheriting the same copy. Which plays were
 * saved for points is never carried over: the original key cannot say whose
 * they were, or whether they were saved at all.
 *
 * `store` is `{ read(key) → value|null, write?(key, value) }`. Leave `write`
 * out for a read-only look (the games hub's level label), which never moves
 * anything. No React, no DOM — the node tests drive it with a plain Map.
 */

export function learnerProgressKey(baseKey, uid) {
  return uid ? `${baseKey}:learner:${uid}` : baseKey
}

function movedToKey(baseKey) {
  return `${baseKey}:moved-to`
}

/** What the original record becomes for the learner taking it over: no claims. */
function carried(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return record
  return { ...record, claimed: [] }
}

/**
 * The stored progress for this learner, or null when they have none yet.
 * Pass it through the game's own normaliser.
 */
export function readLearnerProgress(store, baseKey, uid) {
  if (!uid) return store.read(baseKey) ?? null
  const key = learnerProgressKey(baseKey, uid)
  const own = store.read(key)
  if (own != null) return own

  const movedTo = store.read(movedToKey(baseKey))
  if (movedTo != null && movedTo !== uid) return null
  const before = store.read(baseKey)
  if (before == null) return null

  const record = carried(before)
  if (typeof store.write === 'function') {
    store.write(key, record)
    store.write(movedToKey(baseKey), uid)
  }
  return record
}
