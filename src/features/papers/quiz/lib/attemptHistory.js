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
 * A named part of the paper, or '' when the paper names none. Marking files a
 * paper with no sections under one stand-in called "The paper", which is not a
 * part a learner can be told about.
 */
export function namedPart(name) {
  const text = typeof name === 'string' ? name.trim() : ''
  return text === 'The paper' ? '' : text
}

/** Does the paper have parts worth comparing with each other? */
export function hasNamedParts(bySection) {
  return Array.isArray(bySection) && bySection.length > 1 && bySection.some((s) => namedPart(s?.name))
}

/**
 * An exam on this paper that is still running, or null: the newest one under
 * way whose clock has not run out.
 */
export function runningExam(rows, nowMs = Date.now()) {
  const live = (Array.isArray(rows) ? rows : [])
    .filter((a) => a?.status === 'in_progress' && a.mode !== 'practice' && Number(a.expiresAtMs) > nowMs)
  const a = newestFirst(live, 1)[0]
  if (!a) return null
  const answeredIds = a.answers && typeof a.answers === 'object' ? Object.keys(a.answers) : []
  return { id: a.id || null, expiresAtMs: Number(a.expiresAtMs), answered: answeredIds.length, answeredIds }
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
  const sections = hasNamedParts(best.bySection) ? best.bySection : []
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
