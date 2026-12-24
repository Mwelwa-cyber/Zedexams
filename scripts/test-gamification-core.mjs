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
  xpForLearning,
  computeLearning,
  learningMoment,
  XP_DAILY_CAP,
  XP_KEYS_KEPT,
  LEARNING_KINDS,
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

// ── XP for learning ─────────────────────────────────────────────────
ok('xp: a note is 20, a game round 8', xpForLearning({ kind: 'note' }) === 20 && xpForLearning({ kind: 'game' }) === 8)
ok('xp: a quiz pays for the score', xpForLearning({ kind: 'quiz', percentage: 50 }) === 15
  && xpForLearning({ kind: 'quiz', percentage: 60 }) === 21
  && xpForLearning({ kind: 'quiz', percentage: 80 }) === 27
  && xpForLearning({ kind: 'quiz', percentage: 95 }) === 35)
ok('xp: a Focus room study session is 15, with no score bonus', xpForLearning({ kind: 'focus' }) === 15
  && xpForLearning({ kind: 'focus', percentage: 100 }) === 15)
ok('learning: focus is a learning kind', LEARNING_KINDS.includes('focus'))
ok('learning: the same focus session is paid once', (() => {
  const a = computeLearning(null, { kind: 'focus', key: 'focus:fabc123:2026-12-13', todayKey: '2026-12-13' })
  const b = computeLearning(a.next, { kind: 'focus', key: 'focus:fabc123:2026-12-13', todayKey: '2026-12-13' })
  return a.envelope.xpEarned === 25 && b.envelope.xpEarned === 0 && b.envelope.repeat === true
})())
ok('xp: a note ignores a percentage', xpForLearning({ kind: 'note', percentage: 100 }) === 20)
ok('xp: the first thing of the day adds 10, 15 from a 7-day streak',
  xpForLearning({ kind: 'note', firstOfDay: true, streak: 2 }) === 30
  && xpForLearning({ kind: 'note', firstOfDay: true, streak: 7 }) === 35)
ok('xp: an unknown kind earns nothing', xpForLearning({ kind: 'cheat' }) === 0)

const T = '2026-12-13'
const l1 = computeLearning(null, { kind: 'quiz', key: 'quiz:q1:' + T, percentage: 92, todayKey: T, nowMs: 5 })
ok('learning: a first quiz starts the streak and pays base + score + first-of-day',
  l1.changed && l1.envelope.xpEarned === 45 && l1.envelope.firstOfDay && l1.next.currentStreak === 1
  && l1.next.xp === 45 && l1.next.level === 1 && l1.next.xpDay === T && l1.next.xpToday === 45
  && l1.next.processedAttempts.length === 1 && l1.next.processedAttempts[0].attemptId === 'quiz:q1:' + T)

const l2 = computeLearning(l1.next, { kind: 'quiz', key: 'quiz:q1:' + T, percentage: 100, todayKey: T })
ok('learning: the same quiz on the same day is paid once',
  l2.changed === false && l2.envelope.xpEarned === 0 && l2.envelope.repeat === true)

const l3 = computeLearning(l1.next, { kind: 'note', key: 'note:n1', todayKey: T })
ok('learning: a second activity the same day earns XP with no first-of-day bonus and leaves the streak',
  l3.changed && l3.envelope.xpEarned === 20 && l3.envelope.firstOfDay === false
  && l3.next.currentStreak === 1 && l3.next.xp === 65 && l3.next.xpToday === 65)
ok('learning: crossing 100 XP reports the new level', (() => {
  const r = computeLearning({ ...l3.next, xp: 95, xpToday: 65 }, { kind: 'note', key: 'note:n2', todayKey: T })
  return r.envelope.leveledUp && r.envelope.level.level === 2 && r.next.level === 2
})())

const nearCap = { ...l1.next, xpToday: 140, xp: 500 }
const l4 = computeLearning(nearCap, { kind: 'note', key: 'note:n3', todayKey: T })
ok('learning: the daily cap trims the award', l4.envelope.xpEarned === 10 && l4.envelope.capped && l4.next.xpToday === XP_DAILY_CAP && l4.next.xp === 510)
const l5 = computeLearning(l4.next, { kind: 'note', key: 'note:n4', todayKey: T })
ok('learning: at the cap nothing is earned and nothing is written',
  l5.envelope.xpEarned === 0 && l5.envelope.capped && l5.changed === false)
