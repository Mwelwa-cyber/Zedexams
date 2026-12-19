/**
 * How the Quiz Editor and Create quiz classify a quiz as it is published or
 * taken back to draft.
 *
 * Run: node src/utils/quizClassification.test.js
 */

import assert from 'node:assert/strict'
import {
  classifyOnPublish,
  classifyOnUnpublish,
  createQuizAssignment,
  EXAM_ONLY_QUESTION_THRESHOLD,
  PAST_PAPER_QUIZ_TYPE,
} from './quizClassification.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const LONG = EXAM_ONLY_QUESTION_THRESHOLD
const SHORT = EXAM_ONLY_QUESTION_THRESHOLD - 1

test('a short unclassified quiz joins the practice library', () => {
  assert.deepEqual(
    classifyOnPublish({ currentQuizType: undefined, examOnly: undefined, questionCount: SHORT }),
    { examOnly: false, quizType: 'practice', isDailyExam: false, dailyExamDate: null },
  )
})

test('a long unclassified quiz becomes exam-only', () => {
  assert.deepEqual(
    classifyOnPublish({ currentQuizType: null, examOnly: undefined, questionCount: LONG }),
    { examOnly: true, quizType: null, isDailyExam: false, dailyExamDate: null },
  )
})

test('a practice quiz that grew past the threshold is re-classified', () => {
  assert.equal(
    classifyOnPublish({ currentQuizType: 'practice', examOnly: undefined, questionCount: LONG }).quizType,
    null,
  )
})

test('a pinned Daily Exam keeps its pin', () => {
  assert.deepEqual(
    classifyOnPublish({ currentQuizType: 'daily_exam', examOnly: true, questionCount: LONG }),
    { quizType: 'daily_exam' },
  )
})

test('a past paper\'s quiz stays a past paper\'s quiz, long or short', () => {
  for (const questionCount of [LONG, SHORT, 0]) {
    assert.deepEqual(
      classifyOnPublish({ currentQuizType: PAST_PAPER_QUIZ_TYPE, examOnly: undefined, questionCount }),
      { quizType: 'past_paper' },
      `${questionCount} questions`,
    )
  }
})

test('the Past Paper Studio\'s type is the string learner results look for', () => {
  // useLearnerDashboard counts a result as a paper attempt on this exact value.
  assert.equal(PAST_PAPER_QUIZ_TYPE, 'past_paper')
})

test('saving a practice quiz as draft clears its assignment', () => {
  assert.deepEqual(
    classifyOnUnpublish({ currentQuizType: 'practice' }),
    { quizType: null, isDailyExam: false, dailyExamDate: null },
  )
})

test('unpublishing a Daily Exam clears the pin', () => {
  assert.deepEqual(
    classifyOnUnpublish({ currentQuizType: 'daily_exam' }),
    { quizType: null, isDailyExam: false, dailyExamDate: null },
  )
})

test('saving a past paper\'s quiz as draft keeps its type', () => {
  assert.deepEqual(
    classifyOnUnpublish({ currentQuizType: 'past_paper' }),
    { quizType: 'past_paper', isDailyExam: false, dailyExamDate: null },
  )
})

test('an unclassified quiz saved as draft stays unclassified', () => {
  assert.equal(classifyOnUnpublish({ currentQuizType: undefined }).quizType, null)
})

test('a new quiz published from Create quiz is classified by length', () => {
  assert.equal(createQuizAssignment({ publish: true, questionCount: SHORT }).quizType, 'practice')
  assert.equal(createQuizAssignment({ publish: true, questionCount: LONG }).quizType, null)
  assert.deepEqual(createQuizAssignment({ publish: false, questionCount: SHORT }), {})
})

console.log(`\n${passed} passed`)
