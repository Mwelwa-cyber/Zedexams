/**
 * src/features/papers/takeQuiz/takeQuizCore.test.js → test:take-quiz
 *
 * Plain node. The rules behind the Z-Study "Take a quiz" screen: which topics
 * show, whose score a topic gets, which lengths a topic can fill, what Z says
 * and where "Practise" leads.
 */
import assert from 'node:assert/strict'
import {
  QUESTION_COUNTS,
  minutesFor,
  subjectsForGrade,
  topicScore,
  topicRows,
  countChoices,
  pickCount,
  startLine,
  scoreLabel,
  zSays,
  resultHeading,
  resultCounts,
  takeQuizPath,
  readPreselect,
  weakTopicLinks,
  MIXED_POOL,
  mixedLine,
  mixedEligible,
  mixedPapers,
  paperSourceLabel,
  resultPayload,
} from './takeQuizCore.js'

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

const maths = {
  slug: 'mathematics',
  subject: 'Mathematics',
  topics: [
    { key: 'fractions', label: 'Fractions', count: 24, freeCount: 8, papers: 4 },
    { key: 'decimals', label: 'Decimals', count: 12, freeCount: 3, papers: 2 },
  ],
}
const science = {
  slug: 'integrated-science',
  subject: 'Integrated Science',
  topics: [{ key: 'plants', label: 'Plants', count: 7, freeCount: 6, papers: 2 }],
}
const catalog = {
  grades: [
    { grade: '7', subjects: [maths, science, { slug: 'english', subject: 'English', topics: [] }] },
    { grade: '6', subjects: [] },
  ],
}

test('the mockup offers 5, 10 and 20 questions', () => {
  assert.deepEqual([...QUESTION_COUNTS], [5, 10, 20])
})

test('minutes are a little over one a question, never zero', () => {
  assert.equal(minutesFor(5), 6)
  assert.equal(minutesFor(10), 12)
  assert.equal(minutesFor(20), 24)
  assert.equal(minutesFor(0), 1)
})

test('subjects come from the learner\'s grade, and only those with topics', () => {
  assert.deepEqual(subjectsForGrade(catalog, 'Grade 7').map((s) => s.slug), ['mathematics', 'integrated-science'])
  assert.deepEqual(subjectsForGrade(catalog, 6), [])
  assert.deepEqual(subjectsForGrade(null, 7), [])
})

test('a topic\'s score adds up every result on it, matched by subject id or name', () => {
  const scores = [
    { subject: 'mathematics', topic: 'Fractions', correct: 3, total: 5 },
    { subject: 'Mathematics', subjectLabel: 'Mathematics', topic: ' fractions ', correct: 2, total: 5 },
    { subject: 'english', topic: 'Fractions', correct: 5, total: 5 },
  ]
  assert.equal(topicScore(scores, { slug: 'mathematics', key: 'fractions' }), 50)
})

test('a subject stored by id still matches through its label', () => {
  const scores = [{ subject: 'science', subjectLabel: 'Integrated Science', topic: 'Plants', correct: 4, total: 5 }]
  assert.equal(topicScore(scores, { slug: 'integrated-science', key: 'plants' }), 80)
})

test('a near-miss topic name does not borrow a score', () => {
  const scores = [{ subject: 'mathematics', topic: 'Fraction', correct: 5, total: 5 }]
  assert.equal(topicScore(scores, { slug: 'mathematics', key: 'fractions' }), null)
})

test('topic rows: score, Needs work under 60%, and the free lock', () => {
  const scores = [
    { subject: 'mathematics', topic: 'Fractions', correct: 9, total: 20 },
    { subject: 'mathematics', topic: 'Decimals', correct: 8, total: 10 },
  ]
  const free = topicRows(maths, { unlocked: false, scores })
  assert.deepEqual(free.map((r) => [r.key, r.score, r.needsWork, r.locked, r.usable]), [
    ['fractions', 45, true, false, 8],
    ['decimals', 80, false, true, 3],
  ])
  const premium = topicRows(maths, { unlocked: true, scores: [] })
  assert.deepEqual(premium.map((r) => [r.score, r.needsWork, r.locked, r.usable]), [
    [null, false, false, 24],
    [null, false, false, 12],
  ])
})

test('a length is offered only when the topic can fill it', () => {
  assert.deepEqual(countChoices(8).map((c) => [c.count, c.enabled]), [[5, true], [10, false], [20, false]])
  assert.deepEqual(countChoices(24).map((c) => c.enabled), [true, true, true])
  assert.equal(countChoices(24)[1].minutes, 12)
})

