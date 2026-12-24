#!/usr/bin/env node
/**
 * Tests for the Class Register marking maths: CBC grade bands
 * (src/config/grading.js) + per-learner/record computation
 * (src/utils/classRecordMath.js). Pure logic — no Firebase.
 * Run: npm run test:class-record  (also via npm run test:all)
 */

const { CBC_GRADE_BANDS, PASS_THRESHOLD, gradeLabelForPercent, isPass } =
  await import('../src/config/grading.js')
const { snapshotFromRoster, maxTotalOf, computeRecordRows, computeRecordStats, computeRecord, addLearnerToRecord } =
  await import('../src/utils/classRecordMath.js')

let pass = 0
let fail = 0
const failures = []
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { fail += 1; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed') }
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

// ── grade bands ──────────────────────────────────────────────────

console.log('\nCBC grade bands')

test('bands match the server scale (90/75/60/50)', () => {
  eq(gradeLabelForPercent(100), 'Excellent')
  eq(gradeLabelForPercent(90), 'Excellent')
  eq(gradeLabelForPercent(89), 'Very Good')
  eq(gradeLabelForPercent(75), 'Very Good')
  eq(gradeLabelForPercent(60), 'Good')
  eq(gradeLabelForPercent(59), 'Developing')
  eq(gradeLabelForPercent(50), 'Developing')
  eq(gradeLabelForPercent(49), 'Needs Improvement')
  eq(gradeLabelForPercent(0), 'Needs Improvement')
})

test('pass threshold is 50', () => {
  eq(PASS_THRESHOLD, 50)
  eq(isPass(50), true)
  eq(isPass(49), false)
  eq(CBC_GRADE_BANDS.length, 5)
})

test('gradeLabelForPercent tolerates junk', () => {
  eq(gradeLabelForPercent(undefined), 'Needs Improvement')
  eq(gradeLabelForPercent('abc'), 'Needs Improvement')
  eq(gradeLabelForPercent(null), 'Needs Improvement')
})

// ── snapshot ─────────────────────────────────────────────────────

console.log('\nsnapshotFromRoster')

test('freezes only active learners, preserving fields + order', () => {
  const roster = [
    { id: 'a', fullName: 'Mary', learnerNumber: '1', gender: 'F', status: 'active' },
    { id: 'b', fullName: 'John', learnerNumber: '2', gender: 'M', status: 'transferred' },
    { id: 'c', fullName: 'Grace', learnerNumber: '3', gender: 'F', status: 'active' },
  ]
  const snap = snapshotFromRoster(roster)
  eq(snap.length, 2)
  eq(snap[0].rosterId, 'a')
  eq(snap[0].fullName, 'Mary')
  eq(snap[1].rosterId, 'c')
})

test('carries the learner\'s permanent id into the snapshot (null when there is none)', () => {
  const snap = snapshotFromRoster([
    { id: 'a', fullName: 'Mary', learnerId: 'lrn_1', status: 'active' },
    { id: 'b', fullName: 'John', status: 'active' },
  ])
  eq(snap[0].learnerId, 'lrn_1')
  eq(snap[1].learnerId, null)
})

// ── record computation ───────────────────────────────────────────

console.log('\ncomputeRecord')

const columns = [
  { key: 'maths', label: 'Maths', max: 50 },
  { key: 'eng', label: 'English', max: 50 },
]
const snapshot = [
  { rosterId: 'a', fullName: 'Mary', learnerNumber: '1' },
  { rosterId: 'b', fullName: 'John', learnerNumber: '2' },
  { rosterId: 'c', fullName: 'Grace', learnerNumber: '3' },
]
const marks = {
  a: { maths: 45, eng: 45 }, // 90 / 100 = 90% Excellent
  b: { maths: 45, eng: 45 }, // tie with Mary
  c: { maths: 20, eng: 20 }, // 40 / 100 = 40% fail
}

test('maxTotalOf sums column maxima', () => {
  eq(maxTotalOf(columns), 100)
})

test('per-learner total, percentage and grade', () => {
  const rows = computeRecordRows({ snapshot, columns, marks })
  const mary = rows.find((r) => r.rosterId === 'a')
  eq(mary.total, 90)
  eq(mary.percentage, 90)
  eq(mary.gradeLabel, 'Excellent')
  const grace = rows.find((r) => r.rosterId === 'c')
  eq(grace.total, 40)
  eq(grace.percentage, 40)
  eq(grace.gradeLabel, 'Needs Improvement')
})

test('dense-ranked positions (ties share a place)', () => {
  const rows = computeRecordRows({ snapshot, columns, marks })
  eq(rows.find((r) => r.rosterId === 'a').position, 1)
  eq(rows.find((r) => r.rosterId === 'b').position, 1)
  eq(rows.find((r) => r.rosterId === 'c').position, 2)
})

test('rows stay in snapshot order regardless of rank', () => {
  const rows = computeRecordRows({ snapshot, columns, marks })
  eq(rows.map((r) => r.rosterId).join(','), 'a,b,c')
})

test('class stats: average, highest, lowest, pass rate', () => {
  const { stats } = computeRecord({ snapshot, columns, marks })
  eq(stats.count, 3)
  eq(stats.highest, 90)
  eq(stats.lowest, 40)
  // percentages 90, 90, 40 → avg 73
  eq(stats.classAverage, 73)
  eq(stats.classAverageMark, 73) // totals 90,90,40 avg 73.3 → 73
  // 2 of 3 at/above 50% → 67
  eq(stats.passRate, 67)
})

test('empty record yields all-zero stats, not NaN', () => {
  const { rows, stats } = computeRecord({ snapshot: [], columns, marks: {} })
  eq(rows.length, 0)
  eq(stats.count, 0)
  eq(stats.classAverage, 0)
  eq(stats.passRate, 0)
  eq(stats.highest, 0)
  assert(!Number.isNaN(stats.lowest), 'lowest should not be NaN')
})

test('a blank beside other marks adds nothing, and a learner with none is not a 0', () => {
  const { rows } = computeRecord({ snapshot, columns, marks: { a: { maths: 50 } } })
  const mary = rows.find((r) => r.rosterId === 'a')
  eq(mary.total, 50)
  const john = rows.find((r) => r.rosterId === 'b')
  eq(john.sat, false)
  eq(john.total, null)
  eq(john.percentage, null)
  eq(john.position, null)
  eq(john.gradeLabel, '')
})

test('averages, pass rate, lowest and positions are over the learners with marks', () => {
  const cols = [{ key: 'm', label: 'Maths', max: 100 }]
  const snap = ['a', 'b', 'c', 'd'].map((id) => ({ rosterId: id, fullName: id }))
  const { rows, stats } = computeRecord({ snapshot: snap, columns: cols, marks: { a: { m: 80 }, c: { m: 0 }, d: { m: '' } } })
  eq(stats.count, 2)
  eq(stats.enrolled, 4)
  eq(stats.classAverage, 40)
  eq(stats.lowest, 0) // c really scored 0
  eq(stats.passRate, 50)
  eq(rows.map((r) => r.position).join(','), '1,,2,')
})

test('nothing marked yet gives a count of 0, whatever the class size', () => {
  const { stats } = computeRecord({ snapshot, columns, marks: {} })
  eq(stats.count, 0)
  eq(stats.enrolled, 3)
  eq(stats.classAverage, 0)
})

// ── add learner to existing record (new-learner sync) ────────────

console.log('\naddLearnerToRecord')

test('appends a learner and recomputes stats; old marks untouched', () => {
  const record = {
    columns,
    rosterSnapshot: [...snapshot],
    marks: { ...marks },
  }
  const before = computeRecord({ snapshot: record.rosterSnapshot, columns, marks: record.marks }).stats
  eq(before.count, 3)
  const { rosterSnapshot, stats, changed } = addLearnerToRecord(record, { rosterId: 'd', fullName: 'New Pupil', learnerNumber: '4', gender: 'M' })
  eq(changed, true)
  eq(rosterSnapshot.length, 4)
  // Enrolled, but not marked: no figure of the class moves because of them.
  eq(stats.enrolled, 4)
  eq(stats.count, 3)
  eq(stats.lowest, before.lowest)
  eq(stats.passRate, before.passRate)
  // Existing marks are unchanged in the snapshot/marks we passed in.
  eq(record.marks.a.maths, 45)
})

test('is idempotent — re-adding the same learner changes nothing', () => {
  const record = { columns, rosterSnapshot: [...snapshot], marks: { ...marks } }
  const { changed } = addLearnerToRecord(record, { rosterId: 'a', fullName: 'Mary', learnerNumber: '1', gender: 'F' })
  eq(changed, false)
})

// ── marks typed but not saved ────────────────────────────────────

console.log('\nmarks typed but not saved')

const { applyTyped, markDraftKey, readMarkDraft, settleMarkDraft, writeMarkDraft } =
  await import('../src/features/register/lib/markDraft.js')
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
const sheet = {
  columns: [{ key: 'p1', max: 30 }, { key: 'p2', max: 20 }],
  rosterSnapshot: [{ rosterId: 'a' }, { rosterId: 'b' }],
  marks: { a: { p1: 12 } },
}

test('a mark over the maximum is kept as typed, never saved, and never removes a good one', () => {
  const { live, toSave, wrong, unsaved } = applyTyped({ a: { p1: '45' }, b: { p1: '7' } }, sheet.marks, sheet.columns)
  eq(wrong.length, 1)
  eq(wrong[0].text, '45')
  eq(toSave.a.p1, 12)
  eq(live.a.p1, undefined)
  eq(toSave.b.p1, 7)
  eq(unsaved.a.p1, '45')
})

test('a draft offers back only what the saved record does not hold', () => {
  const key = markDraftKey('t1', 'c1', 'r1')
  const typed = { a: { p1: '12', p2: '45' }, b: { p1: '0' }, gone: { p1: '3' } }
  writeMarkDraft(key, typed)
  const draft = readMarkDraft(key, sheet)
  eq(draft.count, 2)
  eq(JSON.stringify(draft.cells), '{"a":{"p2":"45"},"b":{"p1":"0"}}')
  // A save the server confirms later clears its own cells and no others.
  settleMarkDraft(key, sheet, { a: { p1: 12 }, b: { p1: 0 } })
  eq(readMarkDraft(key, sheet).count, 1)
  settleMarkDraft(key, sheet, { a: { p1: 12, p2: 45 } })
  eq(readMarkDraft(key, sheet).count, 1, 'a mark that is too high is never counted as saved')
  writeMarkDraft(key, {})
  eq(readMarkDraft(key, sheet), null)
})

test('a draft is one teacher and one record, and is not kept for ever', () => {
  eq(markDraftKey('', 'c1', 'r1'), null)
  const key = markDraftKey('t2', 'c1', 'r1')
  writeMarkDraft(key, { b: { p1: '7' } }, Date.now() - 31 * 24 * 60 * 60 * 1000)
  eq(readMarkDraft(key, sheet), null)
})

// ── summary ──────────────────────────────────────────────────────

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log('\nFailures:')
  failures.forEach((f) => console.log(`  - ${f.name}: ${f.message}`))
  process.exit(1)
}
