#!/usr/bin/env node
/**
 * Tests for the Class Register results analysis
 * (src/features/register/lib/resultsAnalysis.js) and its Word export
 * (src/engines/export-engine/resultsAnalysisToDocx.js), plus the column
 * changes it needs (optional topic, up to 100 columns). Pure logic — no
 * Firebase.
 * Run: npm run test:results-analysis  (also via npm run test:all)
 */

import { Packer } from 'docx'
import { unzipSync, strFromU8 } from 'fflate'

const {
  analyseRecord, failedQuestion, questionName, learnerSat, isPerQuestion,
  columnsFromQuestions, numberedColumns, MAX_QUESTION_COLUMNS, RETEACH_THRESHOLD,
} = await import('../src/features/register/lib/resultsAnalysis.js')
const { buildResultsAnalysisDocument } = await import('../src/engines/export-engine/resultsAnalysisToDocx.js')
const { classRecordWriteSchema } = await import('../src/shared/schemas/classRecord.js')
const { buildResultsAnalysisPrintHtml, printResultsAnalysis, escapeHtml } = await import('../src/features/register/lib/resultsAnalysisPrint.js')

let pass = 0
let fail = 0
const failures = []
async function test(name, fn) {
  try { await fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed') }
function eq(a, b, msg) {
  const A = JSON.stringify(a)
  const B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg || 'not equal'} — got ${A}, expected ${B}`)
}

// Four questions: Q1 /1, Q2 /1, Q3 /2 (Food chains), Q4 /4 (Food chains). Total /8.
const columns = [
  { key: 'q1', label: '1', max: 1, topic: 'Plants' },
  { key: 'q2', label: '2', max: 1 },
  { key: 'q3', label: '3', max: 2, topic: 'Food chains' },
  { key: 'q4', label: '4', max: 4, topic: 'Food chains' },
]
const snapshot = [
  { rosterId: 'a', fullName: 'Chanda Mwila', gender: 'F' },
  { rosterId: 'b', fullName: 'Bwalya Phiri', gender: 'M' },
  { rosterId: 'c', fullName: 'Mutale Banda', gender: 'M' },
  { rosterId: 'd', fullName: 'Natasha Zulu', gender: 'F' },
  { rosterId: 'e', fullName: 'Absent Learner', gender: 'M' },
  { rosterId: 'f', fullName: 'No Gender', gender: null },
]
const marks = {
  a: { q1: 1, q2: 1, q3: 2, q4: 4 }, // 8/8 = 100%
  b: { q1: 1, q2: 0, q3: 1, q4: 1 }, // 3/8 = 38% — fails Q2, Q4 (1 < 2)
  c: { q1: 0, q2: 1, q3: 0 },        // 1/8 = 13% — blank Q4 counts as 0
  d: { q1: 1, q2: 1, q3: 2, q4: 2 }, // 6/8 = 75%
  // e: nothing — absent
  f: { q1: 1, q2: 1, q3: 1, q4: 2 }, // 5/8 = 63%
}

console.log('\nResults analysis')

await test('a learner with no mark in any column is absent, not zero', () => {
  const a = analyseRecord({ snapshot, columns, marks })
  eq(a.overall.enrolled, 6)
  eq(a.overall.sat, 5)
  eq(a.overall.absent, 1)
  eq(a.absentLearners.map((x) => x.fullName), ['Absent Learner'])
  assert(!a.learners.some((r) => r.rosterId === 'e'), 'absent learner must not be ranked')
  eq(learnerSat({}, columns), false)
  eq(learnerSat({ q2: 0 }, columns), true, 'a typed 0 means they sat')
})

await test('overall pass rate, average, highest and lowest', () => {
  const { overall } = analyseRecord({ snapshot, columns, marks })
  eq(overall.passed, 3)
  eq(overall.failed, 2)
  eq(overall.passRate, 60)
  // (100 + 38 + 13 + 75 + 63) / 5 = 57.8 → 58
  eq(overall.average, 58)
  eq(overall.averageMark, 4.6)
  eq(overall.highest, 8)
  eq(overall.lowest, 1)
  eq(overall.highestPercent, 100)
  eq(overall.lowestPercent, 13)
})

await test('boys and girls are split, unrecorded gender kept apart', () => {
  const { byGender } = analyseRecord({ snapshot, columns, marks })
  eq(byGender.girls, { sat: 2, passed: 2, failed: 0, passRate: 100, average: 88 })
  eq(byGender.boys, { sat: 2, passed: 0, failed: 2, passRate: 0, average: 26 })
  eq(byGender.unknown.sat, 1)
})

await test('grade bands count every learner who sat once', () => {
  const { bands, overall } = analyseRecord({ snapshot, columns, marks })
  eq(bands.reduce((s, b) => s + b.count, 0), overall.sat)
  eq(bands.find((b) => b.label === 'Excellent').count, 1)
  eq(bands.find((b) => b.label === 'Needs Improvement').count, 2)
})

await test('learners ranked best first with dense positions; need-help weakest first', () => {
  const a = analyseRecord({ snapshot, columns, marks })
  eq(a.learners.map((r) => r.fullName), ['Chanda Mwila', 'Natasha Zulu', 'No Gender', 'Bwalya Phiri', 'Mutale Banda'])
  eq(a.learners.map((r) => r.position), [1, 2, 3, 4, 5])
  eq(a.best.length, 5)
  eq(a.needHelp.map((r) => r.fullName), ['Mutale Banda', 'Bwalya Phiri'])
})

await test('ties share a position and keep class-list order', () => {
  const a = analyseRecord({
    snapshot: [{ rosterId: 'x', fullName: 'X' }, { rosterId: 'y', fullName: 'Y' }, { rosterId: 'z', fullName: 'Z' }],
    columns: [{ key: 's', label: 'Score', max: 10 }],
    marks: { x: { s: 5 }, y: { s: 7 }, z: { s: 5 } },
  })
  eq(a.learners.map((r) => [r.fullName, r.position]), [['Y', 1], ['X', 2], ['Z', 2]])
})

await test('each learner lists the question numbers they failed', () => {
  const a = analyseRecord({ snapshot, columns, marks })
  const by = Object.fromEntries(a.learners.map((r) => [r.rosterId, r.failedQuestions]))
  eq(by.a, [])
  eq(by.b, ['Q2', 'Q4'])
  eq(by.c, ['Q1', 'Q3', 'Q4'])
  eq(by.d, [], 'half marks (2 of 4) is not a fail')
})

await test('per-question failed counts and re-teach list', () => {
  const a = analyseRecord({ snapshot, columns, marks })
  const q = Object.fromEntries(a.questions.map((x) => [x.key, x]))
  eq(q.q1.failedCount, 1)
  eq(q.q2.failedCount, 1)
  eq(q.q3.failedCount, 1)
  eq(q.q4.failedCount, 2)
  eq(q.q4.failRate, 40)
  eq(q.q4.failedLearners, ['Bwalya Phiri', 'Mutale Banda'])
  eq(q.q4.zeroCount, 1)
  eq(q.q1.name, 'Q1')
  eq(q.q3.topic, 'Food chains')
  eq(a.reteach, [], `nothing reaches ${RETEACH_THRESHOLD}% here`)

  const harder = analyseRecord({ snapshot, columns, marks: { ...marks, d: { q1: 1, q2: 1, q3: 2, q4: 1 } } })
  eq(harder.reteach.map((x) => x.name), ['Q4'])
  eq(harder.reteach[0].failRate, 60)
})

await test('topics are pooled across their questions, weakest first', () => {
  const a = analyseRecord({ snapshot, columns, marks })
  eq(a.topics.map((t) => t.topic), ['Food chains', 'Plants'])
  eq(a.topics[0].questions, ['Q3', 'Q4'])
  eq(a.topics[0].max, 6)
})

await test('a single-score record gives the summary but no question breakdown', () => {
  const a = analyseRecord({
    snapshot: snapshot.slice(0, 2),
    columns: [{ key: 's', label: 'Score', max: 50 }],
    marks: { a: { s: 40 }, b: { s: 10 } },
  })
  eq(a.perQuestion, false)
  eq(a.questions, [])
  eq(a.reteach, [])
  eq(a.overall.passRate, 50)
  eq(a.learners[1].failedQuestions, [])
})

await test('empty and odd input never throws or returns NaN', () => {
  const a = analyseRecord({ snapshot: null, columns: null, marks: null })
  eq(a.overall.sat, 0)
  eq(a.overall.average, 0)
  eq(a.overall.passRate, 0)
  const b = analyseRecord({ snapshot, columns, marks: {} })
  eq(b.overall.sat, 0)
  eq(b.overall.absent, 6)
  eq(b.questions.every((x) => x.failRate === 0), true)
  const c = analyseRecord({ snapshot: snapshot.slice(0, 1), columns, marks: { a: { q1: 'abc', q2: 1 } } })
  eq(c.overall.sat, 1)
  eq(c.learners[0].total, 1)
})

await test('helpers: failedQuestion, questionName, isPerQuestion', () => {
  eq(failedQuestion(0, 1), true)
  eq(failedQuestion(1, 1), false)
  eq(failedQuestion(1, 2), false, 'half is a pass')
  eq(failedQuestion(1, 3), true)
  eq(failedQuestion(5, 0), false)
  eq(questionName({ label: '12' }), 'Q12')
  eq(questionName({ label: '3b' }), 'Q3b')
  eq(questionName({ label: 'Section B' }), 'Section B')
  eq(isPerQuestion([{}]), false)
  eq(isPerQuestion([{}, {}]), true)
})

await test('columnsFromQuestions follows paper order and carries marks + topic', () => {
  const cols = columnsFromQuestions([
    { order: 2, marks: 3, topic: 'Water' },
    { order: 1, marks: 0, topic: '' },
    { order: 3, marks: 2, topic: '  Air  ' },
  ])
  eq(cols, [
    { label: '1', max: 1 },
    { label: '2', max: 3, topic: 'Water' },
    { label: '3', max: 2, topic: 'Air' },
  ])
})

await test('numberedColumns makes 1…n and caps at the schema limit', () => {
  eq(numberedColumns(3, 2), [{ label: '1', max: 2 }, { label: '2', max: 2 }, { label: '3', max: 2 }])
  eq(numberedColumns(500).length, MAX_QUESTION_COLUMNS)
  eq(numberedColumns('x'), [])
})

console.log('\nRecord schema')

await test(`a record may hold ${MAX_QUESTION_COLUMNS} question columns with topics, but no more`, () => {
  const base = {
    classId: 'c1', teacherUid: 't1', type: 'assessment', title: 'Test', year: 2026,
  }
  const many = Array.from({ length: MAX_QUESTION_COLUMNS }, (_, i) => ({ key: `k${i}`, label: String(i + 1), max: 1, topic: 'Plants' }))
  const ok = classRecordWriteSchema.safeParse({ ...base, columns: many })
  assert(ok.success, 'max columns should parse')
  eq(ok.data.columns[0].topic, 'Plants')
  const tooMany = classRecordWriteSchema.safeParse({ ...base, columns: [...many, { key: 'x', label: 'x', max: 1 }] })
  assert(!tooMany.success, 'one more than the cap must fail')
  const longTopic = classRecordWriteSchema.safeParse({ ...base, columns: [{ key: 'a', label: '1', max: 1, topic: 'x'.repeat(81) }] })
  assert(!longTopic.success, 'topics are capped at 80 characters')
  const old = classRecordWriteSchema.safeParse({ ...base, columns: [{ key: 'a', label: 'Score', max: 100 }] })
  assert(old.success, 'columns without a topic still parse')
})

console.log('\nWord export')

await test('the Word file has the cover, the summary and the re-teach list', async () => {
  const a = analyseRecord({ snapshot, columns, marks: { ...marks, d: { q1: 1, q2: 1, q3: 2, q4: 1 } } })
  const doc = buildResultsAnalysisDocument(a, {
    school: 'Kabulonga Primary School', className: '7A', gradeLabel: 'Grade 7',
    subject: 'Integrated Science', title: 'End of Term 3 Test', term: 'Term 3', year: 2026,
  })
  const buf = await Packer.toBuffer(doc)
  const xml = strFromU8(unzipSync(new Uint8Array(buf))['word/document.xml'])
  for (const needle of ['Kabulonga Primary School', 'RESULTS ANALYSIS', 'End of Term 3 Test', 'Boys and girls', 'To re-teach', 'Q4', 'Learners who need help', 'Absent Learner']) {
    assert(xml.includes(needle), `document.xml should contain "${needle}"`)
  }
})

await test('a single-score record exports without the question sections', async () => {
  const a = analyseRecord({
    snapshot: snapshot.slice(0, 2),
    columns: [{ key: 's', label: 'Score', max: 50 }],
    marks: { a: { s: 40 }, b: { s: 10 } },
  })
  const buf = await Packer.toBuffer(buildResultsAnalysisDocument(a, {}))
  const xml = strFromU8(unzipSync(new Uint8Array(buf))['word/document.xml'])
  assert(!xml.includes('To re-teach'), 'no re-teach section without per-question columns')
  assert(xml.includes('SCHOOL NAME'), 'a blank school falls back to a placeholder line')
})

await test('the printed report is its own A4 page with the school, tables and signatures', () => {
  const a = analyseRecord({ snapshot, columns, marks })
  const html = buildResultsAnalysisPrintHtml(a, { school: 'Kabulonga Primary School', title: 'End of Term 3 Test', className: '7A' })
  for (const needle of ['<!DOCTYPE html>', '@page', 'size: A4', 'Kabulonga Primary School', 'Results Analysis', 'Boys and girls', 'Question by question', 'Questions to re-teach', 'Head teacher', 'Q4']) {
    assert(html.includes(needle), `print html should contain "${needle}"`)
  }
  assert(!html.includes('<script'), 'the site refuses inline scripts, so the report carries none')
})

await test('printing opens the dialog from the page that made the report', async () => {
  const a = analyseRecord({ snapshot, columns, marks })
  let printed = 0
  const win = { document: { open() {}, write() {}, close() {} }, focus() {}, print() { printed += 1 } }
  globalThis.window = { open: () => win }
  try {
    assert(printResultsAnalysis(a, {}) === true, 'the window opened')
    await new Promise((resolve) => setTimeout(resolve, 600))
    assert(printed === 1, `expected one print dialog, got ${printed}`)
  } finally {
    delete globalThis.window
  }
})

await test('the printed report escapes names typed by teachers', () => {
  const a = analyseRecord({
    snapshot: [{ rosterId: 'x', fullName: '<img src=x onerror=alert(1)>', gender: 'M' }],
    columns: [{ key: 's', label: 'Score', max: 10 }],
    marks: { x: { s: 2 } },
  })
  const html = buildResultsAnalysisPrintHtml(a, { school: 'A & B "School"' })
  assert(!html.includes('<img src=x'), 'learner name must not become markup')
  assert(html.includes('A &amp; B &quot;School&quot;'), 'school name is escaped')
  assert(escapeHtml("<'&>") === '&lt;&#39;&amp;&gt;', 'escapeHtml covers the five characters')
  assert(!html.includes('Question by question'), 'no question table for a one-score test')
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) {
  for (const f of failures) console.log(` - ${f.name}: ${f.message}`)
  process.exit(1)
}
