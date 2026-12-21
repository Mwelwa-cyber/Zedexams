// The "you just finished a quiz / carried your streak on" channel.
// Run: npm run test:learner-wins
import assert from 'node:assert/strict'
import { computeLearning } from '../../utils/gamificationCore.js'
import {
  WIN, publishLearnerWin, resetLearnerWins, subscribeLearnerWins, winFromLearning,
} from './learnerWins.js'

let passed = 0
function test(name, fn) {
  resetLearnerWins()
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const finish = (prev, event) =>
  winFromLearning(computeLearning(prev, { todayKey: '2026-12-21', nowMs: 1, ...event }).envelope)
const yesterday = { currentStreak: 4, longestStreak: 4, lastActivityDate: '2026-12-20' }
const today = { currentStreak: 5, longestStreak: 5, lastActivityDate: '2026-12-21' }

test('a finished quiz is a win', () => {
  assert.deepEqual(finish(today, { kind: 'quiz', key: 'quiz:a:2026-12-21' }), { event: WIN.QUIZ, streak: 5 })
  assert.deepEqual(finish(today, { kind: 'daily_quiz', key: 'daily_quiz:2026-12-21' }), { event: WIN.QUIZ, streak: 5 })
})

test('the first quiz ever is a win, and one day is not called a streak', () => {
  assert.deepEqual(finish(null, { kind: 'quiz', key: 'k' }), { event: WIN.QUIZ, streak: 1 })
})

test('a streak carried on is a win whatever carried it', () => {
  for (const kind of ['quiz', 'note', 'game', 'focus', 'daily_quiz']) {
    assert.deepEqual(finish(yesterday, { kind, key: kind }), { event: WIN.STREAK, streak: 5 })
  }
})

test('a note, a game round or a study session later the same day is not one', () => {
  for (const kind of ['note', 'game', 'focus']) assert.equal(finish(today, { kind, key: kind }), null)
})

test('the same quiz recorded twice is one win', () => {
  const key = 'daily_quiz:2026-12-21'
  const again = { ...today, processedAttempts: [{ attemptId: key, xp: 25, recordedAt: 1 }] }
  assert.equal(finish(again, { kind: 'daily_quiz', key }), null)
  assert.equal(winFromLearning(null), null)
})

test('a win published before anyone listens is kept once, newest only', () => {
  publishLearnerWin({ event: WIN.QUIZ })
  publishLearnerWin({ event: WIN.STREAK, streak: 3 })
  const heard = []
  const stop = subscribeLearnerWins((w) => heard.push(w))
  assert.equal(heard.length, 1)
  assert.equal(heard[0].event, WIN.STREAK)
  assert.ok(Number.isFinite(heard[0].at))
  stop()
  const later = []
  subscribeLearnerWins((w) => later.push(w))
  assert.equal(later.length, 0)
  publishLearnerWin(null)
  assert.equal(later.length, 0)
})

console.log(`learner wins: ${passed} checks passed`)
