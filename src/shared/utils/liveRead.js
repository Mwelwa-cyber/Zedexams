/**
 * "Nothing there" and "could not look" are different answers.
 *
 * With no connection Firestore does not fail a query: it answers from this
 * device's own copy, which may hold nothing. A page that prints that as an
 * empty list tells an admin nobody is waiting when it never found out.
 *
 * Pure: takes the snapshot, never the SDK, so any layer may use it.
 */

/** True when an EMPTY answer came from the device and not from the server. */
export function isBlindEmpty(snap) {
  const empty = typeof snap?.empty === 'boolean' ? snap.empty : (snap?.docs?.length ?? 0) === 0
  return Boolean(empty && snap?.metadata?.fromCache)
}

/**
 * For a one-time read: `const snap = seenOrThrow(await getDocs(q))`.
 * A live listener asks for `{ includeMetadataChanges: true }` and reads
 * `isBlindEmpty(snap)` instead, so the server's own "empty" still arrives.
 */
export function seenOrThrow(snap) {
  if (isBlindEmpty(snap)) throw new Error('No connection to the server.')
  return snap
}
