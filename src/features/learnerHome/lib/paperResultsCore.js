/**
 * paperResultsCore: a learner's marked past-paper exams, in the shape of the
 * quiz results Home already folds.
 *
 * A past paper sat as an exam is marked by the server into
 * `paperQuizAttempts`, never into `results`, so Home and My progress did not
 * know about it. Each attempt that counts becomes one row here, joined to the
 * learner's results where work is counted (days studied, Today's plan, scores,
 * topics) and NOT where subject percentages are: those keep the meaning they
 * have, notes read and quizzes passed.
 *
 * `topicScores` and `subject` are on the attempt only once the server stores
 * them. Without them the exam still counts as a paper with a score, and adds
 * nothing to any topic. `quizId` is null on purpose: a paper's quiz does not
 * open in the ordinary quiz runner, so it must never be offered as a retake.
 *
 * Pure. Run: npm run test:learner-home
 */

/**
 * Does this attempt count as one of the learner's results? The same answer as
 * `countsForHistory` in features/papers/quiz/lib/attemptHistory.js, which the
 * Papers list uses and this feature may not import; the test compares the two.
 */
export function isMarkedExam(attempt) {
  if (!attempt || typeof attempt !== 'object') return false
  if (attempt.mode === 'practice') return false
  if (!Number.isFinite(Number(attempt.score?.percent))) return false
  if (attempt.status === 'submitted') return true
  return attempt.status === 'expired' && Array.isArray(attempt.bySection) && attempt.bySection.length > 0
}

/**
 * When the learner sat the exam. The server closes a timed-out exam only when
 * they next open that paper, which can be weeks later, so such an exam is dated
 * by the end of its own clock.
 */
function satAt(a) {
  const closed = Number(a.submittedAtMs) || Number(a.startedAtMs) || null
  const clockEnd = Number(a.expiresAtMs)
  return a.status === 'expired' && closed && clockEnd > 0 ? Math.min(closed, clockEnd) : closed
}

/** An exam that was opened and left: the clock ended it with nothing answered. */
function leftBlank(a) {
  return a.status === 'expired' && a.answers != null && typeof a.answers === 'object'
    && Object.keys(a.answers).length === 0
}

/** Attempts → result rows, one per attempt id, newest first. */
export function paperAttemptResults(attempts) {
  const seen = new Set()
  const out = []
  for (const a of Array.isArray(attempts) ? attempts : []) {
    if (!isMarkedExam(a) || leftBlank(a) || !a.id || seen.has(a.id)) continue
    seen.add(a.id)
    out.push({
      id: a.id,
      quizId: null,
      paperId: a.paperId || null,
      quizType: 'past_paper',
      quizTitle: a.paperTitle || 'Past paper',
      subject: a.subject || null,
      grade: a.grade ?? null,
      percentage: Number(a.score.percent),
      completedAt: satAt(a),
      topicScores: a.topicScores && typeof a.topicScores === 'object' ? a.topicScores : null,
      paperIsOfficial: a.paperIsOfficial,
      paperSource: a.paperSource,
    })
  }
  return out.sort((x, y) => (y.completedAt || 0) - (x.completedAt || 0))
}
