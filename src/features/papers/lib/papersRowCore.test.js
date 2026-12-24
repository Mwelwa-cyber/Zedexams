/**
 * src/features/papers/lib/papersRowCore.test.js → test:papers-rows
 *
 * Plain node. The Papers list rows (names, the one time, the read-only line,
 * one-paper subject rows, which rows are open) and the Carry on card.
 */
import assert from 'node:assert/strict'
import {
  READ_ONLY_LINE, firstOpenKey, minutesText, opensDirectly, paperLine, paperMinutes,
  paperRowName, rowIsOpen, showsPill,
} from './papersRowCore.js'
import {
  carryOnHref, carryOnLine, carryOnModeFromSearch, carryOnPaperHref, carryOnRun, modeFromSearch, toMillis,
} from './carryOnCore.js'
import { resolveExamSpec } from '../../../utils/paperExamSpec.js'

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

// Grade 7 Social Studies ECZ 2018 as the index now carries it: recorded 60
// minutes. The ECZ table says 75 for the subject, which is what the list showed.
const SS18 = { id: 'ss18', grade: '7', subject: 'social-studies', year: 2018, source: 'ecz', quizId: 'q', quizStatus: 'attached', durationMinutes: 60 }

console.log('Papers list rows')

test('the list shows the paper\'s own time, the same number the paper page shows', () => {
  assert.deepEqual(paperMinutes(SS18), { minutes: 60, exact: true })
  assert.equal(paperLine(SS18), '60 min')
  // One resolver: what the paper page / cover reads for the same paper.
  assert.equal(resolveExamSpec({ paper: SS18 }).durationMinutes, 60)
})

test('a printed time is exact; the subject\'s ECZ length says "about"', () => {
  assert.equal(paperLine({ ...SS18, durationMinutes: undefined, printedSpec: { durationMinutes: 60 } }), '60 min')
  assert.equal(paperLine({ ...SS18, durationMinutes: undefined }), 'about 75 min')
})

test('no time is printed when nothing about the paper states one', () => {
  const unknown = { id: 'x', grade: '12', subject: 'mathematics', quizId: 'q', quizStatus: 'attached' }
  assert.equal(paperMinutes(unknown), null)
  assert.equal(paperLine(unknown), 'Quiz ready')
  assert.equal(minutesText(null), '')
})

test('a question count leads the line when the paper has one', () => {
  assert.equal(paperLine({ ...SS18, questionCount: 50 }), '50 questions · 60 min')
})

test('a paper with no ready quiz says read only once, and gets no pill', () => {
  const off = { ...SS18, quizStatus: 'pending', quizId: null, quizOff: true }
  assert.equal(paperLine(off), READ_ONLY_LINE)
  assert.equal(showsPill({ kind: 'read', text: 'Read only' }), false)
  assert.equal(showsPill({ kind: 'new', text: 'New' }), true)
  assert.equal(showsPill({ kind: 'best', text: 'Best 68%' }), true)
})

test('a row is named by source and year, never a bare "Paper"', () => {
  assert.equal(paperRowName(SS18), 'ECZ 2018')
  assert.equal(paperRowName({ ...SS18, paperNumber: 2 }), 'ECZ 2018 · Paper 2')
  assert.equal(paperRowName({ source: 'prisca', year: 2026, paperNumber: 'mock' }), 'PRISCA mock 2026')
  assert.equal(paperRowName({ source: 'ecz', year: 2025, session: 'october' }), 'ECZ October')
})

test('a subject row with one paper opens it directly; two or more expand', () => {
  assert.equal(opensDirectly({ papers: [SS18] }), true)
  assert.equal(opensDirectly({ papers: [SS18, { id: 'b' }] }), false)
  assert.equal(opensDirectly({ papers: [] }), false)
})

test('first paint opens the newest year\'s first subject with more than one paper', () => {
  const groups = [{ year: 2025, subjects: [{ subject: 'english', papers: [1] }, { subject: 'mathematics', papers: [1, 2] }] }]
  assert.equal(firstOpenKey(groups), '2025|mathematics')
  assert.equal(firstOpenKey([{ year: 2025, subjects: [{ subject: 'english', papers: [1] }] }]), null)
  assert.equal(firstOpenKey([]), null)
})

