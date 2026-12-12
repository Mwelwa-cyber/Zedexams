/**
 * Tests for the starting time limit of a past paper's quiz.
 *
 * Run: node src/features/adminPastPapers/lib/paperQuizDuration.test.js
 */

import assert from 'node:assert'
import { paperQuizDuration, QUIZ_DURATION_MAX, QUIZ_DURATION_MIN } from './paperQuizDuration.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

test('a time the admin typed wins', () => {
  assert.strictEqual(
    paperQuizDuration({ grade: '7', subject: 'mathematics', durationMinutes: 75, printedSpec: { durationMinutes: 60 } }),
    75,
  )
})

test('the time printed on the cover is used when none was typed', () => {
  assert.strictEqual(
    paperQuizDuration({ grade: '7', subject: 'mathematics', printedSpec: { durationMinutes: 60 } }),
    60,
  )
})

test('the official ECZ length is used for an unread Grade 7 paper', () => {
  assert.strictEqual(paperQuizDuration({ grade: '7', subject: 'social-studies' }), 75)
  assert.strictEqual(paperQuizDuration({ grade: '7', subject: 'special-paper-1' }), 60)
})

test('no paper fact means no duration, so the editor keeps its default', () => {
  assert.strictEqual(paperQuizDuration({ grade: '12', subject: 'biology' }), null)
  assert.strictEqual(paperQuizDuration({}), null)
  assert.strictEqual(paperQuizDuration(), null)
})

test('the value always fits the quizzes rule (5–180 whole minutes)', () => {
  assert.strictEqual(paperQuizDuration({ durationMinutes: 240 }), QUIZ_DURATION_MAX)
  const tiny = paperQuizDuration({ durationMinutes: 5 })
  assert.ok(tiny >= QUIZ_DURATION_MIN && Number.isInteger(tiny))
})

console.log(`\n${passed} passed`)
