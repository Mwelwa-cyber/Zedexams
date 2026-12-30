// node src/features/learnerHome/lib/zStudyHomeCore.test.js
import assert from 'node:assert/strict'
import {
  greetingFor, doneToday, studyDaysThisWeek, otherStudyMarks, buildTodayPlan, planProgress, overallPercent,
  planMinutes, planMinutesLeft, planNote, isPlanEvening,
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
  assert.deepEqual(plain.map((r) => r.to), ['/notes', '/take-quiz', '/papers'])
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
  assert.equal(rich[1].to, '/take-quiz?subject=english&topic=tenses')
  assert.deepEqual(planProgress(rich), { done: 2, total: 3 })
  // Suggested minutes: 20 to read, 20 to practise, 25 for a paper section.
  assert.deepEqual(rich.map((r) => r.mins), [20, 20, 25])
  assert.equal(planMinutes(rich), 65)
  assert.equal(planMinutes([]), 0)
  // The card counts down: only the practise row is left to do.
  assert.equal(planMinutesLeft(rich), 20)
  assert.equal(planMinutesLeft(rich.map((r) => ({ ...r, done: true }))), 0)
  assert.equal(planMinutesLeft(null), 0)

  // A lesson opens the lesson player; a quiz resume is not something to read.
  assert.equal(buildTodayPlan({ resume: { kind: 'lesson', id: 'l1', title: 'Cells' } })[0].to, '/lessons/l1')
  assert.equal(buildTodayPlan({ resume: { kind: 'quiz', id: 'q1', title: 'Quiz' } })[0].to, '/notes')
  // Nothing to resume: the next unread topic.
  assert.equal(buildTodayPlan({ startHere: { id: 'n9', title: '1.1 Cells', subjectLabel: 'Integrated Science' } })[0].to, '/notes/n9')
  // The untagged-questions bucket is not a topic to name.
  const untagged = buildTodayPlan({ weakTopic: { topic: 'General', displayTopic: 'General', untagged: true } })
  assert.equal(untagged[1].to, '/take-quiz')
  assert.equal(untagged[1].title, 'Take a quiz')
}

// "From what you've studied" is said only when it is true.
{
  const first = { id: 'n1', title: '1.1 Myths', subjectLabel: 'English', reason: 'first' }
  assert.equal(planNote(buildTodayPlan({ startHere: first })), 'A good place to start.')
  assert.equal(planNote(buildTodayPlan({ startHere: { ...first, reason: 'next' } })), 'Picked for you from what you’ve studied.')
  // One row from real work is enough; a timetable slot on its own is not.
  assert.equal(planNote(buildTodayPlan({ startHere: first, weakTopic: { topic: 'Tenses', subjectLabel: 'English', percent: 40, total: 10 } })), 'Picked for you from what you’ve studied.')
  // The weak topic's own link (its note's title) wins over one built here.
  assert.equal(buildTodayPlan({ weakTopic: { topic: 'Tenses', subjectLabel: 'English', path: '/take-quiz?subject=english&topic=verbs' } })[1].to, '/take-quiz?subject=english&topic=verbs')
}

// Daily Quiz, games and Focus room count as study and tick no plan row.
{
  const now = new Date('2026-12-16T12:00:00+02:00')
  const recordedAt = at('2026-12-16T08:00:00+02:00')
  const marks = otherStudyMarks([
    { attemptId: 'daily_quiz:2026-12-16', recordedAt }, { attemptId: 'game:g1:2026-12-16', recordedAt },
    { attemptId: 'focus:s1:2026-12-16', recordedAt },
    // Counted from their own records already.
    { attemptId: 'note:n1', recordedAt }, { attemptId: 'quiz:q1:2026-12-16', recordedAt }, { attemptId: 'paper:a1', recordedAt },
    { attemptId: 'game:g2:x' }, null,
  ])
  assert.deepEqual(marks.map((m) => m.kind), ['daily_quiz', 'game', 'focus'])
  assert.equal(studyDaysThisWeek(marks, now), 1)
  assert.deepEqual(doneToday(marks, now), { note: false, quiz: false, paper: false })
  assert.deepEqual(otherStudyMarks(undefined), [])
}

