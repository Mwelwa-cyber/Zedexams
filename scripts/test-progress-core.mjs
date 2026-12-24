#!/usr/bin/env node
/**
 * scripts/test-progress-core.mjs
 *
 * My Progress + Study Plan. The claim that matters most: nothing is shown
 * that is not measured. The app records no time at all, so there is no
 * "minutes learned" here to test — the chart counts finished activities,
 * and these pin that it counts them correctly and says nothing when there
 * is nothing to say.
 */

import assert from 'node:assert/strict'
import {
  examReadiness, weeklyActivity, buildStudyPlan, focusReason, daysUntil, toMillis,
  hasFinishedSomething, practiceDestination,
  finishedThisWeek, weeklyScoreAverages, scoreNote,
} from '../src/features/learnerProgress/lib/progressCore.js'

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`) }

// A fixed Wednesday, 14:00 local, so bucketing is deterministic.
const NOW = new Date(2026, 7, 12, 14, 0, 0).getTime()
const day = (offset, h = 10) => new Date(2026, 7, 12 - offset, h, 0, 0).getTime()

test('readiness is the mean of the subject rows shown beneath it', () => {
  assert.equal(examReadiness([{ percent: 60 }, { percent: 40 }]), 50)
  assert.equal(examReadiness([{ percent: 62 }, { percent: 48 }, { percent: 35 }, { percent: 54 }]), 50)
})

test('readiness is null — not 0% — when there is nothing to average', () => {
  // A confident "0%" to a learner who has simply not started yet is a
  // judgement the data does not support.
  assert.equal(examReadiness([]), null)
  assert.equal(examReadiness(null), null)
  assert.equal(examReadiness([{ percent: 'x' }, {}]), null)
})

test('readiness clamps nonsense rather than propagating it', () => {
  assert.equal(examReadiness([{ percent: 300 }, { percent: -50 }]), 50)
})

test('the week is seven days, oldest first, today last', () => {
  const week = weeklyActivity([], NOW)
  assert.equal(week.length, 7)
  assert.equal(week[6].isToday, true)
  assert.equal(week.filter((d) => d.isToday).length, 1)
  assert.ok(week[0].at < week[6].at)
})

test('events land on their own local day, including late-evening ones', () => {
  // 21:00 in Lusaka must be today's bar, not tomorrow's.
  const week = weeklyActivity([
    { completedAt: day(0, 21) },
    { completedAt: day(0, 6) },
    { completedAt: day(3) },
  ], NOW)
  assert.equal(week[6].count, 2)
  assert.equal(week[3].count, 1)
  assert.equal(week[0].count, 0)
})

test('anything older than the window is ignored, not clamped onto day one', () => {
  const week = weeklyActivity([{ completedAt: day(30) }], NOW)
  assert.deepEqual(week.map((d) => d.count), [0, 0, 0, 0, 0, 0, 0])
})

test('bars are relative to the busiest day, and an empty day stays empty', () => {
  const week = weeklyActivity([
    { completedAt: day(0) }, { completedAt: day(0) }, { completedAt: day(0) }, { completedAt: day(0) },
    { completedAt: day(2) },
  ], NOW)
  assert.equal(week[6].percent, 100)
  assert.equal(week[4].percent, 25)
  // A day with nothing is not given a token sliver it did not earn.
  assert.equal(week[1].percent, 0)
})

test('every timestamp shape the app stores is read', () => {
  const ms = day(1)
  for (const v of [ms, { seconds: Math.floor(ms / 1000) }, { toMillis: () => ms }, new Date(ms).toISOString()]) {
    assert.equal(weeklyActivity([{ completedAt: v }], NOW)[5].count, 1, `unread shape: ${JSON.stringify(v)}`)
  }
  // Undated rows never count — they cannot be placed on a day.
  assert.equal(weeklyActivity([{}, { completedAt: null }], NOW)[6].count, 0)
  assert.equal(toMillis('not a date'), null)
})

test('the study plan is worst-first and capped', () => {
  const plan = buildStudyPlan([
    { topic: 'Spelling', subject: 'english', percent: 55, correct: 6, total: 8 },
    { topic: 'Fractions', subject: 'mathematics', percent: 20, correct: 2, total: 10 },
    { topic: 'Punctuation', subject: 'english', percent: 40, correct: 4, total: 10 },
  ], { limit: 2 })
  assert.deepEqual(plan.map((p) => p.topic), ['Fractions', 'Punctuation'])
})

test('the plan drops rows with no topic rather than rendering a blank card', () => {
  const plan = buildStudyPlan([{ percent: 10 }, null, { topic: '' }, { topic: 'Spelling', percent: 50 }])
  assert.deepEqual(plan.map((p) => p.topic), ['Spelling'])
  assert.deepEqual(buildStudyPlan(null), [])
})

test('the reason says what was counted, never a judgement', () => {
  assert.equal(
    focusReason({ subjectLabel: 'English', missed: 3 }),
    'English · missed 3 recently',
  )
  // No numbers behind it → no claim. "Needs work" would be an opinion
  // dressed as data.
  assert.equal(focusReason({ subjectLabel: 'English', missed: null }), 'English')
  assert.equal(focusReason({ subjectLabel: 'English', missed: 0 }), 'English')
  assert.equal(focusReason(null), '')
})

test('daysUntil counts whole days and never goes negative', () => {
  assert.equal(daysUntil(day(-12), NOW), 12)
  assert.equal(daysUntil(day(0, 23), NOW), 0)
  assert.equal(daysUntil(day(5), NOW), 0, 'a past date is 0, not -5')
  assert.equal(daysUntil(null, NOW), null)
})

// ── Where Practise goes ──────────────────────────────────────────────
// Regression: with the past-paper topic index empty, every Practise button
// went to the generic quiz library ("Pick a subject"). It must never again.

test('buildStudyPlan carries the practice targets and the display name through', () => {
  const practice = { displayTopic: 'Reading', untagged: true, subjectId: 'english', quiz: null, note: null, retake: { id: 'q9', title: 'English Paper 1' } }
  const [row] = buildStudyPlan([{ subject: 'English', topic: 'General', percent: 20, practice }])
  assert.equal(row.displayTopic, 'Reading')
  assert.equal(row.untagged, true)
  assert.equal(row.practice, practice)
  const [plain] = buildStudyPlan([{ subject: 'English', topic: 'Spelling', percent: 20 }])
  assert.equal(plain.displayTopic, 'Spelling')
  assert.equal(plain.practice, null)
})

test('Practise opens Take a quiz on the subject and topic, whatever else exists on it', () => {
  // Take a quiz is the one that saves a score, so the topic can leave the list.
  const item = {
    subject: 'Home Economics', topic: 'Needlework',
    practice: {
      path: '/take-quiz?subject=home-economics&topic=needlework',
      quiz: { id: 'qz', title: 'Needlework quiz' }, note: { id: 'nt', title: 'Needlework' },
      retake: { id: 'rt', title: 'G7 Home Economics 2025 Specimen' },
    },
  }
  for (const unlocked of [true, false]) {
    const dest = practiceDestination(item, { unlocked })
    assert.equal(dest.kind, 'take_quiz')
    assert.equal(dest.action, 'Practise')
    assert.equal(dest.path, '/take-quiz?subject=home-economics&topic=needlework')
  }
  // No practice attached (an older view model): built from the row itself.
  assert.equal(practiceDestination({ subject: 'Integrated Science', topic: '5.6 Mining' }).path,
    '/take-quiz?subject=integrated-science&topic=mining')
})

test('questions with no topic go back to their quiz only when this learner may open it', () => {
  const item = (free) => ({
    subject: 'Home Economics', topic: 'General',
    practice: {
      untagged: true, path: '/take-quiz?subject=home-economics',
      retake: { id: 'rt', title: 'G7 Home Economics 2025 Specimen', ...(free ? { free: true } : {}) },
    },
  })
  const retake = practiceDestination(item(false), { unlocked: true })
  assert.deepEqual([retake.path, retake.action], ['/quiz/rt', 'Try again'])
  assert.match(retake.hint, /G7 Home Economics 2025 Specimen/)
  // Without premium a premium quiz is a locked door; a free one is not.
  assert.equal(practiceDestination(item(false)).path, '/take-quiz?subject=home-economics')
  assert.equal(practiceDestination(item(true)).path, '/quiz/rt')
})

test('Practise always has somewhere to go, and names a subject it knows', () => {
  assert.equal(practiceDestination({ subject: 'mathematics' }).path, '/take-quiz?subject=mathematics')
  for (const item of [{ subject: 'Klingon' }, {}, null]) {
    assert.ok(practiceDestination(item).path.startsWith('/take-quiz'))
  }
})

test('the score line names both weeks it compares', () => {
  const bars = (...avgs) => avgs.map((avg, i) => ({ avg, label: i === avgs.length - 1 ? 'This week' : `${i + 2} Nov` }))
  assert.equal(scoreNote(bars(null, 73, 46)), 'Last week: 73%. This week: 46%.')
  assert.equal(scoreNote(bars(73, null, 46)), 'Week of 2 Nov: 73%. This week: 46%.')
  assert.equal(scoreNote(bars(null, null, 46)), "This week's average is 46%.")
  assert.equal(scoreNote(bars(null, 73, null)), 'No quiz finished this week yet. Last week: 73%.')
  assert.equal(scoreNote(bars(null, null), 'paper'), 'Finish a past paper and your score shows here.')
  assert.equal(scoreNote([]), 'Finish a quiz and your score shows here.')
})

// ── Z-Study My progress: this week, Monday to Sunday (Lusaka) ──────────
{
  const now = Date.parse('2026-12-19T18:00:00+02:00') // Saturday
  const at = (iso) => ({ at: Date.parse(iso) })
  const week = finishedThisWeek([
    at('2026-12-14T08:00:00+02:00'), at('2026-12-14T21:00:00+02:00'), // Mon ×2
    at('2026-12-19T00:30:00+02:00'), // Sat, still Friday in UTC
    at('2026-12-13T12:00:00+02:00'), // last Sunday: not this week
    at('2026-12-20T09:00:00+02:00'), // tomorrow: not counted
  ], now)
  assert.deepEqual(week.map((d) => d.label), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  assert.deepEqual(week.map((d) => d.count), [2, 0, 0, 0, 0, 1, 0])
  assert.equal(week[5].isToday, true)
  assert.equal(week[6].future, true)
  assert.equal(week[4].future, false)
}

// ── Z-Study My progress: weekly score averages ───────────────────────
{
  const now = Date.parse('2026-12-19T18:00:00+02:00')
  const s = (kind, iso, pct) => ({ kind, at: Date.parse(iso), pct })
  const bars = weeklyScoreAverages([
    s('quiz', '2026-12-15T10:00:00+02:00', 60),
    s('quiz', '2026-12-18T10:00:00+02:00', 81),
    s('paper', '2026-12-18T10:00:00+02:00', 40), // other kind
    s('quiz', '2026-12-02T10:00:00+02:00', 50), // week of 30 Nov
    s('quiz', '2026-10-01T10:00:00+02:00', 99), // too old
  ], 'quiz', now, 6)
  assert.equal(bars.length, 6)
  assert.equal(bars[5].label, 'This week')
  assert.equal(bars[5].avg, 71)
  assert.equal(bars[5].count, 2)
  assert.equal(bars[3].label, '30 Nov')
  assert.equal(bars[3].avg, 50)
  assert.equal(bars[4].avg, null) // an empty week is not 0%
  assert.equal(weeklyScoreAverages([], 'paper', now).every((b) => b.avg === null), true)
}

test('a brand-new learner has finished nothing; anything recorded counts, and a failed read is not "nothing"', () => {
  const empty = { finishedMarks: [], scoreMarks: [], strongTopics: [], bestStreak: 0 }
  const fresh = { progress: empty, weakTopics: [], streak: 0, studyDaysThisWeek: 0, subjects: [{ done: 0 }] }
  assert.equal(hasFinishedSomething(fresh), false)
  // Games, the Daily Quiz and the Focus room arrive as finished marks too.
  assert.equal(hasFinishedSomething({ ...fresh, progress: { ...empty, finishedMarks: [{ kind: 'game', at: 1 }] } }), true)
  assert.equal(hasFinishedSomething({ ...fresh, progress: { ...empty, bestStreak: 1 } }), true)
  assert.equal(hasFinishedSomething({ ...fresh, subjects: [{ done: 1 }] }), true)
  assert.equal(hasFinishedSomething({ ...fresh, progress: { ...empty, scoresFailed: true } }), true)
  assert.equal(hasFinishedSomething({ ...fresh, progress: null }), true)
})

console.log(`\nprogress-core: ${passed} tests passed`)