const l6 = computeLearning(l4.next, { kind: 'note', key: 'note:n4', todayKey: '2026-12-14' })
ok('learning: the cap is a new allowance the next day', l6.envelope.xpEarned === 30 && l6.next.xpToday === 30 && l6.next.xpDay === '2026-12-14')
ok('learning: a capped day still counts for the streak', (() => {
  const r = computeLearning({ currentStreak: 3, longestStreak: 3, lastActivityDate: '2026-12-12', xpDay: T, xpToday: 150, xp: 900 },
    { kind: 'game', key: 'game:g:' + T, todayKey: T })
  return r.changed && r.next.currentStreak === 4 && r.envelope.xpEarned === 0 && !('xp' in r.next)
})())
ok('learning: a write with no XP never carries xp fields (merge leaves the stored ones alone)',
  !('xp' in l5.next) && !('processedAttempts' in l5.next))
ok('learning: existing XP from the old daily exams is kept and added to', (() => {
  const r = computeLearning({ xp: 1200, level: 6, currentStreak: 0 }, { kind: 'note', key: 'note:x', todayKey: T })
  return r.next.xp === 1230 && r.next.level === 6
})())
ok('learning: the paid-key list is trimmed to the newest', (() => {
  const many = Array.from({ length: XP_KEYS_KEPT }, (_, i) => ({ attemptId: 'k' + i, xp: 1, recordedAt: i }))
  const r = computeLearning({ processedAttempts: many, lastActivityDate: T, currentStreak: 1 }, { kind: 'note', key: 'note:new', todayKey: T })
  return r.next.processedAttempts.length === XP_KEYS_KEPT && r.next.processedAttempts.at(-1).attemptId === 'note:new'
    && r.next.processedAttempts[0].attemptId === 'k1'
})())
ok('learning: a keyless activity is still paid, under the cap', computeLearning(l1.next, { kind: 'game', todayKey: T }).envelope.xpEarned === 8)
ok('learning: a tampered tally cannot go negative', computeLearning({ xpDay: T, xpToday: 999, lastActivityDate: T, currentStreak: 1 }, { kind: 'note', key: 'n', todayKey: T }).envelope.xpEarned === 0)

const forgivenRun = computeLearning({ currentStreak: 5, longestStreak: 5, lastActivityDate: '2026-12-11', xp: 10 }, { kind: 'note', key: 'note:f', todayKey: T })
ok('learning: a forgiven day is reported with the streak carried on',
  forgivenRun.envelope.forgiven && forgivenRun.envelope.streak === 6 && forgivenRun.next.streakForgivenOn === '2026-12-12')

// A past paper sat as an exam: 25, the score bonus, and once per exam.
ok('paper: 25 XP, the score bonus and the first-of-day bonus', (() => {
  const { envelope } = computeLearning({}, { kind: 'paper', key: 'paper:a1', percentage: 80, todayKey: T })
  const plain = computeLearning({}, { kind: 'paper', key: 'paper:a2', todayKey: T }).envelope
  return plain.xpEarned === 35 && envelope.xpEarned > plain.xpEarned
})())
ok('paper: the same exam never pays twice', (() => {
  const once = computeLearning({}, { kind: 'paper', key: 'paper:a1', percentage: 80, todayKey: T })
  return computeLearning(once.next, { kind: 'paper', key: 'paper:a1', percentage: 80, todayKey: T }).envelope.xpEarned === 0
})())

// What the learner is told.
ok('moment: a forgiven day is said first', (() => {
  const m = learningMoment(forgivenRun.envelope)
  return m.tone === 'forgiven' && /missed a day/.test(m.text) && /6 days in a row/.test(m.text) && /\+30 XP/.test(m.text)
})())
ok('moment: a new level', (() => {
  const r = computeLearning({ xp: 95, lastActivityDate: T, currentStreak: 2 }, { kind: 'note', key: 'note:l', todayKey: T })
  const m = learningMoment(r.envelope)
  return m.tone === 'level' && /Level 2: Sprout/.test(m.text)
})())
ok('moment: a streak milestone', learningMoment(computeLearning({ currentStreak: 6, lastActivityDate: '2026-12-12' }, { kind: 'note', key: 'a', todayKey: T }).envelope).tone === 'streak')
ok('moment: the first thing of the day', (() => {
  const m = learningMoment(computeLearning({ currentStreak: 3, lastActivityDate: '2026-12-12' }, { kind: 'note', key: 'a', todayKey: T }).envelope)
  return m.tone === 'day' && /Day 4/.test(m.text)
})())
ok('moment: a brand-new streak says it has started', /has started/.test(learningMoment(l1.envelope).text))
ok('moment: plain XP names the distance to the next level', (() => {
  const m = learningMoment(l3.envelope)
  return m.tone === 'xp' && m.text === '+20 XP. 35 to Level 2.'
})())
ok('moment: a plain game round says nothing', learningMoment(computeLearning(l1.next, { kind: 'game', key: 'g', todayKey: T }).envelope) === null)
ok('moment: a repeat or capped activity says nothing', learningMoment(l2.envelope) === null && learningMoment(l5.envelope) === null)
ok('moment: no envelope, no message', learningMoment(null) === null)

console.log(`\ngamification-core: ${passed} assertions passed`)
