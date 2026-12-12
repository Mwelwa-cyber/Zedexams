#!/usr/bin/env node
/**
 * Tests for the curriculum-aware Class Register SBA conversions
 * (src/features/register/lib/sbaRecordConversion.js).
 * Run: node scripts/test-sba-record-conversion.mjs
 */
const m = await import('../src/features/register/lib/sbaRecordConversion.js')

let pass = 0
let fail = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

const cols200 = [{ key: 'g4', max: 100 }, { key: 'g5', max: 100 }]

test('missing curriculum is the old one', () => {
  eq(m.recordCurriculum({}), 'obc')
  eq(m.recordCurriculum({ curriculum: 'cbc' }), 'cbc')
  eq(m.recordCurriculum({ curriculum: 'junk' }), 'obc')
  eq(m.recordCurriculum(null), 'obc')
})

test('year figure: old is /10, new is a percent', () => {
  eq(m.sbaYearFigure({}, 45, 90), 5)
  eq(m.sbaYearFigure({ curriculum: 'cbc' }, 45, 90), 50)
  eq(m.sbaYearLabel({}).column, 'SBA /10')
  eq(m.sbaYearLabel({ curriculum: 'cbc' }).column, 'Percent')
})

test('final /30: old passes the total through, new weights the raw sum', () => {
  eq(m.sbaFinalOutOf30({ columns: [{ max: 10 }, { max: 10 }, { max: 10 }] }, 26), 26)
  eq(m.sbaFinalOutOf30({ curriculum: 'cbc', columns: cols200 }, 150), 22.5)
  eq(m.sbaFinalOutOf30({ curriculum: 'cbc', columns: cols200 }, 0), 0)
})

test('grades follow the curriculum', () => {
  eq(m.sbaGradeFor('4', 'cbc'), 'G4')
  eq(m.sbaGradeFor('4', 'obc'), null)
  eq(m.sbaGradeFor('7', 'cbc'), null)
  eq(m.sbaGradeFor('5', 'obc'), 'G5')
  eq(m.sbaGradeFor('5', 'cbc'), 'G5')
})

test('Grade 4 is new-only, Grades 6-7 old-only, Grade 5 follows the choice', () => {
  eq(m.curriculumForGrade('4', 'obc'), 'cbc')
  eq(m.curriculumForGrade('6', 'cbc'), 'obc')
  eq(m.curriculumForGrade('7', 'cbc'), 'obc')
  eq(m.curriculumForGrade('5', 'obc'), 'obc')
  eq(m.curriculumForGrade('5', 'cbc'), 'cbc')
  eq(m.curriculumForGrade('2', 'cbc'), 'cbc')
})

test('subjectsWithRecord is per type and per curriculum', () => {
  const recs = [
    { type: 'sba', subject: 'english', curriculum: 'cbc' },
    { type: 'sba', subject: 'science' }, // legacy = old
    { type: 'sba_final', subject: 'mathematics', curriculum: 'cbc' },
  ]
  eq([...m.subjectsWithRecord(recs, 'sba', 'cbc')].join(), 'english')
  eq([...m.subjectsWithRecord(recs, 'sba', 'obc')].join(), 'science')
  eq([...m.subjectsWithRecord(recs, 'sba_final', 'cbc')].join(), 'mathematics')
})

test('firstOpenSubject skips finished subjects and falls back to the first', () => {
  const subs = [{ value: 'a' }, { value: 'b' }, { value: 'c' }]
  eq(m.firstOpenSubject(subs, new Set(['a'])), 'b')
  eq(m.firstOpenSubject(subs, new Set(['a', 'b', 'c'])), 'a')
  eq(m.firstOpenSubject([], new Set()), '')
})

const learners = [{ rosterId: 'a' }, { rosterId: 'b' }]
const subs = [{ value: 'english', label: 'English' }, { value: 'science', label: 'Science' }, { value: 'maths', label: 'Maths' }]

test('markedLearnerCount counts learners with any real mark', () => {
  eq(m.markedLearnerCount({ rosterSnapshot: learners, marks: { a: { t: 5 }, b: { t: '' } } }), 1)
  eq(m.markedLearnerCount({ rosterSnapshot: learners, marks: { a: { t: 0 }, b: { t: 3 } } }), 2)
  eq(m.markedLearnerCount({ rosterSnapshot: learners, marks: {} }), 0)
  eq(m.markedLearnerCount(null), 0)
})

test('subjectProgress reports none / empty / partial / done and the Final', () => {
  const recs = [
    { type: 'sba', subject: 'english', curriculum: 'cbc', rosterSnapshot: learners, marks: { a: { t: 5 }, b: { t: 6 } } },
    { type: 'sba', subject: 'science', curriculum: 'cbc', rosterSnapshot: learners, marks: { a: { t: 5 } } },
    { type: 'sba', subject: 'maths', curriculum: 'cbc', rosterSnapshot: learners, marks: {} },
    { type: 'sba_final', subject: 'english', curriculum: 'cbc', rosterSnapshot: learners, marks: {} },
  ]
  const p = m.subjectProgress(recs, subs, 'cbc')
  eq(p[0].year, 'done'); eq(p[0].final, 'created')
  eq(p[1].year, 'partial'); eq(p[1].marked, 1); eq(p[1].total, 2)
  eq(p[2].year, 'empty')
  eq(m.subjectProgress([], subs, 'cbc')[0].year, 'none')
})

test('subjectProgress ignores the other curriculum (legacy = old)', () => {
  const recs = [{ type: 'sba', subject: 'english', rosterSnapshot: learners, marks: { a: { t: 1 }, b: { t: 1 } } }]
  eq(m.subjectProgress(recs, subs, 'cbc')[0].year, 'none')
  eq(m.subjectProgress(recs, subs, 'obc')[0].year, 'done')
})

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
