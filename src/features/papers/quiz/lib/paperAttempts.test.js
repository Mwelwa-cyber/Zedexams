/**
 * src/features/papers/quiz/lib/paperAttempts.test.js → test:paper-attempts
 *
 * Plain node. Two things a learner loses silently when they go wrong:
 *
 *   • which attempts count as a RESULT (attemptHistory.js) — a marked exam the
 *     clock ended has to stay in the best score; a closed-off one with no
 *     marking, a practice run and a walk-out never do.
 *   • the answers shown on a resume (attemptResume.js) — a tap the device
 *     saved but the server never got must survive a reload, and a device copy
 *     from another attempt must never leak into a new one.
 */
import assert from 'node:assert/strict'

import {
  HISTORY_STATUSES, countsForHistory, newestFirst, ranOutOfTime, summarizeAttempts,
} from './attemptHistory.js'
import { cleanAnswers, deviceCopyBelongs, mergeResumedAnswers } from './attemptResume.js'

let failures = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failures += 1
    console.error(`  ✗ ${name}\n    ${err.message}`)
  }
}

const SECTIONS = [{ name: 'Grammar', right: 3, total: 5 }]
const submitted = { id: 's1', mode: 'exam', status: 'submitted', startedAtMs: 10, score: { right: 30, total: 50, percent: 60 }, bySection: SECTIONS }
const lateMarked = { id: 'e1', mode: 'exam', status: 'expired', startedAtMs: 20, score: { right: 40, total: 50, percent: 80 }, bySection: SECTIONS }
// Closed off before the server marked such attempts: the placeholder score
// every attempt starts with, and no section rows.
const closedUnmarked = { id: 'e0', mode: 'exam', status: 'expired', startedAtMs: 30, score: { right: 0, total: 50, percent: 0 }, bySection: [] }
const abandoned = { id: 'a1', mode: 'exam', status: 'abandoned', startedAtMs: 40, score: null }
const practice = { id: 'p1', mode: 'practice', status: 'submitted', startedAtMs: 50, score: { right: 50, total: 50, percent: 100 }, bySection: SECTIONS }

console.log('which attempts count as a result')

test('history reads both finished statuses', () => {
  assert.deepEqual([...HISTORY_STATUSES], ['submitted', 'expired'])
})

test('a marked exam the clock ended counts; an unmarked one does not', () => {
  assert.equal(countsForHistory(submitted), true)
  assert.equal(countsForHistory(lateMarked), true)
  assert.equal(ranOutOfTime(lateMarked), true)
  assert.equal(ranOutOfTime(submitted), false)
  assert.equal(countsForHistory(closedUnmarked), false, 'a placeholder 0% is not a result')
  assert.equal(countsForHistory(abandoned), false)
  assert.equal(countsForHistory(practice), false, 'practice is never recorded')
  assert.equal(countsForHistory(null), false)
  assert.equal(countsForHistory({ status: 'submitted', mode: 'exam' }), false, 'no score, nothing to show')
})

test('the best-score card includes a late exam and ignores what does not count', () => {
  const card = summarizeAttempts([closedUnmarked, lateMarked, submitted, abandoned, practice])
  assert.equal(card.attempts, 2)
  assert.deepEqual(card.best, { right: 40, total: 50, percent: 80 })
  assert.equal(card.weakestPart, 'Grammar')
  assert.equal(card.lastAttemptId, 'e1')
  assert.equal(summarizeAttempts([closedUnmarked, abandoned]), null, 'hidden on a first attempt')
  assert.equal(summarizeAttempts([]), null)
})

test('two reads merge newest first and stay bounded', () => {
  const rows = newestFirst([submitted, lateMarked, { ...submitted, id: 's2', startedAtMs: 99 }], 2)
  assert.deepEqual(rows.map((r) => r.id), ['s2', 'e1'])
})

console.log('\nanswers on a resume')

test('a tap the server never got is kept, and sent so the server catches up', () => {
  const out = mergeResumedAnswers({
    serverAnswers: { q1: 0, q2: 1 },
    serverUpdatedAtMs: 1_000,
    local: { attemptId: 'a1', mode: 'exam', answers: { q1: 0, q2: 1, q3: 2 }, savedAtMs: 2_000 },
    attemptId: 'a1',
    mode: 'exam',
  })
  assert.deepEqual(out.answers, { q1: 0, q2: 1, q3: 2 })
  assert.deepEqual(out.toPatch, { q3: 2 })
})

test('the newer copy wins a disagreement, measured on the server clock', () => {
  const base = { serverAnswers: { q1: 3 }, attemptId: 'a1', mode: 'exam' }
  const local = { attemptId: 'a1', mode: 'exam', answers: { q1: 1 }, savedAtMs: 5_000 }
  // Device clock 10s slow: its 5_000 is the server's 15_000, after the server's 12_000.
  assert.equal(mergeResumedAnswers({ ...base, local, serverUpdatedAtMs: 12_000, clockOffsetMs: 10_000 }).answers.q1, 1)
  // Same device copy, no skew: the server's later change wins.
  const older = mergeResumedAnswers({ ...base, local, serverUpdatedAtMs: 12_000, clockOffsetMs: 0 })
  assert.equal(older.answers.q1, 3)
  assert.deepEqual(older.toPatch, {})
  // A device copy with no time (an older app build) never overrides the server…
  assert.equal(mergeResumedAnswers({ ...base, local: { ...local, savedAtMs: undefined }, serverUpdatedAtMs: 12_000 }).answers.q1, 3)
  // …and nothing patched yet means the device is ahead.
  assert.equal(mergeResumedAnswers({ ...base, local, serverUpdatedAtMs: null }).answers.q1, 1)
})

test('a device copy from another attempt is never written into this one', () => {
  const out = mergeResumedAnswers({
    serverAnswers: {},
    local: { attemptId: 'old-submitted', mode: 'exam', answers: { q1: 2 }, savedAtMs: 9e12 },
    attemptId: 'new',
    mode: 'exam',
  })
  assert.deepEqual(out.answers, {})
  assert.deepEqual(out.toPatch, {})
  assert.equal(deviceCopyBelongs({ attemptId: null, mode: 'exam' }, { attemptId: 'x', mode: 'exam' }), false)
})

test('an offline practice run carries into the practice run the server opens', () => {
  const out = mergeResumedAnswers({
    serverAnswers: {},
    local: { attemptId: null, mode: 'practice', answers: { q1: 0, q2: 1 } },
    attemptId: 'p-new',
    mode: 'practice',
  })
  assert.deepEqual(out.answers, { q1: 0, q2: 1 })
  assert.deepEqual(out.toPatch, { q1: 0, q2: 1 })
  // …but never into an exam.
  assert.equal(deviceCopyBelongs({ attemptId: null, mode: 'practice' }, { attemptId: 'e', mode: 'exam' }), false)
})

test('junk in either copy is dropped', () => {
  assert.deepEqual(cleanAnswers({ a: 1, b: '2', c: -1, d: null, e: 1.5 }), { a: 1 })
  assert.deepEqual(cleanAnswers(null), {})
})

if (failures) {
  console.error(`paper attempts — ${failures} failed`)
  process.exit(1)
}
console.log('paper attempts — all passed')
