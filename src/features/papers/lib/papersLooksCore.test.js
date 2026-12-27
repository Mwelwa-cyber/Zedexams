/**
 * src/features/papers/lib/papersLooksCore.test.js → test:papers-looks
 *
 * Plain node. The Papers list's two looks (phone: a clear list by year;
 * computer: paper covers): which papers a year holds and in what order, what
 * each card says, which one button it carries, and the Carry on card's
 * "last opened" time.
 */
import assert from 'node:assert/strict'
import {
  CARD_KIND, COMPUTER_QUERY, cardCoverUrl, cardDetail, cardState, cardTitle, carryOnSubline, lastOpenedText,
  paperCard, yearHeading, yearPapers,
} from './papersLooksCore.js'
import { groupPapers, summarizeMyPapers } from './papersListCore.js'
import { carryOnRun, carryOnRuns } from './carryOnCore.js'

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

const ORDER = ['english', 'mathematics', 'science', 'social-studies']
const LABEL = { english: 'English', mathematics: 'Mathematics', science: 'Integrated Science', 'social-studies': 'Social Studies' }
const labelOf = (s) => LABEL[s] || s

const M25 = { id: 'm25', grade: '7', subject: 'mathematics', year: 2025, source: 'ecz', paperNumber: 1, quizId: 'q1', quizStatus: 'attached', questionCount: 50, durationMinutes: 60 }
const M25B = { id: 'm25b', grade: '7', subject: 'mathematics', year: 2025, source: 'ecz', paperNumber: 2, quizId: 'q4', quizStatus: 'attached', questionCount: 40 }
const M25P = { id: 'm25p', grade: '7', subject: 'mathematics', year: 2025, source: 'prisca', paperNumber: 'mock', quizStatus: 'pending' }
const E25 = { id: 'e25', grade: '7', subject: 'english', year: 2025, source: 'ecz', paperNumber: 1, quizId: 'q2', quizStatus: 'attached', questionCount: 60 }
const S23 = { id: 's23', grade: '7', subject: 'science', year: 2023, source: 'ecz', paperNumber: 1, quizId: 'q3', quizStatus: 'attached', questionCount: 60 }

const groups = groupPapers([M25P, S23, M25, E25, M25B], { subjectOrder: ORDER, labelOf })

console.log('Papers list looks')

test('the computer layout starts where the learner shell puts its sidebar', () => {
  assert.equal(COMPUTER_QUERY, '(min-width: 1000px)')
})

test('a year lists every paper, in curriculum order, official before mock', () => {
  assert.deepEqual(groups.map((g) => g.year), [2025, 2023])
  const ids = yearPapers(groups[0]).map((e) => e.paper.id)
  assert.deepEqual(ids, ['e25', 'm25', 'm25b', 'm25p'])
  assert.deepEqual(yearHeading(groups[0]), { title: '2025', count: 4, note: '4 papers' })
  assert.deepEqual(yearHeading({ year: null, count: 1 }), { title: 'Other papers', count: 1, note: '1 paper' })
})

test('the paper number shows only beside another paper of the same subject and source', () => {
  const byId = Object.fromEntries(yearPapers(groups[0]).map((e) => [e.paper.id, e.showNumber]))
  assert.deepEqual(byId, { e25: false, m25: true, m25b: true, m25p: false })
  assert.equal(cardDetail(M25, { showNumber: true }), 'Paper 1 · 50 questions · 60 min')
  assert.ok(!cardDetail(E25).includes('Paper 1'))
})

test('a card is named by subject and year', () => {
  assert.equal(cardTitle('Mathematics', M25), 'Mathematics 2025')
  assert.equal(cardTitle('Mathematics', { ...M25, year: null }), 'Mathematics')
  assert.equal(cardTitle('', { id: 'x' }), 'Paper')
})

test('the time is the paper\'s own, and "about" when the paper does not state one', () => {
  assert.equal(cardDetail({ ...S23, durationMinutes: 60 }), '60 questions · 60 min')
  assert.match(cardDetail(S23), /^60 questions · about \d+ min$/)
  assert.equal(cardDetail({ ...S23, questionCount: null, durationMinutes: 60 }), '60 min')
})

