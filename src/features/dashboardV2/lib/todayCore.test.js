/* Plain-node tests for todayCore. */
import assert from 'node:assert/strict'
import { blocksFromTimetable, buildTodayLessons, lessonsToShow } from './todayCore.js'
import { LESSON_PLAN_STUDIO_PATH } from '../../../shared/utils/lessonPlanLink.js'

const NOW = new Date(2027, 0, 20, 9, 0).getTime() // Wednesday 09:00
const assignments = [{ id: 'a1', grade: 'G5', subject: 'mathematics', className: 'A', curriculumType: 'cbc' }]
const block = (blockId, startTime, endTime, extra = {}) => ({
  blockId, day: 'wed', startTime, endTime, assignmentId: 'a1', snapshot: { label: 'x' }, ...extra,
})
const calendar = { termNumber: 1, weekNumber: 2 }
const build = (blocks, extra = {}) => buildTodayLessons({ blocks, assignments, dayKey: 'wed', calendar, now: NOW, ...extra })

// Time order, other days left out, class and subject named.
const day = build([block('late', '10:00', '10:40'), block('early', '08:00', '08:40'), block('thu', '08:00', '08:40', { day: 'thu' })])
assert.deepEqual(day.map((l) => l.id), ['early', 'late'])
assert.equal(day[0].title, 'Mathematics')
assert.equal(day[0].detail, 'Grade 5 A')
assert.deepEqual(day.map((l) => l.over), [true, false])

// "Plan" opens the Lesson Plan Studio filled in.
const url = new URL(day[1].to, 'https://x.test')
assert.equal(url.pathname, LESSON_PLAN_STUDIO_PATH)
assert.deepEqual(Object.fromEntries(url.searchParams), { grade: 'G5', subject: 'mathematics', term: '1', week: '2', curriculum: 'cbc' })
assert.equal(day[1].actionLabel, 'Plan')

// A plan dated today for the same class opens instead; another day's does not.
const plan = (id, date, grade = 'G5') => ({ id, tool: 'lesson_plan', meta: { date }, inputs: { grade, subject: 'Mathematics' } })
const planned = build([block('b', '10:00', '10:40')], { generations: [plan('old', '2027-01-19'), plan('g4', '2027-01-20', 'G4'), plan('p', '2027-01-20')] })
assert.equal(planned[0].to, '/teacher/library/p')
assert.equal(planned[0].actionLabel, 'Open plan')

// A double period is one row; a gap between is two.
assert.equal(build([block('1', '10:00', '10:40'), block('2', '10:40', '11:20')]).length, 1)
assert.equal(build([block('1', '10:00', '10:40'), block('2', '11:00', '11:40')]).length, 2)

// A row the timetable could not match keeps the words the teacher typed.
const loose = build([block('n', '10:00', '10:40', { assignmentId: '', snapshot: { label: 'Assembly' } })])
assert.equal(loose[0].title, 'Assembly')
assert.equal(loose[0].detail, '')

// The class is named once, however the teacher typed it.
for (const [className, shown] of [['5A', 'Grade 5A'], ['Grade 5 Blue', 'Grade 5 Blue'], ['Blue', 'Grade 5 Blue'], ['', 'Grade 5'], ['55', 'Grade 5 55']]) {
  const [lesson] = build([block('c', '10:00', '10:40')], { assignments: [{ ...assignments[0], className }] })
  assert.equal(lesson.detail, shown)
}

// Read from the timetable as Settings saves it, in either shape.
const saved2 = { schemaVersion: 2, scheduleBlocks: [block('s', '10:00', '10:40')] }
const saved1 = { periodMinutes: 40, days: { wed: [{ start: '10:00', end: '', grade: 'G5', subject: 'mathematics', label: '' }] } }
for (const saved of [saved2, saved1]) {
  const [lesson, ...rest] = build(blocksFromTimetable(saved, assignments))
  assert.equal(rest.length, 0)
  assert.equal(lesson.title, 'Mathematics')
  assert.equal(lesson.time, '10:00')
}
assert.deepEqual(blocksFromTimetable(null), [])

// Not a school day, or nothing timetabled: no rows.
assert.deepEqual(build([block('1', '10:00', '10:40')], { dayKey: null }), [])
assert.deepEqual(build([]), [])

// What shows first: lessons still to come, four at most; "all" shows the day.
const many = ['07:00', '08:00', '10:00', '11:00', '12:00', '13:00', '14:00'].map((t, i) => block(String(i), t, t.replace(':00', ':40')))
const rows = build(many)
assert.deepEqual(lessonsToShow(rows).map((l) => l.time), ['10:00', '11:00', '12:00', '13:00'])
assert.equal(lessonsToShow(rows, { all: true }).length, 7)

console.log('todayCore: ok')
