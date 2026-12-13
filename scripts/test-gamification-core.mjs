/**
 * Node test for the pure gamification core — in particular that
 * computeExamCompletion is idempotent on attemptId, so the transactional
 * wrapper can never double-award XP / streak / examsCompleted.
 *
 * Run: node scripts/test-gamification-core.mjs
 */

import assert from 'node:assert'
import {
  levelFromXp,
  computeStreakAfter,
  xpForAttempt,
  defaultStats,
  computeExamCompletion,
  computeLearningDay,
  displayStreak,
  dayDiff,
  forgivenessAvailable,
} from '../src/utils/gamificationCore.js'

let passed = 0
function ok(name, cond) {
  assert.ok(cond, name)
  passed += 1
  console.log(`  ok  ${name}`)
}

console.log('gamification-core')

// ── levelFromXp sanity ────────────────────────────────────────────────────
ok('level 1 at 0 xp', levelFromXp(0).level === 1)
ok('level 2 at 100 xp', levelFromXp(100).level === 2)
ok('clamps negative xp', levelFromXp(-50).level === 1)

// ── streak maths ──────────────────────────────────────────────────────────
ok('first activity → streak 1', computeStreakAfter(0, null, '2026-07-18') === 1)
ok('same day → unchanged', computeStreakAfter(5, '2026-07-18', '2026-07-18') === 5)
ok('yesterday → +1', computeStreakAfter(5, '2026-07-17', '2026-07-18') === 6)
ok('gap → reset to 1', computeStreakAfter(5, '2026-07-10', '2026-07-18') === 1)

// ── xp is deterministic ───────────────────────────────────────────────────
ok('xp deterministic', xpForAttempt({ percentage: 95, rank: 1, streakAfter: 7, personalBest: true }) ===
  xpForAttempt({ percentage: 95, rank: 1, streakAfter: 7, personalBest: true }))

// ── computeExamCompletion: first record awards, second dedups ─────────────
const attempt = { id: 'attempt-1', percentage: 80, subject: 'Mathematics', attemptDate: '2026-07-18' }

const first = computeExamCompletion(defaultStats(), { attempt, rank: 2, todayKey: '2026-07-18', nowMs: 1000 })
ok('first completion is not deduped', first.deduped === false)
ok('first completion awards xp', first.envelope.xpEarned > 0)
ok('examsCompleted goes 0 → 1', first.next.examsCompleted === 1)
ok('subject attempts goes 0 → 1', first.next.subjectBests.Mathematics.attempts === 1)

// Feed the produced doc back in (simulating the committed transaction state)
// and replay the SAME attempt — this is the concurrent-duplicate scenario.
const replay = computeExamCompletion(first.next, { attempt, rank: 2, todayKey: '2026-07-18', nowMs: 2000 })
ok('replaying the same attempt is deduped', replay.deduped === true)
ok('deduped replay does NOT increment examsCompleted', replay.stats.examsCompleted === 1)
ok('deduped replay does NOT change xp', replay.stats.xp === first.next.xp)

// A DIFFERENT attempt on top of the first must still award (and stack counts).
const second = computeExamCompletion(first.next, {
  attempt: { id: 'attempt-2', percentage: 90, subject: 'Mathematics', attemptDate: '2026-07-18' },
  rank: 1, todayKey: '2026-07-18', nowMs: 3000,
})
ok('a new attempt is not deduped', second.deduped === false)
ok('examsCompleted goes 1 → 2', second.next.examsCompleted === 2)
ok('xp accumulates across distinct attempts', second.next.xp > first.next.xp)

// The 30-entry processedAttempts window is bounded (no unbounded growth).
let stats = defaultStats()
for (let i = 0; i < 40; i++) {
  const r = computeExamCompletion(stats, {
    attempt: { id: `a-${i}`, percentage: 70, subject: 'Science', attemptDate: '2026-07-18' },
    rank: null, todayKey: '2026-07-18', nowMs: 1000 + i,
  })
  stats = r.next
}
ok('processedAttempts stays bounded at 30', stats.processedAttempts.length === 30)
ok('examsCompleted counted all 40 distinct attempts', stats.examsCompleted === 40)

// ── The learning-days streak: one missed day a week is forgiven ──────────
ok('dayDiff counts whole days across a month end', dayDiff('2026-11-29', '2026-12-02') === 3)
ok('dayDiff is null for an unreadable key', dayDiff('yesterday', '2026-12-02') === null)

const day1 = computeLearningDay(null, '2026-12-01')
ok('a first ever day starts the streak at 1', day1.changed && day1.next.currentStreak === 1 && day1.next.longestStreak === 1)
ok('a first day records the date', day1.next.lastActivityDate === '2026-12-01')

const sameDay = computeLearningDay(day1.next, '2026-12-01')
ok('a second finish on the same day changes nothing', sameDay.changed === false && sameDay.next.currentStreak === 1)

