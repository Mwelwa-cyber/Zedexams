/**
 * src/features/papers/lib/papersListCore.test.js → test:papers-list
 *
 * Plain node. The Z-Study past papers list: grouped by year, one row per
 * subject, the source switch, and the line under each paper.
 */
import assert from 'node:assert/strict'
import {
  ALL, sourceKey, sourceOptions, paperMeta, subjectLine, countLine,
  narrowPapers, groupPapers, subjectChips, carryOnPaper,
  summarizeMyPapers, paperStatus, readListChoices, writeListChoices,
  yearsLine,
} from './papersListCore.js'

let failures = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failures += 1
    console.error(`  ✗ ${name}\n    ${err.message}`)
  }
}

const P = [
  { id: 'm25', subject: 'mathematics', year: 2025, source: 'ecz', paperNumber: 1, quizId: 'q1', quizStatus: 'attached', questionCount: 50 },
  { id: 'm25p', subject: 'mathematics', year: 2025, source: 'prisca', paperNumber: 'mock', quizId: 'q2', quizStatus: 'attached', questionCount: 50 },
  { id: 'e25', subject: 'english', year: 2025, source: 'prisca', paperNumber: 'mock' },
  { id: 'm24', subject: 'mathematics', year: 2024, source: 'ecz', paperNumber: 1, quizId: 'q3', quizStatus: 'attached' },
  { id: 's23', subject: 'science', year: 2023, source: 'school_mock' },
]
const order = ['english', 'mathematics', 'science']
const labelOf = (s) => ({ english: 'English', mathematics: 'Mathematics', science: 'Integrated Science' }[s] || s)

test('a paper is filed as ECZ or under its own mock publisher', () => {
  assert.equal(sourceKey(P[0]), 'ecz')
  assert.equal(sourceKey(P[1]), 'prisca')
  assert.equal(sourceKey(P[4]), 'school_mock')
})

test('the switch: All, ECZ, then each mock publisher by name', () => {
  assert.deepEqual(sourceOptions(P).map((o) => o.label), ['All', 'ECZ', 'PRISCA mock', 'School mock'])
  assert.deepEqual(sourceOptions([]).map((o) => o.id), [ALL])
})

test('under a paper: its quiz, or that it is read only', () => {
  assert.equal(paperMeta(P[0], 90), '50 questions · 90 min')
  assert.equal(paperMeta(P[3], null), 'Quiz ready')
  assert.equal(paperMeta(P[2], 90), 'Read only, quiz coming soon')
})

test('a subject row counts its papers and names their sources', () => {
  assert.equal(subjectLine([P[0], P[1]]), '2 papers · ECZ and PRISCA mock')
  assert.equal(subjectLine([P[3]]), '1 paper · ECZ')
  assert.equal(countLine(1), '1 paper')
  assert.equal(countLine(18), '18 papers · newest first')
  assert.equal(countLine(18, '7'), '18 papers · Grade 7 · newest first')
  assert.equal(countLine(0, '7'), '0 papers · Grade 7')
})

test('the switch, the year and the subject chip narrow the list', () => {
  assert.deepEqual(narrowPapers(P, { source: 'ecz' }).map((p) => p.id), ['m25', 'm24'])
  assert.deepEqual(narrowPapers(P, { year: 2025, subject: 'mathematics' }).map((p) => p.id), ['m25', 'm25p'])
  assert.equal(narrowPapers(P).length, 5)
})

test('grouped by year, newest first, subjects in order, ECZ before mocks', () => {
  const groups = groupPapers(P, { subjectOrder: order, labelOf })
  assert.deepEqual(groups.map((g) => [g.year, g.note]), [[2025, '3 papers'], [2024, '1 paper'], [2023, '1 paper']])
  assert.deepEqual(groups[0].subjects.map((s) => [s.label, s.line]), [
    ['English', '1 paper · PRISCA mock'],
    ['Mathematics', '2 papers · ECZ and PRISCA mock'],
  ])
  assert.deepEqual(groups[0].subjects[1].papers.map((p) => p.id), ['m25', 'm25p'])
})

test('a paper with no year goes last', () => {
  const groups = groupPapers([{ id: 'x', subject: 'english' }, P[3]], { subjectOrder: order, labelOf })
  assert.deepEqual(groups.map((g) => g.year), [2024, null])
})

test('the subject chips are the subjects in the archive, in order', () => {
  assert.deepEqual(subjectChips(P, { subjectOrder: order, labelOf }).map((c) => c.label), ['English', 'Mathematics', 'Integrated Science'])
})

test('carry on: the most recently opened paper still in the archive', () => {
  assert.equal(carryOnPaper(['gone', 'm24', 'm25'], P).id, 'm24')
  assert.equal(carryOnPaper([], P), null)
})

test('my record: the best finished score on each paper, rounded', () => {
  const { best } = summarizeMyPapers({
    submitted: [
      { paperId: 'm25', score: { percent: 61.4 } },
      { paperId: 'm25', score: { percent: 67.6 } },
      { paperId: 'm24', score: { percent: 40 } },
      { paperId: 'bad' },
      { score: { percent: 90 } },
    ],
  })
  assert.deepEqual(best, { m25: 68, m24: 40 })
})

