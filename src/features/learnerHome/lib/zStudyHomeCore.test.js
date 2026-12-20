// node src/features/learnerHome/lib/zStudyHomeCore.test.js
import assert from 'node:assert/strict'
import {
  greetingFor, doneToday, studyDaysThisWeek, buildTodayPlan, planProgress, overallPercent,
  planMinutes,
} from './zStudyHomeCore.js'

const at = (iso) => Date.parse(iso)

// Greeting follows the Lusaka clock (UTC+2), not the device's.
assert.equal(greetingFor(new Date('2026-12-19T05:30:00Z')), 'Good morning') // 07:30 Lusaka
assert.equal(greetingFor(new Date('2026-12-19T09:59:00Z')), 'Good morning') // 11:59
assert.equal(greetingFor(new Date('2026-12-19T10:00:00Z')), 'Good afternoon') // 12:00
assert.equal(greetingFor(new Date('2026-12-19T14:59:00Z')), 'Good afternoon') // 16:59
assert.equal(greetingFor(new Date('2026-12-19T15:00:00Z')), 'Good evening') // 17:00
assert.equal(greetingFor(new Date('2026-12-18T23:30:00Z')), 'Good morning') // 01:30 on the 19th

// doneToday: only today's Lusaka day counts, per kind.
{
  const now = new Date('2026-12-19T18:00:00+02:00')
  const done = doneToday([
    { kind: 'note', at: at('2026-12-19T07:00:00+02:00') },
    { kind: 'quiz', at: at('2026-12-18T23:59:00+02:00') }, // yesterday
    { kind: 'paper', at: at('2026-12-19T00:10:00+02:00') }, // still the 18th in UTC
    { kind: 'game', at: at('2026-12-19T09:00:00+02:00') }, // not a plan kind
    { kind: 'quiz', at: 0 },
  ], now)
  assert.deepEqual(done, { note: true, quiz: false, paper: true })
  assert.deepEqual(doneToday(null, now), { note: false, quiz: false, paper: false })
}

// studyDaysThisWeek: distinct days, Monday to Sunday, nothing from the future.
{
  const now = new Date('2026-12-19T18:00:00+02:00') // Saturday
  const marks = [
    { kind: 'note', at: at('2026-12-14T08:00:00+02:00') }, // Monday
    { kind: 'quiz', at: at('2026-12-14T20:00:00+02:00') }, // Monday again
    { kind: 'quiz', at: at('2026-12-16T10:00:00+02:00') }, // Wednesday
    { kind: 'paper', at: at('2026-12-19T09:00:00+02:00') }, // Saturday
    { kind: 'note', at: at('2026-12-13T21:00:00+02:00') }, // last Sunday
    { kind: 'note', at: at('2026-12-20T09:00:00+02:00') }, // tomorrow
  ]
  assert.equal(studyDaysThisWeek(marks, now), 3)
  // Monday 00:30 Lusaka is a new week even though it is still Sunday in UTC.
  const monday = [...marks, { kind: 'quiz', at: at('2026-12-21T00:10:00+02:00') }]
  assert.equal(studyDaysThisWeek(monday, new Date('2026-12-21T00:30:00+02:00')), 1)
  assert.equal(studyDaysThisWeek([], now), 0)
}

// buildTodayPlan: three rows, honest links, no invented topics.
{
  const plain = buildTodayPlan()
  assert.deepEqual(plain.map((r) => r.key), ['note', 'quiz', 'paper'])
  assert.deepEqual(plain.map((r) => r.to), ['/notes', '/quizzes', '/papers'])
  assert.ok(plain.every((r) => r.done === false))

  const rich = buildTodayPlan({
    resume: { kind: 'note', id: 'n1', title: 'Fractions', subjectLabel: 'Mathematics' },
    weakTopic: { topic: 'Tenses', displayTopic: 'Tenses', subjectLabel: 'English' },
    done: { note: true, quiz: false, paper: true },
  })
  assert.equal(rich[0].title, 'Mathematics')
  assert.equal(rich[0].detail, 'Read: Fractions')
  assert.equal(rich[0].to, '/notes/n1')
  assert.equal(rich[1].detail, 'Practise: Tenses')
  assert.equal(rich[1].to, '/study-plan')
  assert.deepEqual(planProgress(rich), { done: 2, total: 3 })
  // Suggested minutes: 20 to read, 20 to practise, 25 for a paper section.
  assert.deepEqual(rich.map((r) => r.mins), [20, 20, 25])
  assert.equal(planMinutes(rich), 65)
  assert.equal(planMinutes([]), 0)

  // A lesson opens the lesson player; a quiz resume is not something to read.
  assert.equal(buildTodayPlan({ resume: { kind: 'lesson', id: 'l1', title: 'Cells' } })[0].to, '/lessons/l1')
  assert.equal(buildTodayPlan({ resume: { kind: 'quiz', id: 'q1', title: 'Quiz' } })[0].to, '/notes')
  // Nothing to resume: the next unread topic.
  assert.equal(buildTodayPlan({ startHere: { id: 'n9', title: '1.1 Cells', subjectLabel: 'Integrated Science' } })[0].to, '/notes/n9')
  // The untagged-questions bucket is not a topic to name.
  const untagged = buildTodayPlan({ weakTopic: { topic: 'General', displayTopic: 'General', untagged: true } })
  assert.equal(untagged[1].to, '/quizzes')
  assert.equal(untagged[1].title, 'Take a quiz')
}

// overallPercent: measured subjects only, null before anything is started.
{
  assert.equal(overallPercent([]), null)
  assert.equal(overallPercent([{ total: 6, done: 0, percent: 0, started: false }]), null)
  assert.equal(overallPercent([
    { total: 6, done: 3, percent: 50, started: true },
    { total: 4, done: 0, percent: 0, started: false },
    { total: 5, done: 0, percent: null, started: false }, // not measured
  ]), 30)
  assert.equal(overallPercent([{ total: 2, done: 5, percent: 100, started: true }]), 100)
}

console.log('zStudyHomeCore: all assertions passed')
