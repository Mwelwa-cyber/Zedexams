/**
 * test:paper-quiz-ready — the paper page shows a start button only for a quiz
 * this visitor can actually open.
 */
import assert from 'node:assert/strict'
import {
  PAPER_QUIZ_STATE, PAPER_QUIZ_STATE_COPY, QUIZ_CHECK,
  mayStartPaperQuiz, paperTimeLabel, resolvePaperQuizState,
} from './paperQuizReady.js'
import { resolveExamSpec } from '../../../../functions/shared/paperQuiz/examSpec.js'

let passed = 0
function t(name, fn) { fn(); passed += 1 }

const ok = (extra = {}) => ({ outcome: QUIZ_CHECK.OK, isPublished: true, questionCount: 50, ...extra })

t('no quiz attached is pending, whatever the read says', () => {
  assert.equal(resolvePaperQuizState({ attached: false, check: ok() }), PAPER_QUIZ_STATE.PENDING)
  assert.equal(resolvePaperQuizState({ attached: false, check: null }), PAPER_QUIZ_STATE.PENDING)
})

t('attached but not yet read is checking, and shows no start button', () => {
  const s = resolvePaperQuizState({ attached: true, check: null })
  assert.equal(s, PAPER_QUIZ_STATE.CHECKING)
  assert.equal(mayStartPaperQuiz(s), false)
})

t('a readable, published quiz with questions is ready', () => {
  const s = resolvePaperQuizState({ attached: true, check: ok() })
  assert.equal(s, PAPER_QUIZ_STATE.READY)
  assert.equal(mayStartPaperQuiz(s), true)
})

t('an older quiz with no stored count is still ready', () => {
  assert.equal(resolvePaperQuizState({ attached: true, check: ok({ questionCount: null }) }), PAPER_QUIZ_STATE.READY)
})

t('a refused or missing quiz (switched off) is off — the Social Studies 2018 case', () => {
  const s = resolvePaperQuizState({ attached: true, check: { outcome: QUIZ_CHECK.UNAVAILABLE } })
  assert.equal(s, PAPER_QUIZ_STATE.OFF)
  assert.equal(mayStartPaperQuiz(s), false)
})

t('an unpublished quiz an admin can read is off, as a learner sees it', () => {
  assert.equal(resolvePaperQuizState({ attached: true, check: ok({ isPublished: false }) }), PAPER_QUIZ_STATE.OFF)
})

t('a quiz with zero questions is off', () => {
  assert.equal(resolvePaperQuizState({ attached: true, check: ok({ questionCount: 0 }) }), PAPER_QUIZ_STATE.OFF)
})

t('a failed read is unknown, not ready and not off', () => {
  const s = resolvePaperQuizState({ attached: true, check: { outcome: QUIZ_CHECK.FAILED } })
  assert.equal(s, PAPER_QUIZ_STATE.UNKNOWN)
  assert.equal(mayStartPaperQuiz(s), false)
})

t('an unrecognised outcome fails safe', () => {
  assert.equal(resolvePaperQuizState({ attached: true, check: { outcome: 'weird' } }), PAPER_QUIZ_STATE.OFF)
})

t('every state without a start button has words', () => {
  for (const s of [PAPER_QUIZ_STATE.CHECKING, PAPER_QUIZ_STATE.OFF, PAPER_QUIZ_STATE.UNKNOWN]) {
    assert.ok(PAPER_QUIZ_STATE_COPY[s]?.heading, s)
    assert.ok(PAPER_QUIZ_STATE_COPY[s]?.body, s)
  }
  // The off copy must never claim the quiz is ready or invite a start.
  assert.doesNotMatch(PAPER_QUIZ_STATE_COPY[PAPER_QUIZ_STATE.OFF].heading, /available$/i)
})

t('the time label says "about" exactly when the shared resolver is not exact', () => {
  // A paper with its own recorded time: exact.
  const recorded = resolveExamSpec({ paper: { grade: 7, subject: 'social-studies', durationMinutes: 60 } })
  assert.equal(paperTimeLabel(recorded), '60 min')
  // Nothing recorded: the ECZ length for the subject, which is "about".
  const official = resolveExamSpec({ paper: { grade: 7, subject: 'social-studies' } })
  assert.equal(paperTimeLabel(official), 'about 75 min')
  // Grade 7 Mathematics falls to the ECZ 90 minutes, not the 90 default.
  const maths = resolveExamSpec({ paper: { grade: 7, subject: 'mathematics' } })
  assert.equal(maths.durationSource, 'official')
  assert.equal(paperTimeLabel(maths), 'about 90 min')
  assert.equal(paperTimeLabel(null), '')
})

console.log(`paper quiz ready: ${passed} checks passed`)
