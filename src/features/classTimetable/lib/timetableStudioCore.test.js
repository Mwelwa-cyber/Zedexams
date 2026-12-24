/**
 * node src/features/classTimetable/lib/timetableStudioCore.test.js
 */
import assert from 'node:assert/strict'
import {
  buildPeriods, buildTimetableArtifact, curriculumSubjectsForGrade, DEFAULT_TIMING, newSubject,
} from '../../../shared/utils/classTimetable.js'
import {
  currentTimetableTerm, curriculumForGrade, knockOffChosen, openingDay, readLanguage,
  registerGradeCode, rememberLanguage, startFromClass, timetableFromSaved,
} from './timetableStudioCore.js'

const seeds = (grade, curriculumId, options) => curriculumSubjectsForGrade(grade, curriculumId, options)
const now = { term: '3', year: '2026' }

// The term: the one running, or between terms the one about to open.
assert.deepEqual(currentTimetableTerm(new Date(2026, 10, 12)), now)
assert.deepEqual(currentTimetableTerm(new Date(2026, 11, 24)), { term: '1', year: '2027' })
assert.deepEqual(currentTimetableTerm(new Date(2050, 1, 1)), { term: '', year: '2050' })

// A Class List grade in the studio's codes, and the curriculum that offers it.
assert.deepEqual(['4', 'form-1', 'nursery', 'reception', 'baby', ''].map(registerGradeCode), ['G4', 'G8', 'ECE_N', 'ECE_R', '', ''])
assert.equal(curriculumForGrade('G5', 'cbc-2023'), 'cbc-2023')
assert.equal(curriculumForGrade('G7', 'cbc-2023'), 'obc-2013')
assert.equal(curriculumForGrade('G5', 'obc-2013'), 'obc-2013')

// A class fills in what it holds and blanks nothing.
assert.deepEqual(startFromClass({ className: '7A', grade: '7', year: 2026 }, 'cbc-2023', now), {
  curriculumId: 'obc-2013', header: { grade: 'G7', className: '7A', term: '3', year: '2026' },
})
assert.deepEqual(startFromClass({ className: 'Baby A', grade: 'baby', year: 2027, school: 'M' }, 'cbc-2023', now), {
  curriculumId: 'cbc-2023', header: { className: 'Baby A', term: '1', year: '2027', school: 'M' },
})

// The knock-off time a timetable starts with was chosen by nobody.
assert.equal(knockOffChosen({ endTime: '13:10' }), false)
assert.equal(knockOffChosen({ endTime: '15:30' }), true) // saved before the flag
assert.equal(knockOffChosen({ endTime: '13:10', endTimeSet: true }), true)
assert.equal(knockOffChosen({ endTime: '15:30', endTimeSet: false }), false)

// The day a phone opens on.
const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
assert.equal(openingDay(week, new Date(2026, 10, 12)), 'Thursday')
assert.equal(openingDay(week, new Date(2026, 10, 14)), 'Monday')
assert.equal(openingDay([], new Date(2026, 10, 14)), 'all')

// The language is remembered for each teacher, and never throws.
const store = new Map()
const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
rememberLanguage('u1', 'Silozi ', storage)
assert.equal(readLanguage('u1', storage), 'Silozi')
assert.equal(readLanguage('u2', storage), '')
assert.equal(readLanguage('u1', { getItem() { throw new Error('private') } }), '')

// Opening a saved timetable gives back the same document.
const timing = {
  ...DEFAULT_TIMING, endTimeSet: false, lessonPeriods: 6, periodMinutes: 60,
  breaks: DEFAULT_TIMING.breaks.map((b) => ({ ...b, enabled: b.event !== 'lunch' })),
}
const subjects = seeds('G5', 'cbc-2023', {}).map((s, i) => (i === 0 ? { ...s, periodsPerWeek: 3, abbreviation: 'MINE' } : s))
subjects.push(newSubject('Chess', { periodsPerWeek: 1 }))
const build = (p) => JSON.parse(JSON.stringify(buildTimetableArtifact({
  header: { ...p.header, term: p.header.term === '' ? '' : Number(p.header.term) },
  days: p.days, periods: buildPeriods(p.timing), blocks: p.blocks,
  dayStructure: { periodsPerDay: p.dayCounts, daySchedules: p.daySchedules },
  displayPreferences: p.displayPreferences, curriculumId: p.curriculumId, selectedOptions: p.selectedOptions,
  subjectAllocations: p.subjects, calendarOverrides: p.calendarOverrides, timing: p.timing,
  languageName: p.languageName, allocationStrategy: p.allocationStrategy,
  setup: { weekMode: p.weekMode, dayCounts: p.dayCounts, activities: p.activities, dayTemplate: p.dayTemplate },
})))
const saved = build({
  header: { school: 'Matero', grade: 'G5', className: '5 Blue', term: '3', year: '2026', teacherName: 'T', preparedBy: '', approvedBy: '' },
  days: week, timing, subjects,
  blocks: [{ blockId: 'b1', day: 'Monday', startSlot: 1, length: 2, label: subjects[0].label, type: 'curriculum', locked: true, teacher: 'Mr B' }],
  weekMode: 'exact', dayCounts: { Monday: 5, Friday: 4 }, activities: ['Sports'], dayTemplate: 'government',
  daySchedules: { Friday: { dayType: 'half', templateId: null, timing } }, calendarOverrides: [],
  displayPreferences: {}, curriculumId: 'cbc-2023', selectedOptions: {}, languageName: 'Silozi', allocationStrategy: 'core-first',
})
const opened = timetableFromSaved({ ...saved, savedAt: 'x', publishState: 'final' }, seeds)
assert.deepEqual(build(opened), saved)
// What the curriculum knows about a subject is back; the added one stays added.
assert.equal(opened.subjects[0].compulsory, subjects[0].compulsory)
assert.deepEqual(opened.subjects[0].blockPreference, subjects[0].blockPreference)
assert.equal(opened.subjects.at(-1).schoolSubject, true)
assert.equal(opened.subjects.at(-1).subjectId, null)

// One saved before timing, blocks and subjects were kept opens with its own
// times and lessons.
const old = timetableFromSaved({
  header: { grade: 'G5' }, days: ['Monday'],
  periods: [
    { id: 'p1', kind: 'lesson', slot: 1, label: 'Period 1', start: '08:00', end: '09:00' },
    { id: 'b', kind: 'break', label: 'BREAK', start: '09:00', end: '09:30' },
    { id: 'p2', kind: 'lesson', slot: 2, label: 'Period 2', start: '09:30', end: '10:30' },
  ],
  slots: { p1: { Monday: 'Maths' }, p2: { Monday: 'Debate' } },
}, seeds)
assert.deepEqual(buildPeriods(old.timing).map((r) => [r.kind, r.start, r.end]), [
  ['lesson', '08:00', '09:00'], ['break', '09:00', '09:30'], ['lesson', '09:30', '10:30'],
])
assert.deepEqual(old.blocks.map((b) => b.label), ['Mathematics', 'Debate'])
assert.ok(old.subjects.some((s) => s.label === 'Debate' && s.schoolSubject))
// "Maths" there is the class's Mathematics, and still prints as Maths.
assert.equal(old.subjects.find((s) => s.label === 'Mathematics').displayLabel, 'Maths')
assert.ok(!old.subjects.some((s) => s.label === 'Maths'))
assert.equal(old.curriculumId, 'cbc-2023')

console.log('timetableStudioCore: ok')