test('a tapped row closes even while a search or subject filter is on', () => {
  // The bug: `openAll || open[key]` meant a filtered row could never close.
  assert.equal(rowIsOpen({ key: 'a', open: {}, openAll: true }), true)
  assert.equal(rowIsOpen({ key: 'a', open: { a: false }, openAll: true }), false)
  assert.equal(rowIsOpen({ key: 'b', open: { a: false }, openAll: true }), true)
  assert.equal(rowIsOpen({ key: 'a', open: {}, firstKey: 'a' }), true)
  assert.equal(rowIsOpen({ key: 'a', open: { b: true }, firstKey: 'a' }), false)
})

console.log('Carry on')

const NOW = 1_800_000_000_000
const papers = [
  SS18,
  { id: 'm23', grade: '7', subject: 'mathematics', year: 2023, source: 'ecz', quizId: 'q2', quizStatus: 'attached' },
  { id: 'off', grade: '7', subject: 'science', year: 2020, source: 'ecz', quizId: null, quizStatus: 'pending', quizOff: true },
]

test('nothing to continue → no card', () => {
  assert.equal(carryOnRun({ submitted: [], live: [], practice: [] }, papers, NOW), null)
  assert.equal(carryOnRun(null, papers, NOW), null)
})

test('an exam under way is carried on at the next question, in exam mode', () => {
  const run = carryOnRun({ live: [{ paperId: 'ss18', mode: 'exam', status: 'in_progress', expiresAtMs: NOW + 60_000, startedAtMs: NOW - 1000, answers: { a: 1, b: 2 }, score: { total: 50 } }] }, papers, NOW)
  assert.equal(run.paper.id, 'ss18')
  assert.equal(run.mode, 'exam')
  assert.equal(run.question, 3)
  // Carry on opens the paper first (owner, 2026-12-20); the quiz link is kept for its quiz card.
  assert.equal(run.href, '/papers/ss18?carryOn=exam')
  assert.equal(run.quizHref, '/papers/ss18/quiz?mode=exam')
  assert.equal(run.answered, 2)
  // An exam is answered in any order, so it says how many are answered.
  assert.equal(carryOnLine(run), 'Exam · 2 of 50 answered')
  assert.equal(carryOnLine({ mode: 'exam', answered: 0, total: null }), 'Exam · 0 answered')
})

test('an exam whose clock ran out is not offered', () => {
  const run = carryOnRun({ live: [{ paperId: 'ss18', mode: 'exam', expiresAtMs: NOW - 1, answers: { a: 1 } }] }, papers, NOW)
  assert.equal(run, null)
})

test('a practice run with answers and questions to go opens in practice mode', () => {
  const run = carryOnRun({ live: [{ paperId: 'm23', mode: 'practice', expiresAtMs: null, answers: { a: 0 }, score: { total: 60 } }] }, papers, NOW)
  assert.equal(run.mode, 'practice')
  assert.equal(run.href, '/papers/m23?carryOn=practice')
  assert.equal(run.quizHref, '/papers/m23/quiz?mode=practice')
  assert.equal(carryOnLine(run), 'Practice · question 2 of 60')
})

test('a practice run with every question answered, or none, is not offered', () => {
  assert.equal(carryOnRun({ live: [{ paperId: 'm23', mode: 'practice', answers: { a: 0, b: 1 }, score: { total: 2 } }] }, papers, NOW), null)
  assert.equal(carryOnRun({ live: [{ paperId: 'm23', mode: 'practice', answers: {}, score: { total: 2 } }] }, papers, NOW), null)
})

test('a paper whose quiz is off or gone is never offered', () => {
  assert.equal(carryOnRun({ live: [{ paperId: 'off', mode: 'exam', expiresAtMs: NOW + 1, answers: {} }] }, papers, NOW), null)
  assert.equal(carryOnRun({ live: [{ paperId: 'not-listed', mode: 'exam', expiresAtMs: NOW + 1 }] }, papers, NOW), null)
})

test('a practice cursor counts only while the paper is unfinished since', () => {
  const cursor = { paperId: 'm23', answered: { a: 1, b: 0 }, lastQuestionN: 7, updatedAt: { toMillis: () => NOW - 5000 } }
  const open = carryOnRun({ practice: [cursor] }, papers, NOW)
  assert.equal(open.mode, 'practice')
  assert.equal(open.question, 7)
  const finishedAfter = carryOnRun({ practice: [cursor], submitted: [{ paperId: 'm23', submittedAtMs: NOW - 1000 }] }, papers, NOW)
  assert.equal(finishedAfter, null)
  const finishedBefore = carryOnRun({ practice: [cursor], submitted: [{ paperId: 'm23', submittedAtMs: NOW - 9000 }] }, papers, NOW)
  assert.equal(finishedBefore.paper.id, 'm23')
})