const day2 = computeLearningDay(day1.next, '2026-12-02')
ok('the next day adds one', day2.next.currentStreak === 2 && day2.forgiven === false)

// Miss the 3rd, come back on the 4th.
const day4 = computeLearningDay(day2.next, '2026-12-04')
ok('one missed day is forgiven and the streak carries on', day4.next.currentStreak === 3 && day4.forgiven === true)
ok('the forgiven day is the one that was missed', day4.next.streakForgivenOn === '2026-12-03')

// Miss the 5th too, back on the 6th: forgiveness was used three days ago.
const day6 = computeLearningDay(day4.next, '2026-12-06')
ok('a second missed day in the same week restarts at 1', day6.next.currentStreak === 1 && day6.forgiven === false)
ok('the best streak is kept through a restart', day6.next.longestStreak === 3)
ok('a restart does not move the forgiven date', day6.next.streakForgivenOn === '2026-12-03')

// Seven days after the forgiven day, a miss is forgiven again.
const later = computeLearningDay(
  { currentStreak: 5, longestStreak: 5, lastActivityDate: '2026-12-08', streakForgivenOn: '2026-12-03' },
  '2026-12-10',
)
ok('forgiveness is back seven days after it was used', later.forgiven === true && later.next.currentStreak === 6)
ok('forgivenessAvailable: six days is too soon, seven is enough',
  forgivenessAvailable('2026-12-03', '2026-12-09') === false && forgivenessAvailable('2026-12-03', '2026-12-10') === true)

const twoMissed = computeLearningDay({ currentStreak: 9, longestStreak: 9, lastActivityDate: '2026-12-01' }, '2026-12-04')
ok('two missed days restart at 1 even with forgiveness unused', twoMissed.next.currentStreak === 1 && twoMissed.forgiven === false)
ok('two missed days keep the best streak', twoMissed.next.longestStreak === 9)

const frozen = computeLearningDay({ currentStreak: 9, longestStreak: 12, lastActivityDate: '2026-08-14' }, '2026-12-13')
ok('a streak frozen since August restarts at 1 and keeps its best', frozen.next.currentStreak === 1 && frozen.next.longestStreak === 12)

const ahead = computeLearningDay({ currentStreak: 4, longestStreak: 4, lastActivityDate: '2026-12-20' }, '2026-12-13')
ok('a stored date ahead of today is left alone', ahead.changed === false && ahead.next.currentStreak === 4)

const zeroGap = computeLearningDay({ currentStreak: 0, longestStreak: 3, lastActivityDate: '2026-12-11' }, '2026-12-13')
ok('a zero streak is never "forgiven" into 1 with a used allowance', zeroGap.forgiven === false && zeroGap.next.currentStreak === 1 && zeroGap.next.streakForgivenOn == null)

const seventh = computeLearningDay({ currentStreak: 6, longestStreak: 6, lastActivityDate: '2026-12-12' }, '2026-12-13')
ok('reaching day 7 reports the milestone', seventh.milestone === 7)

// What the screens show.
const alive = { currentStreak: 5, longestStreak: 5, lastActivityDate: '2026-12-12', streakForgivenOn: null }
ok('display: counted today shows the count', displayStreak({ ...alive, lastActivityDate: '2026-12-13' }, '2026-12-13').count === 5)
ok('display: active yesterday still shows, and today is to play for',
  displayStreak(alive, '2026-12-13').count === 5 && displayStreak(alive, '2026-12-13').keepToday === true)
ok('display: one missed day still shows while forgiveness is available',
  displayStreak(alive, '2026-12-14').count === 5 && displayStreak(alive, '2026-12-14').usingForgiveness === true)
ok('display: one missed day reads 0 once forgiveness is used up',
  displayStreak({ ...alive, streakForgivenOn: '2026-12-10' }, '2026-12-14').count === 0)
ok('display: two missed days read 0', displayStreak(alive, '2026-12-15').count === 0)
ok('display: a streak frozen since August reads 0',
  displayStreak({ currentStreak: 9, lastActivityDate: '2026-08-14' }, '2026-12-13').count === 0)
ok('display: no stats reads 0', displayStreak(null, '2026-12-13').count === 0)
ok('display agrees with the write: whatever shows carries on when the learner plays', (() => {
  for (const today of ['2026-12-13', '2026-12-14', '2026-12-15']) {
    for (const forgivenOn of [null, '2026-12-10', '2026-12-01']) {
      const st = { ...alive, streakForgivenOn: forgivenOn }
      const shown = displayStreak(st, today).count
      const after = computeLearningDay(st, today).next.currentStreak
      if (shown > 0 && after !== shown + 1) return false
      if (shown === 0 && after !== 1) return false
    }
  }
  return true
})())

console.log(`\ngamification-core: ${passed} assertions passed`)