test('a paper with no ready quiz says read only and offers the paper, never a Start', () => {
  assert.equal(cardDetail(M25P), 'Read only, quiz coming soon')
  const s = cardState(M25P, { best: 80, run: { href: '/x', question: 3 } })
  assert.equal(s.kind, CARD_KIND.READ)
  assert.equal(s.text, '')
  assert.deepEqual(s.action, { label: 'Read paper', href: '/papers/m25p', primary: false })
  // A quiz switched off is published as pending by the index.
  assert.equal(cardState({ ...M25, quizId: null, quizStatus: 'pending' }).kind, CARD_KIND.READ)
  // "attached" with no quiz id is not a quiz.
  assert.equal(cardState({ ...M25, quizId: '' }).kind, CARD_KIND.READ)
})

test('a quiz paper the learner has not touched offers Open, which opens the paper, not its quiz', () => {
  // Owner, 2026-12-20: Start on the list went straight into the quiz; it is
  // supposed to open the past paper. The quiz starts from the paper's page.
  const s = cardState(M25)
  assert.equal(s.kind, CARD_KIND.NEW)
  assert.equal(s.text, 'Not started')
  assert.equal(s.percent, 0)
  assert.deepEqual(s.action, { label: 'Open', href: '/papers/m25', primary: false })
  assert.ok(!s.action.href.includes('/quiz'))
  assert.notEqual(s.action.label, 'Start')
})

test('a best score shows with Try again, and fills the bar to the score', () => {
  const s = cardState(M25, { best: 68.4 })
  assert.equal(s.kind, CARD_KIND.BEST)
  assert.equal(s.text, 'Best 68%')
  assert.equal(s.percent, 68)
  assert.deepEqual(s.action, { label: 'Try again', href: '/papers/m25/quiz', primary: false })
  assert.equal(cardState(M25, { best: 0 }).text, 'Best 0%')
})

test('a run to carry on wins, with where they stopped and how far along it is', () => {
  const run = { href: '/papers/m25/quiz?mode=exam', question: 24, total: 60 }
  const s = cardState(M25, { best: 70, run })
  assert.equal(s.kind, CARD_KIND.RUN)
  assert.equal(s.text, 'Question 24 of 60')
  assert.equal(s.percent, 38)
  assert.deepEqual(s.action, { label: 'Carry on', href: '/papers/m25/quiz?mode=exam', primary: true })
  // A practice cursor carries no total: the paper's own count stands in.
  assert.equal(cardState(M25, { run: { href: '/p', question: 12, total: null } }).text, 'Question 12 of 50')
  // And with no count anywhere, just the question.
  assert.equal(cardState({ ...M25, questionCount: null }, { run: { href: '/p', question: 4 } }).text, 'Question 4')
})

test('an exam under way says how many are answered, because order is free', () => {
  const s = cardState(M25, { run: { href: '/p', mode: 'exam', question: 6, answered: 5, total: 50 } })
  assert.equal(s.text, '5 of 50 answered')
  assert.equal(s.percent, 10)
})

test('a finished practice run reads Practised, below a best score and above Not started', () => {
  const whole = cardState(M25, { practised: { answered: 50 } })
  assert.equal(whole.kind, CARD_KIND.PRACTISED)
  assert.equal(whole.text, 'Practised')
  assert.deepEqual(whole.action, { label: 'Practise again', href: '/papers/m25/quiz?mode=practice', primary: false })
  // A learner without premium practised only the free questions.
  assert.equal(cardState(M25, { practised: { answered: 30 } }).text, 'Free part practised')
  assert.equal(cardState(M25, { practised: { answered: 30 }, unlocked: true }).text, 'Practised')
  // A short paper is free in full.
  assert.equal(cardState({ ...M25, questionCount: 20 }, { practised: { answered: 19 } }).text, 'Practised')
  assert.equal(cardState(M25, { best: 40, practised: { answered: 50 } }).kind, CARD_KIND.BEST)
  const run = { href: '/p', mode: 'practice', question: 4, total: 50 }
  assert.equal(cardState(M25, { run, practised: { answered: 50 } }).kind, CARD_KIND.RUN)
  const card = paperCard({ paper: M25, label: 'Mathematics' }, { practised: { m25: { answered: 50 } } })
  assert.equal(card.text, 'Practised')
})