// buildTodayPlan, picked for each learner: why lines, slot order, evening.
{
  // No clock and nothing known: no why line, no note, daytime lengths.
  const plain = buildTodayPlan()
  assert.ok(plain.every((r) => r.why === null))
  assert.equal(planNote(plain), null)

  const evening = new Date('2026-12-21T19:10:00+02:00') // 19:10 Lusaka
  const afternoon = new Date('2026-12-21T16:00:00+02:00')
  const learner = {
    resume: {
      kind: 'note', id: 'n1', title: 'The water cycle', subjectLabel: 'Integrated Science', subject: 'science',
      percent: 57, openedAt: at('2026-12-19T10:00:00+02:00'),
    },
    weakTopic: {
      topic: 'Fractions', displayTopic: 'Fractions', subjectLabel: 'Mathematics', subjectId: 'mathematics',
      percent: 48.3, total: 12,
    },
    strongTopic: { topic: 'Tenses', subjectLabel: 'English', subjectId: 'english', percent: 84.4 },
  }

  const day = buildTodayPlan({ ...learner, now: afternoon })
  assert.deepEqual(day.map((r) => r.key), ['note', 'quiz', 'paper'])
  assert.equal(day[0].why, 'You’re 57% through it, last opened 2 days ago.')
  assert.equal(day[1].why, '48% in your quizzes so far. Let’s bring it up!')
  // No marks at all is a place to begin, not a score to read out.
  assert.equal(buildTodayPlan({ weakTopic: { topic: 'Needlework', displayTopic: 'Needlework', subjectLabel: 'Home Economics', percent: 0, total: 4 } })[1].why, 'No marks yet. Let’s get your first!')
  assert.equal(day[2].why, 'You’re strong in Tenses (84%), so a past-paper section is a good test.')
  assert.deepEqual(day.map((r) => r.mins), [20, 20, 25])
  assert.equal(planNote(day, afternoon), 'Picked for you from what you’ve studied.')

  // From 19:00 Lusaka the rows are shorter, and the note says why.
  assert.equal(isPlanEvening(evening), true)
  assert.equal(isPlanEvening(afternoon), false)
  assert.equal(isPlanEvening(new Date('2026-12-21T18:59:00+02:00')), false)
  assert.equal(isPlanEvening(null), false)
  // 17:30 UTC is 19:30 in Lusaka: the Lusaka clock decides, not the device's.
  assert.equal(isPlanEvening(new Date('2026-12-21T17:30:00Z')), true)
  const night = buildTodayPlan({ ...learner, now: evening })
  assert.deepEqual(night.map((r) => r.mins), [15, 10, 10])
  assert.equal(planMinutes(night), 35)
  assert.equal(planNote(night, evening), 'Picked for you from what you’ve studied. It’s shorter tonight because it’s late.')
  assert.equal(planNote(buildTodayPlan({ now: evening }), evening), 'It’s shorter tonight because it’s late.')

  // A timetable slot on next pulls its subject's row to the top, with its time.
  const withSlot = buildTodayPlan({
    ...learner,
    slots: [
      { subject: 'english', when: 'earlier', startLabel: '16:00' },
      { subject: 'mathematics', when: 'next', startLabel: '19:30' },
    ],
    now: evening,
  })
  assert.deepEqual(withSlot.map((r) => r.key), ['quiz', 'note', 'paper'])
  assert.equal(withSlot[0].why, '48% in your quizzes so far. Let’s bring it up! Your timetable has this subject at 19:30.')
  // A slot on now wins over the next one.
  const nowSlot = buildTodayPlan({
    ...learner,
    slots: [{ subject: 'science', when: 'now', startLabel: '19:00' }, { subject: 'mathematics', when: 'next', startLabel: '20:00' }],
    now: evening,
  })
  assert.deepEqual(nowSlot.map((r) => r.key), ['note', 'quiz', 'paper'])
  assert.equal(nowSlot[0].why, 'You’re 57% through it, last opened 2 days ago. Your timetable has this subject now.')
  // A slot whose subject no row is about changes nothing.
  const other = buildTodayPlan({ ...learner, slots: [{ subject: 'cinyanja', when: 'now', startLabel: '19:00' }], now: evening })
  assert.deepEqual(other.map((r) => r.key), ['note', 'quiz', 'paper'])
  // Ticks still go by key, whatever the order.
  const ticked = buildTodayPlan({ ...learner, slots: [{ subject: 'mathematics', when: 'now' }], done: { quiz: true }, now: evening })
  assert.equal(ticked[0].key, 'quiz')
  assert.equal(ticked[0].done, true)
  assert.deepEqual(planProgress(ticked), { done: 1, total: 3 })

  // Opened today, no percent; the next unread topic; untagged and missing scores.
  assert.equal(buildTodayPlan({ resume: { kind: 'note', id: 'n2', title: 'Cells', openedAt: at('2026-12-21T08:00:00+02:00') }, now: afternoon })[0].why, 'You opened it today.')
  assert.equal(buildTodayPlan({ resume: { kind: 'note', id: 'n2', title: 'Cells', percent: 30, openedAt: at('2026-12-20T08:00:00+02:00') }, now: afternoon })[0].why, 'You’re 30% through it, last opened yesterday.')
  assert.equal(buildTodayPlan({ startHere: { id: 'n9', title: '1.1 Cells', subjectLabel: 'Integrated Science', reason: 'next' } })[0].why, 'The next topic you haven’t read in Integrated Science.')
  assert.equal(buildTodayPlan({ startHere: { id: 'n9', title: '1.1 Cells', subjectLabel: 'Integrated Science', reason: 'first' } })[0].why, 'A first topic to start Integrated Science.')
  assert.equal(buildTodayPlan({ weakTopic: { topic: 'General', displayTopic: 'General', untagged: true, percent: 30, total: 10 } })[1].why, null)
  assert.equal(buildTodayPlan({ weakTopic: { topic: 'Maps', displayTopic: 'Maps', subjectLabel: 'Social Studies' } })[1].why, null)
  assert.equal(buildTodayPlan({ strongTopic: { topic: 'Tenses' } })[2].why, null)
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
