/**
 * Can a learner start this paper's quiz from the paper page RIGHT NOW?
 *
 * `paperQuizIsAttached` (src/utils/pastPaperQuizStatus.js) answers from the
 * PAPER alone: it has a quiz id and is not marked pending. That is not the same
 * question. A quiz can be attached and still unreadable — switched off while
 * it is checked (`isPublished` or `publicAccess` false), deleted, or empty —
 * and the paper page used to show "Quiz Available", a dash for the question
 * count and three start buttons for exactly that quiz, every one of which led
 * to "Quiz not available" (Grade 7 Social Studies 2018, 2026-12-20).
 *
 * So the page reads the quiz document once (it already did, for the question
 * count) and this module turns the paper and that one read into a state. It
 * fails safe: the start button is shown only for READY, never while the read
 * is in flight and never when the read failed. The read is made as the person
 * looking at the page, so it gets the same answer the quiz page will.
 *
 * Pure: no Firebase, no React. `test:paper-quiz-ready` runs it under node.
 */

export const PAPER_QUIZ_STATE = Object.freeze({
  /** The paper has no quiz yet (the Studio's Quiz step was skipped). */
  PENDING: 'pending',
  /** The quiz document is being read. No start button yet. */
  CHECKING: 'checking',
  /** The quiz can be opened by this visitor. */
  READY: 'ready',
  /** Attached, but switched off, missing or empty for this visitor. */
  OFF: 'off',
  /** The read failed (offline, a network blip). We do not know. */
  UNKNOWN: 'unknown',
})

/** Outcomes of the one quiz-document read (see services/paperQuizCheck.js). */
export const QUIZ_CHECK = Object.freeze({
  OK: 'ok',
  UNAVAILABLE: 'unavailable',
  FAILED: 'failed',
})

/**
 * @param {object} args
 * @param {boolean} args.attached   paperQuizIsAttached(paper)
 * @param {object|null} args.check  `{ outcome, isPublished, questionCount }`,
 *                                  or null while the read has not settled
 */
export function resolvePaperQuizState({ attached, check } = {}) {
  if (!attached) return PAPER_QUIZ_STATE.PENDING
  if (!check || typeof check !== 'object') return PAPER_QUIZ_STATE.CHECKING
  if (check.outcome === QUIZ_CHECK.FAILED) return PAPER_QUIZ_STATE.UNKNOWN
  if (check.outcome !== QUIZ_CHECK.OK) return PAPER_QUIZ_STATE.OFF
  // An admin can read an unpublished quiz; a learner cannot open it. The page
  // shows the admin what a learner sees.
  if (check.isPublished !== true) return PAPER_QUIZ_STATE.OFF
  // Zero questions is a quiz with nothing to sit. A missing count is not zero:
  // older quizzes never stored one.
  if (check.questionCount === 0) return PAPER_QUIZ_STATE.OFF
  return PAPER_QUIZ_STATE.READY
}

/** True only when a start button may be drawn. */
export function mayStartPaperQuiz(state) {
  return state === PAPER_QUIZ_STATE.READY
}

/** The words the quiz card shows for each state that has no start button. */
export const PAPER_QUIZ_STATE_COPY = Object.freeze({
  [PAPER_QUIZ_STATE.CHECKING]: {
    heading: 'Checking the quiz…',
    body: 'This takes a moment.',
  },
  [PAPER_QUIZ_STATE.OFF]: {
    heading: 'Quiz not available yet',
    body: 'The quiz for this paper is being checked. You can still read the paper.',
  },
  [PAPER_QUIZ_STATE.UNKNOWN]: {
    heading: "Couldn't check the quiz",
    body: 'Check your connection and try again.',
  },
})

/**
 * The paper's time, as words a learner reads, from `resolveExamSpec`'s answer.
 * "about" whenever the minutes are not the paper's own — the same rule as the
 * quiz cover (functions/shared/paperQuiz/examSpec.js).
 */
export function paperTimeLabel(spec) {
  const minutes = Number(spec?.durationMinutes)
  if (!Number.isFinite(minutes) || minutes <= 0) return ''
  return spec.exact ? `${minutes} min` : `about ${minutes} min`
}