test('without a question count, a run that stopped at the free questions reads Free part practised', () => {
  // What an index entry built before `questionCount` was carried looks like.
  const listed = { ...M25, questionCount: undefined }
  const free = cardState(listed, { practised: { answered: 30 } })
  assert.equal(free.text, 'Free part practised')
  // How much of the paper that was is not known, so no full bar claims all of it.
  assert.equal(free.percent, null)
  // A paper may state its own free questions.
  assert.equal(cardState({ ...listed, freeSet: { toQuestion: 20 } }, { practised: { answered: 20 } }).text, 'Free part practised')
  // Shorter than the free questions: the whole paper. Longer: done with premium.
  assert.equal(cardState(listed, { practised: { answered: 20 } }).text, 'Practised')
  assert.equal(cardState(listed, { practised: { answered: 50 } }).text, 'Practised')
  assert.equal(cardState(listed, { practised: { answered: 30 }, unlocked: true }).text, 'Practised')
  assert.equal(cardState(M25, { practised: { answered: 30 } }).percent, 60)
})

test('every free question answered but never closed: nothing to carry on, and not Not started', () => {
  const answered = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`q${i}`, 0]))
  const record = {
    live: [{ paperId: 'm25', mode: 'practice', status: 'in_progress', expiresAtMs: null, answers: answered, score: { total: 50 } }],
    practice: [{ paperId: 'm25', lastQuestionN: 30, answered, finished: false }],
  }
  const { practising } = summarizeMyPapers(record)
  const entry = { paper: M25, label: 'Mathematics' }
  const free = paperCard(entry, { practising, runs: carryOnRuns(record, [M25], 5000, { unlocked: false }) })
  assert.equal(free.text, 'Free part practised')
  assert.equal(free.action.label, 'Practise again')
  // With premium, question 31 is theirs to answer.
  const paid = paperCard(entry, { practising, unlocked: true, runs: carryOnRuns(record, [M25], 5000, { unlocked: true }) })
  assert.equal(paid.text, 'Question 31 of 50')
  assert.equal(paid.action.label, 'Carry on')
})

test('a card carries the cover picture only when it is a Storage URL', () => {
  const url = 'https://firebasestorage.googleapis.com/v0/b/x/o/c.jpg?alt=media'
  assert.equal(cardCoverUrl({ coverUrl: url }), url)
  assert.equal(cardCoverUrl({ coverTop: { url } }), url)
  assert.equal(cardCoverUrl({ coverUrl: 'https://evil.example/c.jpg' }), '')
  assert.equal(cardCoverUrl({}), '')
  const card = paperCard({ paper: { ...M25, coverUrl: url }, label: 'Mathematics' })
  assert.equal(card.coverUrl, url)
  assert.equal(paperCard({ paper: M25, label: 'Mathematics' }).coverUrl, '')
})

test('paperCard joins the record: best from the summary, Carry on only from a real run', () => {
  const entries = yearPapers(groups[0])
  const record = {
    submitted: [{ paperId: 'e25', score: { percent: 81 } }],
    live: [{ paperId: 'm25', mode: 'exam', status: 'in_progress', startedAtMs: 1000, expiresAtMs: 10_000, answers: { a: 0, b: 1 }, score: { total: 50 } }],
    // A run on a read-only paper is never offered.
    practice: [{ paperId: 'm25p', lastQuestionN: 3, answered: { a: 0 } }],
  }
  const runs = carryOnRuns(record, [M25, M25B, M25P, E25], 5000)
  assert.deepEqual([...runs.keys()], ['m25'])
  const cards = Object.fromEntries(entries.map((e) => [e.paper.id, paperCard(e, { best: { e25: 81 }, runs })]))
  assert.equal(cards.e25.text, 'Best 81%')
  assert.equal(cards.e25.title, 'English 2025')
  assert.deepEqual(cards.e25.source, { text: 'ECZ', official: true })
  assert.equal(cards.m25.action.label, 'Carry on')
  // Carry on opens the paper first, carrying the run's mode (owner, 2026-12-20).
  assert.equal(cards.m25.action.href, '/papers/m25?carryOn=exam')
  assert.equal(cards.m25.text, '2 of 50 answered')
  assert.equal(cards.m25b.action.label, 'Open')
  assert.equal(cards.m25b.action.href, cards.m25b.readHref)
  assert.equal(cards.m25p.kind, CARD_KIND.READ)
  assert.equal(cards.m25p.source.official, false)
  assert.equal(cards.m25.readHref, '/papers/m25')
  assert.equal(cards.m25.name, 'Mathematics 2025, ECZ, Paper 1')
  assert.equal(cards.e25.name, 'English 2025, ECZ')
  assert.equal(cards.m25p.name, 'Mathematics 2025, PRISCA mock')
})

