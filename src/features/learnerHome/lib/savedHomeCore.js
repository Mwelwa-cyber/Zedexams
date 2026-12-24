/**
 * savedHomeCore: when Home may open from the copy already on this phone, and
 * what happens to that copy when the live answer arrives.
 *
 * Home needs five reads and used to draw nothing until the slowest of them
 * came back. On a weak connection that is a long look at grey boxes for a page
 * the learner had open an hour ago, and whose every document is still in
 * Firestore's on-device cache. So Home reads the cache first, draws, and lets
 * the live answer replace it.
 *
 * The catch is that a cached QUERY answers with whatever matching documents
 * happen to be on the phone. A learner who only ever opened one shared note
 * would be told their grade has one note. So a full live load leaves a marker
 * saying how much there was, per account and grade, and the cache is only
 * trusted when it still holds at least that much. No marker, no saved copy:
 * the page waits for the network exactly as before.
 *
 * Nothing here writes to the server.
 *
 * Pure. Run: npm run test:saved-home
 */

export const savedHomeKey = (uid, grade) => `lhx:home-saved:${uid}:${grade}`

const count = (list) => (Array.isArray(list) ? list.length : 0)

/**
 * What to remember about a live load, or null when it was not a full one: a
 * read failed, or Firestore gave up on the network and answered from the cache.
 * `getQuizzes` answers a failure with an empty list, so no quizzes counts as
 * not knowing.
 */
export function savedHomeMarker(live) {
  if (!live || !live.fromServer || !live.statsRead) return null
  if (!Array.isArray(live.materials) || !Array.isArray(live.noteProgress) || !count(live.quizzes)) return null
  return {
    materials: count(live.materials),
    quizzes: count(live.quizzes),
    noteProgress: count(live.noteProgress),
    results: count(live.results),
    stats: Boolean(live.stats),
  }
}

/** Does the cache still hold everything the last full load had? */
export function savedHomeUsable(marker, saved) {
  if (!marker || !saved) return false
  for (const key of ['materials', 'quizzes', 'noteProgress', 'results']) {
    const had = Number(marker[key])
    if (!Number.isFinite(had) || count(saved[key]) < had) return false
  }
  return !marker.stats || Boolean(saved.stats)
}

/**
 * The live answer, with the saved copy standing in for any read that failed.
 * Without this a page already showing real progress would be redrawn empty
 * when the connection drops half way.
 *
 * `kept` is true while the page still rests on the saved copy: the material
 * could not be read, or came from the cache because there was no network.
 */
export function mergeLiveOverSaved(live, saved) {
  if (!saved) return { inputs: live, kept: false }
  return {
    inputs: {
      ...live,
      results: count(live.results) ? live.results : saved.results,
      noteProgress: live.noteProgress ?? saved.noteProgress,
      materials: live.materials ?? saved.materials,
      quizzes: count(live.quizzes) ? live.quizzes : saved.quizzes,
      stats: live.statsRead ? live.stats : saved.stats,
      statsRead: Boolean(live.statsRead || saved.statsRead),
      attempts: live.attempts ?? saved.attempts ?? null,
    },
    kept: !live.fromServer,
  }
}
