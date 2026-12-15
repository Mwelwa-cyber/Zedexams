/**
 * Hands a just-finished quiz from the runner to the results page in memory.
 *
 * The results page used to rebuild everything from the network: read the
 * result back, then the quiz, then every question — three slow reads on a
 * weak connection, for data the runner had in hand a moment earlier. The
 * runner now leaves that data here under the new result id, and the results
 * page takes it on its first render.
 *
 * In memory only, and taken once: a reload, a shared link or a later visit
 * finds nothing here and reads from Firestore as before. Nothing in it is
 * trusted beyond display — the saved document stays the record.
 */

const handoffs = new Map()
const MAX_KEPT = 5

/**
 * @param {string} resultId
 * @param {{ result: object, quiz: object|null, questionDocs: object[] }} data
 */
export function leaveResultHandoff(resultId, data) {
  if (!resultId || !data?.result) return
  handoffs.set(resultId, data)
  // Never let a long session collect every quiz it has finished.
  while (handoffs.size > MAX_KEPT) handoffs.delete(handoffs.keys().next().value)
}

/** The data the runner left for this result, or null. Does not remove it. */
export function peekResultHandoff(resultId) {
  return handoffs.get(resultId) ?? null
}

/** Test seam. */
export function _clearResultHandoffs() {
  handoffs.clear()
}
