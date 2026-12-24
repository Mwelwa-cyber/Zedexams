#!/usr/bin/env node
/**
 * Tests for "move this class up a grade" (src/features/register/lib/classPromotion.js):
 * which grade comes next, what the new register inherits, and which learners
 * travel with the class. Pure logic — no Firebase.
 * Run: npm run test:class-promotion
 */

const { nextRegisterGrade, planClassPromotion } =
  await import('../src/features/register/lib/classPromotion.js')

let pass = 0
let fail = 0
const failures = []
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

console.log('next grade')

test('numbered grades step up by one', () => {
  eq(nextRegisterGrade('4'), '5')
  eq(nextRegisterGrade('6'), '7')
})
test('Grade 7 moves on to Form 1', () => {
  eq(nextRegisterGrade('7'), 'form-1')
})
test('forms step up by one', () => {
  eq(nextRegisterGrade('form-1'), 'form-2')
})
test('the last form has nowhere to go', () => {
  eq(nextRegisterGrade('form-6'), null)
})
test('Form 4 stops there: Form 5 is not a grade the rules let a class be created in', () => {
  eq(nextRegisterGrade('form-4'), null)
  eq(nextRegisterGrade('form-3'), 'form-4')
})
test('an unknown grade has nowhere to go', () => {
  eq(nextRegisterGrade('banana'), null)
  eq(nextRegisterGrade(null), null)
})

console.log('\nplanning the move')

const register = {
  id: 'r4', className: 'Grade 4A', grade: '4', stream: 'A', year: 2026,
  school: 'Jemareen Academy', classTeacherName: 'Mrs Banda', classTeacherUid: 'ct1',
  curriculum: 'cbc', term: '', subject: null,
}
const roster = [
  { id: 'a', learnerId: 'lrn_1', fullName: 'Alex Lobela', gender: 'M', dateOfBirth: '2016-02-01', parentPhone: '0977', admissionNumber: 'A1', status: 'active', order: 2, linkedUid: 'u1', admissionDate: '2024-01-10', joinedClassOn: '2024-01-10' },
  { id: 'b', learnerId: 'lrn_2', fullName: 'Bright Kapaso', gender: 'M', status: 'active', order: 1 },
  { id: 'c', learnerId: 'lrn_3', fullName: 'Chola Mumba', gender: 'F', status: 'transferred', order: 3, leftClassOn: '2026-03-01', leavingReason: 'moved' },
  { id: 'd', learnerId: 'lrn_4', fullName: 'Dalitso Zulu', gender: 'F', status: 'withdrawn', order: 4 },
]

test('the new class is the next grade, the next year, same school and teacher', () => {
  const { fields } = planClassPromotion(register, roster)
  eq(fields.grade, '5')
  eq(fields.year, 2027)
  eq(fields.stream, 'A')
  eq(fields.school, 'Jemareen Academy')
  eq(fields.classTeacherName, 'Mrs Banda')
  eq(fields.curriculum, 'cbc')
})

test('a default class name follows the grade', () => {
  eq(planClassPromotion(register, roster).fields.className, 'Grade 5A')
})

test('a custom class name has the old grade swapped for the new', () => {
  const blue = { ...register, className: 'Grade 4 Blue', stream: null }
  eq(planClassPromotion(blue, roster).fields.className, 'Grade 5 Blue')
})

test('a custom name without the grade in it is kept as typed', () => {
  const named = { ...register, className: 'Eagles', stream: null }
  eq(planClassPromotion(named, roster).fields.className, 'Eagles')
})

test('a name that starts with the grade number moves up with it', () => {
  const name = (className, grade = '5', stream = null) => planClassPromotion({ ...register, className, grade, stream }, roster).fields.className
  eq(name('5B'), '6B')
  eq(name('5 Blue'), '6 Blue')
  eq(name('7 Red', '7'), '1 Red')
  eq(name('1A', 'form-1'), '2A')
  // A number that is not the grade is left alone.
  eq(name('50 Stars'), '50 Stars')
  eq(name('Room 5'), 'Room 5')
})