test('the length to start on falls back to one the topic can fill', () => {
  assert.equal(pickCount(20, 24), 20)
  assert.equal(pickCount(20, 12), 10)
  assert.equal(pickCount(10, 7), 5)
  assert.equal(pickCount(5, 3), 3)
  assert.equal(pickCount(7, 30), 10)
})

test('the line under Start names the length, topic and time', () => {
  assert.equal(startLine({ count: 10, topicLabel: 'Fractions' }), '10 questions on Fractions · about 12 min')
  assert.equal(startLine({ count: 0, topicLabel: 'Fractions' }), '')
})

test('an untried topic says so rather than 0%', () => {
  assert.equal(scoreLabel(null), 'Not tried yet')
  assert.equal(scoreLabel(0), '0%')
  assert.equal(scoreLabel(68), '68%')
})

test('Z names the pick and, when it was not right, the right answer', () => {
  assert.deepEqual(zSays({ correct: true, chosenLetter: 'B', chosenText: '1½' }), {
    title: 'Nice one!',
    message: 'You picked B, 1½. That is the right one.',
  })
  assert.deepEqual(zSays({ correct: false, chosenLetter: 'C', chosenText: '2/3', answerLetter: 'B', answerText: '1½' }), {
    title: 'Good try!',
    message: 'You picked C, 2/3. The right answer is B, 1½.',
  })
  // Nothing negative: no "wrong" in anything Z says.
  const said = JSON.stringify(zSays({ correct: false, chosenLetter: 'A', answerLetter: 'D' }))
  assert.ok(!/wrong/i.test(said))
})

test('the heading over the score', () => {
  assert.equal(resultHeading(70, 'Chanda'), 'Good work, Chanda!')
  assert.equal(resultHeading(55, ''), 'Getting there!')
  assert.equal(resultHeading(20, 'Mwila'), 'Keep going, Mwila!')
  assert.deepEqual(resultCounts({ right: 7, total: 10 }), { right: 7, again: 3 })
})

test('links into Take a quiz carry the subject and topic, and read back', () => {
  const path = takeQuizPath({ slug: 'mathematics', key: 'fractions' })
  assert.equal(path, '/take-quiz?subject=mathematics&topic=fractions')
  assert.deepEqual(readPreselect(path.split('?')[1]), { slug: 'mathematics', key: 'fractions' })
  assert.deepEqual(readPreselect('?subject=Integrated%20Science&topic=Plant%20Life'), { slug: 'integrated-science', key: 'plant-life' })
  assert.equal(takeQuizPath({}), '/take-quiz')
  assert.deepEqual(readPreselect(''), { slug: '', key: '' })
})

test('Practise weak topics: only topics with a quiz, not the one just taken', () => {
  const weak = [
    { subject: 'mathematics', subjectLabel: 'Mathematics', topic: 'Fractions', percent: 40 },
    { subject: 'science', subjectLabel: 'Integrated Science', topic: 'Plants', percent: 45.4 },
    { subject: 'english', subjectLabel: 'English', topic: 'Verbs', percent: 50 },
    { subject: 'mathematics', subjectLabel: 'Mathematics', topic: 'Decimals', percent: 55 },
  ]
  const subjects = subjectsForGrade(catalog, 7)
  const links = weakTopicLinks(weak, subjects, { exclude: { slug: 'mathematics', key: 'fractions' } })
  // Decimals is locked for a free learner (3 free questions), Verbs has no quiz.
  assert.deepEqual(links.map((l) => [l.label, l.percent, l.to]), [
    ['Plants', 45, '/take-quiz?subject=integrated-science&topic=plants'],
  ])
  const premium = weakTopicLinks(weak, subjects, { unlocked: true, limit: 5 })
  assert.deepEqual(premium.map((l) => l.key), ['fractions', 'plants', 'decimals'])
})

// ── Topics from the notes (2026-12) ────────────────────────────────────

test('a notes topic with no tagged questions is a mixed run, never locked', () => {
  const subject = {
    slug: 'mathematics',
    subject: 'Mathematics',
    topics: [
      { key: 'fractions', label: 'Fractions', count: 0, freeCount: 0, noteId: 'n1', fromNotes: true },
      { key: 'decimals', label: 'Decimals', count: 12, freeCount: 2, noteId: 'n2', fromNotes: true },
      { key: 'angles', label: 'Angles', count: 12, freeCount: 8, noteId: 'n3', fromNotes: true },
    ],
  }
  const rows = topicRows(subject, { unlocked: false, scores: [] })
  const by = Object.fromEntries(rows.map((r) => [r.key, r]))
  assert.equal(by.fractions.mixed, true)
  assert.equal(by.fractions.locked, false)
  assert.equal(by.fractions.usable, MIXED_POOL)
  // Too few free tagged questions: mixed for a free learner rather than locked.
  assert.equal(by.decimals.mixed, true)
  assert.equal(by.decimals.locked, false)
  // Enough tagged questions: the tagged ones, as before.
  assert.equal(by.angles.mixed, false)
  assert.equal(by.angles.usable, 8)
  // With premium the tagged decimals questions are used.
  const premium = topicRows(subject, { unlocked: true, scores: [] })
  assert.equal(premium.find((r) => r.key === 'decimals').mixed, false)
})

