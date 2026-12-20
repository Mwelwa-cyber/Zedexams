/**
 * Which of a learner's past-paper quiz attempts count as a RESULT — for the
 * cover's best-score card and the Papers list's "Best 68%" pill.
 *
 * Two kinds of finished exam count:
 *
 *   submitted  handed in, on time or inside the grace window.
 *   expired    the clock ran out before a hand-in reached the server, and the
 *              server MARKED it anyway (a late hand-in, or an exam closed off
 *              when the learner next opened the paper). The learner was shown
 *              "Time is up!" with a score; dropping that score from their
 *              history made the result vanish.
 *
 * An expired attempt counts only once it carries a real marking. Attempts
 * closed off before the server began marking them still hold the placeholder
 * score every attempt starts with (`{right: 0, total, percent: 0}`) and an
 * empty `bySection`; a real marking always has at least one section row, so
 * that is the tell. Practice and abandoned attempts never count.
 *
 * This is the learner's OWN history only. The papers weekly board keeps its
 * own rule (functions/papersLeaderboard), which counts `submitted` alone.
 *
 * Pure: node-tested (test:paper-attempt-history), no Firebase.
 */

/** The statuses a history read asks Firestore for. */
export const HISTORY_STATUSES = Object.freeze(['submitted', 'expired'])

/** Was this attempt marked by the server (rather than closed with no score)? */
function hasRealMarking(attempt) {
  return Array.isArray(attempt?.bySection) && attempt.bySection.length > 0
}

/** Does this attempt count as one of the learner's results? */
export function countsForHistory(attempt) {
  if (!attempt || typeof attempt !== 'object') return false
  if (attempt.mode === 'practice') return false
  if (!Number.isFinite(Number(attempt.score?.percent))) return false
  if (attempt.status === 'submitted') return true
  if (attempt.status === 'expired') return hasRealMarking(attempt)
  return false
}

/** True for a result the clock ended rather than the learner. */
export function ranOutOfTime(attempt) {
  return attempt?.status === 'expired' && countsForHistory(attempt)
}

/**
 * The card's three facts (§1b.4): personal best, how many times they have sat
 * it, and their weakest part.
 *
 * Returns null on a FIRST attempt — "hidden entirely on a first attempt — do
 * not show an empty ring". A ring at 0/60 above the words "best score" is a
 * discouraging thing to put in front of a child who has not started.
 *
 * `attempts` is newest first (the read orders by `startedAtMs` descending).
 */
export function summarizeAttempts(attempts = []) {
  const list = (Array.isArray(attempts) ? attempts : []).filter(countsForHistory)
  if (list.length === 0) return null
  let best = list[0]
  list.forEach((a) => {
    if ((a.score?.percent ?? -1) > (best.score?.percent ?? -1)) best = a
  })
  // The weakest PART, not the weakest topic: the card says "spelling is your
  // weakest part", and a section is the unit a learner recognises from the
  // printed paper. Read from the best attempt rather than pooled across all of
  // them, so the number beside it and the weakness describe one sitting.
  const sections = Array.isArray(best.bySection) ? best.bySection : []
  let weakest = null
  sections.forEach((s) => {
    if (!s?.total) return
    const pct = s.right / s.total
    if (weakest === null || pct < weakest.pct) weakest = { name: s.name, pct }
  })
  return {
    attempts: list.length,
    best: { right: best.score.right ?? 0, total: best.score.total ?? 0, percent: best.score.percent ?? 0 },
    // Only worth naming when it is actually a weakness. A learner who scored
    // 19/20 on their worst section does not have a weakest part, and telling
    // them they do is inventing a problem.
    weakestPart: weakest && weakest.pct < 0.75 ? weakest.name : '',
    lastAttemptId: list[0]?.id || null,
  }
}

/** Newest first by start time, then the first `max`. */
export function newestFirst(rows = [], max = 20) {
  return [...(Array.isArray(rows) ? rows : [])]
    .sort((a, b) => (Number(b?.startedAtMs) || 0) - (Number(a?.startedAtMs) || 0))
    .slice(0, max)
}