test('a longer stream is written with a space, including in names joined up before', () => {
  eq(planClassPromotion({ ...register, grade: '6', stream: 'Blue', className: 'Grade 6Blue' }, roster).fields.className, 'Grade 7 Blue')
  eq(planClassPromotion({ ...register, grade: '6', stream: 'Blue', className: 'Grade 6 Blue' }, roster).fields.className, 'Grade 7 Blue')
})

console.log('\nwhich term a register opens on')

const { currentPeriod, recordsInView, registerPeriod } = await import('../src/features/register/lib/registerPeriod.js')
const period = (p) => `${p.term} ${p.year}`
test('in a term it is that term; in the holiday the one that just closed', () => {
  eq(period(currentPeriod(new Date(2027, 0, 20))), 'Term 1 2027')
  eq(period(currentPeriod(new Date(2026, 11, 24))), 'Term 3 2026')
})
test('the next term, once it opens within two weeks', () => {
  eq(period(currentPeriod(new Date(2027, 0, 5))), 'Term 1 2027')
})
test('the term on the class wins; another year opens on its nearest term', () => {
  const holiday = new Date(2026, 11, 24)
  eq(period(registerPeriod({ term: 'Term 2', year: 2026 }, holiday)), 'Term 2 2026')
  eq(period(registerPeriod({ term: '', year: 2026 }, holiday)), 'Term 3 2026')
  eq(period(registerPeriod({ term: '', year: 2027 }, holiday)), 'Term 1 2027')
  eq(period(registerPeriod({ term: '', year: 2025 }, holiday)), 'Term 3 2025')
})

test('"This term" shows the records a class with no term of its own files now', () => {
  const holiday = new Date(2026, 11, 24)
  const records = [{ id: 'now', term: 'Term 3', year: 2026 }, { id: 'untermed', term: '', year: 2026 }, { id: 'old', term: 'Term 1', year: 2026 }]
  const ids = (view, term) => recordsInView(records, view, { term, year: 2026 }, holiday).map((r) => r.id).join()
  eq(ids('current', ''), 'now,untermed')
  eq(ids('Term 1|2026', ''), 'old')
  eq(ids('all', ''), 'now,untermed,old')
  eq(ids('current', 'Term 1'), 'old')
})

console.log('\nwho travels')

test('only active learners travel, in their original order', () => {
  const { entries } = planClassPromotion(register, roster)
  eq(entries.map((e) => e.fullName).join(), 'Bright Kapaso,Alex Lobela')
})

test('learners keep their permanent id and identity details', () => {
  const alex = planClassPromotion(register, roster).entries.find((e) => e.fullName === 'Alex Lobela')
  eq(alex.learnerId, 'lrn_1')
  eq(alex.gender, 'M')
  eq(alex.dateOfBirth, '2016-02-01')
  eq(alex.parentPhone, '0977')
  eq(alex.admissionNumber, 'A1')
  eq(alex.linkedUid, 'u1')
})

test('class-specific history does not travel', () => {
  const alex = planClassPromotion(register, roster).entries.find((e) => e.fullName === 'Alex Lobela')
  eq(alex.status, 'active')
  eq(alex.joinedClassOn, null)
  eq(alex.admissionDate, null)
  eq(alex.leftClassOn, null)
  eq(alex.learnerNumber, '')
})

test('it reports how many learners stay behind', () => {
  const { leftBehind } = planClassPromotion(register, roster)
  eq(leftBehind, 2)
})

test('it refuses when there is no next grade', () => {
  const last = { ...register, grade: 'form-6' }
  eq(planClassPromotion(last, roster), null)
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log('\nFailures:')
  failures.forEach((f) => console.log(`  - ${f.name}: ${f.message}`))
  process.exit(1)
}
