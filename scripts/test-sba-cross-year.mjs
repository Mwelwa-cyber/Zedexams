#!/usr/bin/env node
/**
 * Tests for cross-year SBA matching (src/utils/sbaCrossYear.js): build the
 * per-grade /10 index from a teacher's registers and line up each learner's
 * Grade 5/6/7 marks by account then by name. Pure logic — no Firebase.
 * Run: npm run test:sba-cross-year  (also via npm run test:all)
 */

const { buildCrossYearIndex, matchLearnerMarks, gatherCrossYearSbaMarks, findMissingFinalMarks } =
  await import('../src/features/register/lib/sbaCrossYear.js')

let pass = 0
let fail = 0
const failures = []
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
async function testAsync(name, fn) {
  try { await fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

// A subject's SBA record at some grade. column max 100 → /10 = total/100*10.
function sbaRecord({ subject = 'english', snapshot, marks }) {
  return { type: 'sba', subject, columns: [{ key: 't', label: 'Task', max: 100 }], rosterSnapshot: snapshot, marks }
}

// Mary appears in G5 (by name) and G6 (by account uid). John only in G5.
const g5 = {
  grade: '5',
  sbaRecords: [sbaRecord({
    snapshot: [
      { rosterId: 'm5', fullName: 'Mary Banda', linkedUid: null },
      { rosterId: 'j5', fullName: 'John Phiri', linkedUid: null },
    ],
    marks: { m5: { t: 80 }, j5: { t: 50 } }, // Mary 8/10, John 5/10
  })],
}
const g6 = {
  grade: '6',
  sbaRecords: [sbaRecord({
    snapshot: [{ rosterId: 'm6', fullName: 'MARY  BANDA', linkedUid: 'uid-mary' }],
    marks: { m6: { t: 90 } }, // Mary 9/10
  })],
}
const g7 = {
  grade: '7',
  sbaRecords: [sbaRecord({
    snapshot: [{ rosterId: 'm7', fullName: 'Mary Banda', linkedUid: 'uid-mary' }],
    marks: { m7: { t: 100 } }, // Mary 10/10
  })],
}

// New-curriculum (CBC) records: Grades 4–5, RAW totals, tagged curriculum:'cbc'.
function cbcRecord({ subject = 'english', snapshot, marks }) {
  // columns add up to the official English grade total (50) so nothing is scaled
  return { ...sbaRecord({ subject, snapshot, marks }), columns: [{ key: 't', label: 'Task', max: 50 }], curriculum: 'cbc' }
}
const cbc4 = { grade: '4', sbaRecords: [cbcRecord({
  snapshot: [{ rosterId: 'm4', fullName: 'Mary Banda', linkedUid: null }], marks: { m4: { t: 40 } },
})] }
const cbc5 = { grade: '5', sbaRecords: [cbcRecord({
  snapshot: [{ rosterId: 'm5c', fullName: 'Mary Banda', linkedUid: null }], marks: { m5c: { t: 35 } },
})] }

console.log('\nbuildCrossYearIndex + matchLearnerMarks')

test('indexes /10 per grade by name and uid', () => {
  const index = buildCrossYearIndex([g5, g6, g7], 'english')
  eq(index[5].get('name:mary banda'), 8)
  eq(index[6].get('uid:uid-mary'), 9)
  eq(index[6].get('name:mary banda'), 9)
  eq(index[7].get('uid:uid-mary'), 10)
})

test('a learner with no marks is not carried on as 0', () => {
  const absent = { grade: '5', sbaRecords: [sbaRecord({
    snapshot: [{ rosterId: 'a', fullName: 'Absent Child' }, { rosterId: 'z', fullName: 'Zero Child' }], marks: { a: {}, z: { t: 0 } },
  })] }
  const index = buildCrossYearIndex([absent], 'english')
  eq(index[5].has('name:absent child'), false)
  eq(index[5].get('name:zero child'), 0)
})

test('only matches the requested subject', () => {
  const index = buildCrossYearIndex([g5], 'mathematics')
  eq(index[5].size, 0)
})

test('lines up a learner across grades (account preferred, name fallback)', () => {
  const index = buildCrossYearIndex([g5, g6, g7], 'english')
  // Current Grade 7 roster entry for Mary, account-linked.
  const out = matchLearnerMarks(index, [{ id: 'cur-mary', fullName: 'Mary Banda', linkedUid: 'uid-mary' }])
  eq(out['cur-mary'].g5, 8) // matched by name (no uid in G5)
  eq(out['cur-mary'].g6, 9) // matched by uid
  eq(out['cur-mary'].g7, 10)
})

test('a learner with no prior records is omitted', () => {
  const index = buildCrossYearIndex([g5, g6, g7], 'english')
  const out = matchLearnerMarks(index, [{ id: 'x', fullName: 'Nobody Here', linkedUid: null }])
  eq(out.x, undefined)
})

test('John matches only Grade 5', () => {
  const index = buildCrossYearIndex([g5, g6, g7], 'english')
  const out = matchLearnerMarks(index, [{ id: 'cur-john', fullName: 'John Phiri', linkedUid: null }])
  eq(out['cur-john'].g5, 5)
  eq(out['cur-john'].g6, undefined)
})

test('keeps the best /10 when a learner has duplicate grade records', () => {
  const dupG5 = {
    grade: '5',
    sbaRecords: [
      sbaRecord({ snapshot: [{ rosterId: 'a', fullName: 'Mary Banda' }], marks: { a: { t: 60 } } }),
      sbaRecord({ snapshot: [{ rosterId: 'b', fullName: 'Mary Banda' }], marks: { b: { t: 80 } } }),
    ],
  }
  const index = buildCrossYearIndex([dupG5], 'english')
  eq(index[5].get('name:mary banda'), 8) // 80/100 beats 60/100
})

await testAsync('gatherCrossYearSbaMarks wires the services + filters grades', async () => {
  const deps = {
    listTeacherRegisters: async () => ([
      { id: 'r5', grade: '5' }, { id: 'r6', grade: '6' }, { id: 'r3', grade: '3' },
    ]),
    listRecords: async (regId) => {
      if (regId === 'r5') return g5.sbaRecords
      if (regId === 'r6') return g6.sbaRecords
      return [] // grade 3 is skipped before this is called
    },
  }
  const out = await gatherCrossYearSbaMarks('teacher-1', 'english', [{ id: 'cur', fullName: 'Mary Banda', linkedUid: 'uid-mary' }], deps)
  eq(out.cur.g5, 8)
  eq(out.cur.g6, 9)
})

console.log('\nnew curriculum (Grades 4-5, raw totals)')

test('cbc index holds raw totals for G4 and G5 only', () => {
  const index = buildCrossYearIndex([cbc4, cbc5, g6], 'english', 'cbc')
  eq(index[4].get('name:mary banda'), 40)
  eq(index[5].get('name:mary banda'), 35)
  eq(index[6], undefined)
})

test('cbc matching fills g4/g5 and ignores the old grades', () => {
  const index = buildCrossYearIndex([cbc4, cbc5], 'english', 'cbc')
  const out = matchLearnerMarks(index, [{ id: 'x', fullName: 'Mary Banda' }], 'cbc')
  eq(out.x.g4, 40)
  eq(out.x.g5, 35)
  eq(out.x.g6, undefined)
})

test('Grade 5 records of the two curricula never mix', () => {
  const oldIndex = buildCrossYearIndex([g5, cbc5], 'english', 'obc')
  eq(oldIndex[5].get('name:mary banda'), 8) // the old /10, not the CBC raw 35
  const newIndex = buildCrossYearIndex([g5, cbc5], 'english', 'cbc')
  eq(newIndex[5].get('name:mary banda'), 35)
})

await testAsync('gather reads every register in the SBA grade range (4-7), not Grade 3', async () => {
  const asked = []
  const regs = [{ id: 'r3', grade: '3' }, { id: 'r4', grade: '4' }, { id: 'r5', grade: '5' }, { id: 'r6', grade: '6' }]
  const out = await gatherCrossYearSbaMarks('t1', 'english', [{ id: 'x', fullName: 'Mary Banda' }], {
    listTeacherRegisters: async () => regs,
    listRecords: async (id) => { asked.push(id); return (id === 'r4' ? cbc4 : cbc5).sbaRecords },
  }, 'cbc')
  eq(asked.join(','), 'r4,r5,r6')
  eq(out.x.g4, 40)
})

console.log('\nrecords stamped with their own grade')

test('a stamped record keeps its own grade after the register moved up', () => {
  // The register was Grade 4 when this record was made, then edited to Grade 5.
  const moved = { grade: '5', sbaRecords: [{ ...cbc4.sbaRecords[0], grade: 4 }] }
  const index = buildCrossYearIndex([moved], 'english', 'cbc')
  eq(index[4].get('name:mary banda'), 40)
  eq(index[5].get('name:mary banda'), undefined)
})

test('an unstamped (older) record falls back to the register grade', () => {
  const index = buildCrossYearIndex([cbc4], 'english', 'cbc')
  eq(index[4].get('name:mary banda'), 40)
})

test('a stamped record outside the curriculum grades is ignored', () => {
  const stray = { grade: '4', sbaRecords: [{ ...cbc4.sbaRecords[0], grade: 6 }] }
  const index = buildCrossYearIndex([stray], 'english', 'cbc')
  eq(index[4].get('name:mary banda'), undefined)
})

await testAsync('gather finds a Grade 4 record sitting in a register now at Grade 6', async () => {
  const out = await gatherCrossYearSbaMarks('t1', 'english', [{ id: 'x', fullName: 'Mary Banda' }], {
    listTeacherRegisters: async () => [{ id: 'r6', grade: '6' }],
    listRecords: async () => [{ ...cbc4.sbaRecords[0], grade: 4 }],
  }, 'cbc')
  eq(out.x.g4, 40)
})


test('cbc auto-fill scales a custom-column record to the official grade total', () => {
  // english G4 is /50 in the blueprint; this record only adds up to /100
  const custom = { grade: '4', sbaRecords: [{ ...cbcRecord({
    snapshot: [{ rosterId: 'z', fullName: 'Zed Mwale', linkedUid: null }], marks: { z: { t: 80 } },
  }), columns: [{ key: 't', label: 'Task', max: 100 }] }] }
  const index = buildCrossYearIndex([custom], 'english', 'cbc')
  eq(index[4].get('name:zed mwale'), 40) // 80/100 of 50
})

test('findMissingFinalMarks lists learners with no earlier-grade mark', () => {
  const roster = [{ id: 'a', fullName: 'Mary Banda' }, { id: 'b', fullName: 'John Phiri' }]
  const marks = { a: { g4: 40, g5: 35 }, b: { g5: 30 } }
  const gaps = findMissingFinalMarks(marks, roster, 'cbc', '5')
  eq(gaps.length, 1)
  eq(gaps[0].col, 'g4')
  eq(gaps[0].names.join(), 'John Phiri')
})

test('findMissingFinalMarks expects only the class grade and earlier', () => {
  const roster = [{ id: 'a', fullName: 'Mary Banda' }]
  // A Grade 4 class has no Grade 5 yet — only g4 is expected.
  eq(findMissingFinalMarks({ a: { g4: 10 } }, roster, 'cbc', '4').length, 0)
  eq(findMissingFinalMarks({}, roster, 'cbc', '4').map((g) => g.col).join(), 'g4')
  // Old curriculum Grade 7 expects g5, g6 and g7.
  eq(findMissingFinalMarks({}, roster, 'obc', '7').map((g) => g.col).join(), 'g5,g6,g7')
  eq(findMissingFinalMarks({ a: { g5: 1, g6: 2, g7: 3 } }, roster, 'obc', '7').length, 0)
})

test('a zero mark is a mark, not a gap', () => {
  const roster = [{ id: 'a', fullName: 'Mary Banda' }]
  eq(findMissingFinalMarks({ a: { g4: 0 } }, roster, 'cbc', '4').length, 0)
})

console.log('\nmatching by permanent learner id')

// Two real learners share a name; each has their own learnerId.
const twinsG4 = {
  grade: '4',
  sbaRecords: [{ ...cbcRecord({
    snapshot: [
      { rosterId: 'x1', fullName: 'John Banda', learnerId: 'lrn_A', linkedUid: null },
      { rosterId: 'x2', fullName: 'John Banda', learnerId: 'lrn_B', linkedUid: null },
    ],
    marks: { x1: { t: 40 }, x2: { t: 20 } },
  }) }],
}

test('same-name learners each get their own marks, by learnerId', () => {
  const index = buildCrossYearIndex([twinsG4], 'english', 'cbc')
  const out = matchLearnerMarks(index, [
    { id: 'a', fullName: 'John Banda', learnerId: 'lrn_A' },
    { id: 'b', fullName: 'John Banda', learnerId: 'lrn_B' },
  ], 'cbc')
  eq(out.a.g4, 40)
  eq(out.b.g4, 20)
})

test('a learner is found by id even if their name was corrected', () => {
  const index = buildCrossYearIndex([twinsG4], 'english', 'cbc')
  const out = matchLearnerMarks(index, [{ id: 'a', fullName: 'Jon Banda', learnerId: 'lrn_A' }], 'cbc')
  eq(out.a.g4, 40)
})

test('a same-name learner with a different id does not borrow someone else\'s marks', () => {
  // Only lrn_A has a Grade 4 record; a different John Banda (lrn_C) must not match by name.
  const onlyA = { grade: '4', sbaRecords: [{ ...cbcRecord({
    snapshot: [{ rosterId: 'x1', fullName: 'John Banda', learnerId: 'lrn_A', linkedUid: null }],
    marks: { x1: { t: 40 } },
  }) }] }
  const index = buildCrossYearIndex([onlyA], 'english', 'cbc')
  const out = matchLearnerMarks(index, [{ id: 'c', fullName: 'John Banda', learnerId: 'lrn_C' }], 'cbc')
  eq(out.c, undefined)
})

test('records and learners without an id still match by name as before', () => {
  const index = buildCrossYearIndex([cbc4], 'english', 'cbc') // no learnerId in the snapshot
  const out = matchLearnerMarks(index, [{ id: 'x', fullName: 'Mary Banda', learnerId: 'lrn_NEW' }], 'cbc')
  eq(out.x.g4, 40)
})

test('a learner without an id matches a record that has one, by name', () => {
  const index = buildCrossYearIndex([twinsG4], 'english', 'cbc')
  const out = matchLearnerMarks(index, [{ id: 'z', fullName: 'John Banda' }], 'cbc')
  eq(out.z.g4, 40) // best of the two, as name-only matching always was
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log('\nFailures:')
  failures.forEach((f) => console.log(`  - ${f.name}: ${f.message}`))
  process.exit(1)
}