test('the mixed line names the subject', () => {
  assert.match(mixedLine('Integrated Science'), /Mixed questions from Integrated Science past papers\./)
  assert.match(mixedLine(''), /this subject/)
})

test('a mixed run asks only questions that stand on their own', () => {
  const ok = { type: 'mcq', text: 'What is 2 + 2?', options: ['3', '4', '5', '6'], correctAnswer: 1 }
  assert.equal(mixedEligible(ok), true)
  assert.equal(mixedEligible({ ...ok, type: 'short_answer' }), false)
  assert.equal(mixedEligible({ ...ok, requiresReview: true }), false)
  assert.equal(mixedEligible({ ...ok, text: '' }), false)
  assert.equal(mixedEligible({ ...ok, options: ['only one'] }), false)
  assert.equal(mixedEligible({ ...ok, correctAnswer: 9 }), false)
  assert.equal(mixedEligible({ ...ok, correctAnswer: null }), false)
  assert.equal(mixedEligible({ ...ok, passageId: 'p1' }), false)
  assert.equal(mixedEligible({ ...ok, tickPage: { imageUrl: 'x' } }), false)
  assert.equal(mixedEligible({ ...ok, subParts: [{ text: 'a' }] }), false)
  assert.equal(mixedEligible({ ...ok, sharedInstruction: '<p>Use the passage</p>' }), false)
  assert.equal(mixedEligible({ ...ok, sharedInstruction: '<p></p>' }), true)
})

test('mixed papers: the grade and subject, with a quiz attached', () => {
  const slugOf = (s) => ({ science: 'integrated-science', mathematics: 'mathematics' })[s] || s
  const index = [
    { id: 'a', quizId: 'qa', grade: '7', subject: 'science' },
    { id: 'b', quizId: 'qb', grade: 'Grade 7', subject: 'science', quizStatus: 'attached' },
    { id: 'c', quizId: 'qc', grade: '7', subject: 'science', quizStatus: 'pending' },
    { id: 'd', grade: '7', subject: 'science' },
    { id: 'e', quizId: 'qe', grade: '12', subject: 'science' },
    { id: 'f', quizId: 'qf', grade: '7', subject: 'mathematics' },
  ]
  assert.deepEqual(mixedPapers(index, { grade: '7', slug: 'integrated-science', slugOf }).map((p) => p.id), ['a', 'b'])
  assert.deepEqual(mixedPapers(index, { grade: '', slug: 'mathematics', slugOf }), [])
})

test('a paper names itself by year', () => {
  assert.equal(paperSourceLabel({ year: 2019 }), '2019 past paper')
  assert.equal(paperSourceLabel({ year: 2020, specimen: true }), '2020 specimen past paper')
  assert.equal(paperSourceLabel({}), 'past paper')
})

test('a finished run saves a result; only a topic run files a topic score', () => {
  const marked = { right: 7, total: 10 }
  const topic = resultPayload({ uid: 'u1', grade: '7', subjectName: 'Mathematics', topicLabel: 'Fractions', mixed: false, marked })
  assert.deepEqual(topic, {
    userId: 'u1',
    quizType: 'topic_quiz',
    quizTitle: 'Take a quiz: Fractions',
    subject: 'Mathematics',
    grade: '7',
    score: 7,
    totalMarks: 10,
    percentage: 70,
    topicScores: { Fractions: { correct: 7, total: 10 } },
  })
  assert.equal('quizId' in topic, false)
  const mixed = resultPayload({ uid: 'u1', grade: '7', subjectName: 'Mathematics', topicLabel: 'Fractions', mixed: true, marked })
  assert.deepEqual(mixed.topicScores, {})
  assert.equal(mixed.quizTitle, 'Mixed Mathematics questions')
  // Nothing to save without a learner or a score.
  assert.equal(resultPayload({ uid: '', marked }), null)
  assert.equal(resultPayload({ uid: 'u1', marked: { right: 0, total: 0 } }), null)
  // A grade the rules would refuse is left off rather than sent.
  assert.equal('grade' in resultPayload({ uid: 'u1', grade: 'Form 1', subjectName: 'English', topicLabel: 'Verbs', marked }), false)
})

if (failures) {
  console.error(`take a quiz — ${failures} failed`)
  process.exit(1)
}
console.log('take a quiz — all passed')
