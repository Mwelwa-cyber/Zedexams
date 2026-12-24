#!/usr/bin/env node
/**
 * Tests for the Class Register export adapter (src/utils/classRecordExport.js):
 * SBA records export their ECZ /10 mark; other records export raw columns.
 * Pure logic — no Firebase, no DOM.
 * Run: npm run test:class-record-export  (also via npm run test:all)
 */

const { recordToSchedule } = await import('../src/features/register/lib/classRecordExport.js')

let pass = 0
let fail = 0
const failures = []
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

const register = { school: 'Test Basic', grade: '7', term: 'Term 1', year: 2026 }

console.log('\nSBA records → /10 results sheet')

const sbaRecord = {
  type: 'sba', term: '', year: 2026,
  columns: [
    { key: 't1', label: 'T1 Composition', max: 100 },
    { key: 't2', label: 'T2 Composition', max: 100 },
  ], // total 200
  rosterSnapshot: [
    { rosterId: 'a', fullName: 'Mary Banda' },
    { rosterId: 'b', fullName: 'John Phiri' },
  ],
  marks: {
    a: { t1: 90, t2: 90 }, // 180/200 → 9/10
    b: { t1: 50, t2: 50 }, // 100/200 → 5/10
  },
}

test('uses a single SBA Mark /10 column', () => {
  const s = recordToSchedule(sbaRecord, register)
  eq(s.subjects.length, 1)
  eq(s.subjects[0].label, 'SBA Mark')
  eq(s.subjects[0].max, 10)
})

test('converts each learner total to /10', () => {
  const s = recordToSchedule(sbaRecord, register)
  const mary = s.pupils.find((p) => p.name === 'Mary Banda')
  const john = s.pupils.find((p) => p.name === 'John Phiri')
  eq(mary.marks.sba10, 9)
  eq(john.marks.sba10, 5)
})

test('a record with no curriculum stays the old /10 (legacy)', () => {
  const s = recordToSchedule({ ...sbaRecord, curriculum: undefined }, register)
  eq(s.subjects[0].max, 10)
})

test('new-curriculum records export the RAW total, not a /10', () => {
  const cbc = { ...sbaRecord, curriculum: 'cbc' }
  const s = recordToSchedule(cbc, register)
  eq(s.subjects[0].max, 200)
  eq(s.pupils.find((p) => p.name === 'Mary Banda').marks.sba10, 180)
  eq(s.pupils.find((p) => p.name === 'John Phiri').marks.sba10, 100)
})

test('new-curriculum Final SBA exports one weighted /30 column', () => {
  const fin = {
    type: 'sba_final', curriculum: 'cbc',
    columns: [{ key: 'g4', label: 'G4', max: 100 }, { key: 'g5', label: 'G5', max: 100 }],
    rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary Banda' }],
    marks: { a: { g4: 80, g5: 70 } }, // 150/200 -> 22.5
  }
  const s = recordToSchedule(fin, register)
  eq(s.subjects.length, 1)
  eq(s.subjects[0].max, 30)
  eq(s.pupils[0].marks.final30, 22.5)
})

test('old Final SBA still exports its raw /10 columns', () => {
  const fin = {
    type: 'sba_final',
    columns: [{ key: 'g5', label: 'G5', max: 10 }, { key: 'g6', label: 'G6', max: 10 }],
    rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary Banda' }],
    marks: { a: { g5: 8, g6: 9 } },
  }
  eq(recordToSchedule(fin, register).subjects.length, 2)
})

test('ranks by the /10 mark', () => {
  const s = recordToSchedule(sbaRecord, register)
  eq(s.pupils.find((p) => p.name === 'Mary Banda').position, 1)
  eq(s.pupils.find((p) => p.name === 'John Phiri').position, 2)
})

console.log('\nnon-SBA records → raw columns')

const markRecord = {
  type: 'mark_schedule', term: 'Term 1', year: 2026,
  columns: [{ key: 'maths', label: 'Maths', max: 50 }],
  rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary Banda' }],
  marks: { a: { maths: 45 } },
}

test('keeps the raw mark columns', () => {
  const s = recordToSchedule(markRecord, register)
  eq(s.subjects.length, 1)
  eq(s.subjects[0].label, 'Maths')
  eq(s.subjects[0].max, 50)
  eq(s.pupils[0].marks.maths, 45)
  eq(s.pupils[0].total, 45)
})

test('header pulls school/grade/term/year', () => {
  const s = recordToSchedule(markRecord, register)
  eq(s.header.school, 'Test Basic')
  eq(s.header.grade, '7')
  eq(s.header.term, '1') // the headings print the word "TERM" themselves
  eq(s.header.year, 2026)
})

test('the header says what the record is, and an SBA has no term of its own', () => {
  const s = recordToSchedule({ ...markRecord, title: 'Mid-term test', assessmentType: 'mid_term' }, register)
  eq(s.header.title, 'Mid-term test')
  eq(s.header.assessmentType, 'mid_term')
  const sba = recordToSchedule({ ...markRecord, type: 'sba', term: '' }, { ...register, term: 'Term 2' })
  eq(sba.header.term, '')
})

test('a learner with no marks has no SBA mark, place or comment', () => {
  const two = [{ rosterId: 'a', fullName: 'Mary' }, { rosterId: 'b', fullName: 'John' }]
  for (const type of ['sba', 'mark_schedule']) {
    const s = recordToSchedule({ ...markRecord, type, rosterSnapshot: two }, register)
    const john = s.pupils.find((p) => p.name === 'John')
    eq(Object.keys(john.marks).length, 0)
    eq(john.total, null)
    eq(john.position, null)
    eq(john.comment, '')
  }
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log('\nFailures:')
  failures.forEach((f) => console.log(`  - ${f.name}: ${f.message}`))
  process.exit(1)
}
