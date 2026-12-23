/**
 * Each teacher's last-loaded library, kept in memory so coming back to My
 * Library paints at once and refreshes quietly.
 *
 * A document deleted or moved has to be changed here too. Otherwise the next
 * visit paints it back where it was until the live read lands, and for good
 * when that read fails.
 */

const libraries = new Map()

export const getCachedLibrary = (uid) => libraries.get(uid) || null

export function setCachedLibrary(uid, library) { libraries.set(uid, library) }

function patchCachedLibrary(uid, patch) {
  const cached = libraries.get(uid)
  if (!cached) return
  libraries.set(uid, { ...cached, generations: patch(cached.generations), assessments: patch(cached.assessments) })
}

/** Drop a deleted document. */
export function forgetCachedItem(uid, id) {
  patchCachedLibrary(uid, (list) => list.filter((d) => d.id !== id))
}

/** Record the folder a document was moved to. */
export function refileCachedItem(uid, id, library) {
  patchCachedLibrary(uid, (list) => list.map((d) => (d.id === id ? { ...d, library } : d)))
}

const timeOf = (row) => row?.createdAt?.toMillis?.() ?? 0

/**
 * A fresh read is only the newest page. Put back the older documents this
 * session already loaded behind it. A remembered row NEWER than the end of the
 * page is left out: if it still existed the fresh read would have returned it.
 *
 * `hasOlder` says whether the server may hold more than the result: true after
 * a full page, until loading older documents has reached the end.
 */
export function withOlderDocuments(newest, cached, pageSize) {
  if (newest.length < pageSize) return { generations: newest, hasOlder: false }
  const held = new Set(newest.map((d) => d.id))
  const edge = timeOf(newest[newest.length - 1])
  const older = (cached?.generations || []).filter((d) => !held.has(d.id) && timeOf(d) <= edge)
  return {
    generations: [...newest, ...older],
    hasOlder: older.length > 0 ? cached.hasOlder !== false : true,
  }
}

/** Test seam: drop remembered libraries so specs start cold. */
export function resetLibraryCache() { libraries.clear() }