test('carryOnRuns keeps one run per paper, the newest, and carryOnRun is the newest of all', () => {
  const record = {
    submitted: [],
    live: [{ paperId: 'm25', mode: 'exam', status: 'in_progress', startedAtMs: 100, expiresAtMs: 99_999, answers: {} }],
    practice: [
      { paperId: 'e25', lastQuestionN: 5, answered: { a: 0 }, updatedAt: 300 },
      { paperId: 's23', lastQuestionN: 9, answered: { a: 0 }, updatedAt: 200 },
    ],
  }
  const runs = carryOnRuns(record, [M25, E25, S23], 1000)
  assert.deepEqual([...runs.keys()], ['e25', 's23', 'm25'])
  assert.equal(carryOnRun(record, [M25, E25, S23], 1000).paper.id, 'e25')
  assert.equal(carryOnRun({}, [M25]), null)
  assert.equal(carryOnRuns(null, null).size, 0)
})

test('a teacher\'s card is the paper alone: its facts and Open, whatever its quiz or record', () => {
  const mine = { best: { m25: 80 }, practised: { m25: { answered: 50 } }, runs: new Map([['m25', { href: '/papers/m25/quiz', question: 3, total: 50 }]]) }
  for (const paper of [M25, M25P]) {
    const card = paperCard({ paper, label: 'Mathematics', showNumber: false }, { ...mine, papersOnly: true })
    assert.deepEqual(card.action, { label: 'Open', href: card.readHref, primary: false })
    assert.equal(card.text, '')
    assert.equal(card.percent, null)
    assert.doesNotMatch(JSON.stringify([card.detail, card.action]), /quiz/i)
  }
  assert.equal(cardDetail(M25, { papersOnly: true }), '50 questions · 60 min')
  assert.equal(cardDetail({ quizStatus: 'pending' }, { papersOnly: true }), 'Question paper')
  // Everyone else is told what they always were.
  assert.equal(paperCard({ paper: M25, label: 'Mathematics' }, mine).action.label, 'Carry on')
})

test('last opened reads today, yesterday or a date, on a 24-hour clock', () => {
  const now = new Date(2026, 11, 20, 9, 30).getTime()
  assert.equal(lastOpenedText(new Date(2026, 11, 20, 7, 5).getTime(), now), 'today 07:05')
  assert.equal(lastOpenedText(new Date(2026, 11, 19, 19, 42).getTime(), now), 'yesterday 19:42')
  assert.equal(lastOpenedText(new Date(2026, 11, 14, 21, 0).getTime(), now), '14 Dec 21:00')
  // Across a month end.
  assert.equal(lastOpenedText(new Date(2026, 10, 30, 23, 59).getTime(), new Date(2026, 11, 1, 6, 0).getTime()), 'yesterday 23:59')
  assert.equal(lastOpenedText(0, now), '')
  assert.equal(lastOpenedText(null, now), '')
  assert.equal(lastOpenedText(now + 3_600_000, now), '')
})

test('the Carry on card\'s line adds the time only when it is known', () => {
  const now = new Date(2026, 11, 20, 9, 30).getTime()
  assert.equal(carryOnSubline('Exam · question 3 of 50', new Date(2026, 11, 20, 8, 0).getTime(), now), 'Exam · question 3 of 50 · last opened today 08:00')
  assert.equal(carryOnSubline('Practice · question 4', 0, now), 'Practice · question 4')
})

if (failures > 0) {
  console.error(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nall passing')