test('a practice cursor for a run that is over is not offered', () => {
  const answered = { a: 1, b: 0 }
  assert.equal(carryOnRun({ practice: [{ paperId: 'm23', answered, finished: true }] }, papers, NOW), null)
  // Saved before runs were marked finished: every question answered.
  const short = papers.map((p) => (p.id === 'm23' ? { ...p, questionCount: 2 } : p))
  assert.equal(carryOnRun({ practice: [{ paperId: 'm23', answered }] }, short, NOW), null)
  assert.equal(carryOnRun({ practice: [{ paperId: 'm23', answered: { a: 1 } }] }, short, NOW).mode, 'practice')
})

test('without premium a practice run ends with the free questions', () => {
  const answers = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`q${i}`, 0]))
  const live = (n) => ({ live: [{ paperId: 'm23', mode: 'practice', expiresAtMs: null, answers: answers(n), score: { total: 50 } }] })
  const saved = (n) => ({ practice: [{ paperId: 'm23', answered: answers(n), lastQuestionN: n, finished: false }] })
  for (const record of [live, saved]) {
    // Question 31 is locked for them, so it is never offered.
    assert.equal(carryOnRun(record(30), papers, NOW), null)
    assert.equal(carryOnRun(record(29), papers, NOW).mode, 'practice')
    assert.equal(carryOnRun(record(30), papers, NOW, { unlocked: true }).mode, 'practice')
  }
  assert.equal(carryOnRun(live(30), papers, NOW, { unlocked: true }).question, 31)
  // An exam is never cut short: it needs the whole paper to start.
  assert.ok(carryOnRun({ live: [{ paperId: 'm23', mode: 'exam', expiresAtMs: NOW + 60_000, answers: answers(30), score: { total: 50 } }] }, papers, NOW))
})

test('the newest run wins', () => {
  const run = carryOnRun({
    live: [{ paperId: 'ss18', mode: 'exam', expiresAtMs: NOW + 60_000, startedAtMs: NOW - 9000, answers: {} }],
    practice: [{ paperId: 'm23', answered: { a: 1 }, updatedAt: { toMillis: () => NOW - 1000 } }],
  }, papers, NOW)
  assert.equal(run.paper.id, 'm23')
})

test('the quiz cover reads its mode from the link', () => {
  assert.equal(modeFromSearch('?mode=practice'), 'practice')
  assert.equal(modeFromSearch('?mode=exam'), 'exam')
  assert.equal(modeFromSearch(''), 'exam')
  assert.equal(modeFromSearch('?mode=nonsense'), 'exam')
  assert.equal(carryOnHref('p', 'weird'), '/papers/p/quiz?mode=exam')
})

test('Carry on opens the paper page, never the quiz, and the page reads the run back', () => {
  assert.equal(carryOnPaperHref({ id: 'p' }, 'practice'), '/papers/p?carryOn=practice')
  assert.equal(carryOnPaperHref({ id: 'p', slug: 'grade-7-maths-2016' }, 'exam'), '/papers/p/grade-7-maths-2016?carryOn=exam')
  assert.equal(carryOnPaperHref({ id: 'p' }, 'weird'), '/papers/p?carryOn=exam')
  assert.ok(!carryOnPaperHref({ id: 'p' }, 'exam').includes('/quiz'))
  assert.equal(carryOnModeFromSearch('?carryOn=practice'), 'practice')
  assert.equal(carryOnModeFromSearch(new URLSearchParams('carryOn=exam')), 'exam')
  // Opened any other way: no run, so the paper page says Start quiz.
  assert.equal(carryOnModeFromSearch(''), null)
  assert.equal(carryOnModeFromSearch('?carryOn=nonsense'), null)
})

test('toMillis reads Timestamps, Dates, numbers and {seconds}', () => {
  assert.equal(toMillis(5), 5)
  assert.equal(toMillis({ toMillis: () => 7 }), 7)
  assert.equal(toMillis(new Date(9)), 9)
  assert.equal(toMillis({ seconds: 2 }), 2000)
  assert.equal(toMillis(null), null)
  assert.equal(toMillis('x'), null)
})

if (failures) {
  console.error(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nall passing')