test('my record: where to carry on, from practice or a live exam', () => {
  const now = 1_000_000
  const { progress } = summarizeMyPapers({
    practice: [
      { paperId: 'm25', lastQuestionN: 12, answered: { a: 0, b: 1 } },
      { paperId: 'e25', answered: { a: 0, b: 1, c: 2 } },
      { paperId: 'empty', lastQuestionN: 4, answered: {} },
    ],
    live: [
      { paperId: 'm24', answers: { a: 1 }, expiresAtMs: now + 60_000 },
      { paperId: 'old', answers: { a: 1 }, expiresAtMs: now - 1 },
    ],
  }, now)
  // Both paths read "carry on from" as the question after those answered.
  // Practice used to take `lastQuestionN` (the question just answered, and on
  // the offline path the OPTION index plus one), one behind the exam path.
  assert.deepEqual(progress, { m25: 3, e25: 4, m24: 2 })
})

test('my record: a finished practice run and a live PRACTICE attempt are not "carry on"', () => {
  const now = 1_000_000
  const { progress, practised } = summarizeMyPapers({
    practice: [
      { paperId: 'blank', answered: {}, finished: true },
      { paperId: 'done', answered: { a: 0, b: 1 }, finished: true },
      { paperId: 'half', answered: { a: 0, b: 1 }, finished: false },
    ],
    live: [
      // Practice has no clock (expiresAtMs null); its cursor is the practice doc.
      { paperId: 'prac', mode: 'practice', answers: { a: 1, b: 2 }, expiresAtMs: null },
      { paperId: 'exam', mode: 'exam', answers: { a: 1 }, expiresAtMs: now + 60_000 },
    ],
  }, now)
  assert.deepEqual(progress, { half: 3, exam: 2 })
  // The finished one is Practised; one finished with nothing answered is not.
  assert.deepEqual(practised, { done: { answered: 2, at: 0 } })
})

test('the pill: a cursor past the paper\'s last question is a finished run, not "Question N"', () => {
  // m25 has 50 questions; a practice saved before runs were marked finished
  // reads as 51 once every question is answered.
  assert.deepEqual(paperStatus(P[0], { progress: { m25: 51 } }), { kind: 'new', text: 'New' })
  assert.deepEqual(paperStatus(P[0], { progress: { m25: 50 } }), { kind: 'progress', text: 'Question 50' })
})

test('the pill: best wins, then a run in progress, then new; no quiz is read only', () => {
  const mine = { best: { m25: 68 }, progress: { m25: 3, m24: 12, e25: 5 } }
  assert.deepEqual(paperStatus(P[0], mine), { kind: 'best', text: 'Best 68%' })
  assert.deepEqual(paperStatus(P[3], mine), { kind: 'progress', text: 'Question 12' })
  assert.deepEqual(paperStatus(P[1], mine), { kind: 'new', text: 'New' })
  assert.deepEqual(paperStatus(P[2], mine), { kind: 'read', text: 'Read only' })
  assert.deepEqual(paperStatus(P[1]), { kind: 'new', text: 'New' })
})

test('the choices in the address: read back as written, and nonsense is "all"', () => {
  const none = { year: 'all', source: 'all', subject: 'all', saved: false, query: '' }
  assert.deepEqual(readListChoices(new URLSearchParams('')), { ...none, year: ALL, source: ALL, subject: ALL })
  const kept = writeListChoices(new URLSearchParams('grade=12&carryOn=1'), { year: 2024, source: 'prisca', subject: 'english', saved: true, query: ' maths ' })
  assert.equal(kept.get('grade'), '12')
  assert.equal(kept.get('carryOn'), '1')
  assert.deepEqual(readListChoices(kept, { sources: ['prisca'], subjects: ['english'] }),
    { year: 2024, source: 'prisca', subject: 'english', saved: true, query: 'maths' })
  // Not offered here (another grade, an old link): all, not an empty list.
  assert.equal(readListChoices(kept, { sources: ['ecz'], subjects: [] }).source, ALL)
  assert.equal(readListChoices(kept, { sources: ['ecz'], subjects: [] }).subject, ALL)
  assert.equal(readListChoices(new URLSearchParams('year=20')).year, ALL)
  assert.equal(writeListChoices(kept, { year: ALL, source: ALL, subject: ALL, saved: false, query: '' }).toString(), 'grade=12&carryOn=1')
})

test('a search that finds nothing names the years there are', () => {
  assert.equal(yearsLine([2025, 2024, 2023]), 'We have 2023, 2024 and 2025.')
  assert.equal(yearsLine([2025]), 'We have 2025.')
  assert.equal(yearsLine([2015, 2016, 2017, 2018, 2020]), 'We have papers from 2015 to 2020.')
  assert.equal(yearsLine([]), '')
})

if (failures) {
  console.error(`papers list — ${failures} failed`)
  process.exit(1)
}
console.log('papers list — all passed')
