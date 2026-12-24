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
  practiceQuizzesByTopic,
  splitTopicRows,
  resultLine,
  mixedResultNote,
  mixRow,
  MIX_KEY,
  resultChoices,
  readLastPick,
  needsMissingText,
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
  assert.equal(
    startLine({ count: 5, topicLabel: 'Ratio', mixedSubject: 'Mathematics' }),
    '5 mixed Mathematics questions · about 6 min',
  )
  assert.equal(startLine({ count: 0, topicLabel: 'Fractions' }), '')
})

test('an untried topic says so rather than 0%', () => {
  assert.equal(scoreLabel(null), 'Not tried yet')
  assert.equal(scoreLabel(0), '0%')
  assert.equal(scoreLabel(68), '68%')
  // Nothing is claimed before the scores are in, or when they could not be read.
  assert.equal(scoreLabel(null, 'loading'), '')
  assert.equal(scoreLabel(null, 'failed'), '—')
})

test('Z names the pick once, and leaves the right answer to the line under it', () => {
  assert.deepEqual(zSays({ correct: true, chosenLetter: 'B', chosenText: '1½' }), {
    title: 'Nice one!',
    message: 'You picked B, 1½. That is the right one.',
  })
  assert.deepEqual(zSays({ correct: false, chosenLetter: 'C', chosenText: '2/3' }), {
    title: 'Good try!',
    message: 'You picked C, 2/3.',
  })
  // The option's own full stop is not doubled.
  assert.equal(zSays({ correct: false, chosenLetter: 'A', chosenText: 'He is tall.' }).message, 'You picked A, He is tall.')
  // Nothing negative: no "wrong" in anything Z says.
  const said = JSON.stringify(zSays({ correct: false, chosenLetter: 'A' }))
  assert.ok(!/wrong/i.test(said))
})

test('the count under the score', () => {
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
  // A note's quiz files its questions under the numbered title.
  const numbered = [{ subject: 'mathematics', subjectLabel: 'Mathematics', topic: '2.1 Fractions', percent: 40 }]
  assert.deepEqual(weakTopicLinks(numbered, subjects).map((l) => l.key), ['fractions'])
  const premium = weakTopicLinks(weak, subjects, { unlocked: true, limit: 5 })
  assert.deepEqual(premium.map((l) => l.key), ['fractions', 'plants', 'decimals'])
})

test('Mix of everything is a mixed run with no topic of its own', () => {
  const mix = mixRow()
  assert.equal(mix.key, MIX_KEY)
  assert.equal(mix.mixed, true)
  assert.equal(mix.locked, false)
  assert.equal(mix.noteId, null)
  assert.equal(pickCount(20, mix.usable), 20)
  assert.match(mixedResultNote(''), /will not change your topic scores/)
  const saved = resultPayload({ uid: 'u', grade: 7, subjectName: 'Mathematics', topicLabel: '', mixed: true, marked: { right: 4, total: 5 } })
  assert.deepEqual(saved.topicScores, {})
  assert.equal(saved.quizTitle, 'Mixed Mathematics questions')
})

test('the next step: read first under 70%, another quiz from 70%', () => {
  assert.deepEqual(resultChoices({ percent: 40, hasNote: true }), ['read', 'again', 'other'])
  assert.deepEqual(resultChoices({ percent: 69 }), ['again', 'other'])
  assert.deepEqual(resultChoices({ percent: 70, hasNote: true }), ['other', 'again', 'read'])
  assert.deepEqual(resultChoices({ percent: 20, mixed: true }), ['other'])
  assert.deepEqual(resultChoices({ percent: 20, mixed: true, hasNote: true }), ['read', 'other'])
})

test('the last pick is read safely', () => {
  assert.deepEqual(readLastPick('{"slug":"english","count":5}'), { slug: 'english', count: 5 })
  for (const bad of [null, '', 'x', '[]', '{"count":7}', '3']) assert.deepEqual(readLastPick(bad), { slug: '', count: null })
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

test('a topic uses its own practice quiz before mixed questions', () => {
  const quizzes = [
    { id: 'q1', title: '4.3 Ratio and Proportion — Practice Quiz', subject: 'Mathematics', questionCount: 10 },
    { id: 'q2', title: '2.1 Fractions - Practice Quiz', subject: 'Mathematics', questionCount: 10, isDemo: true },
    { id: 'q3', title: 'Angles — Practice Quiz', subject: 'Mathematics', questionCount: 3, isDemo: true },
    { id: 'q4', title: '1.1 Ratio and Proportion — Practice Quiz', subject: 'English', questionCount: 10, isDemo: true },
    { id: 'q5', title: 'Decimals', subject: 'Mathematics', questionCount: 10, isDemo: true, quizType: 'daily_exam' },
  ]
  const premium = practiceQuizzesByTopic(quizzes, { slug: 'mathematics', unlocked: true })
  // Not the short one, not another subject's, not a daily exam.
  assert.deepEqual([...premium], [['ratio-and-proportion', { id: 'q1', count: 10 }], ['fractions', { id: 'q2', count: 10 }]])
  // Without premium only a quiz marked free counts.
  const free = practiceQuizzesByTopic(quizzes, { slug: 'mathematics' })
  assert.deepEqual([...free.keys()], ['fractions'])

  const subject = {
    slug: 'mathematics',
    subject: 'Mathematics',
    topics: [
      { key: 'fractions', label: 'Fractions', count: 0, freeCount: 0, noteId: 'n1' },
      { key: 'ratio-and-proportion', label: 'Ratio and Proportion', count: 0, freeCount: 0, noteId: 'n2' },
    ],
  }
  const pick = (rows) => rows.map((r) => [r.mixed, r.practiceQuizId, r.usable, r.locked])
  assert.deepEqual(pick(topicRows(subject, { unlocked: true, practice: premium })), [[false, 'q2', 10, false], [false, 'q1', 10, false]])
  assert.deepEqual(pick(topicRows(subject, { practice: free })), [[false, 'q2', 10, false], [true, null, MIXED_POOL, false]])
  // Enough tagged past-paper questions still come first.
  const tagged = { ...subject, topics: [{ ...subject.topics[0], count: 12, freeCount: 8 }] }
  assert.deepEqual(pick(topicRows(tagged, { practice: free })), [[false, null, 8, false]])
})

test('weak topics lead the list, and a long list is cut short', () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ key: `t${i}`, score: null, needsWork: false, locked: false }))
  const weak = (i, score) => { rows[i] = { ...rows[i], score, needsWork: true } }
  weak(3, 50); weak(9, 20); weak(11, 40); weak(12, 55)
  const cut = splitTopicRows(rows)
  assert.deepEqual(cut.weak.map((r) => r.key), ['t9', 't11', 't3'])
  assert.deepEqual(cut.rest.map((r) => r.key), ['t0', 't1', 't2', 't4', 't5', 't6'])
  assert.equal(cut.hidden, 5)
  assert.equal(splitTopicRows(rows, { showAll: true }).rest.length, 11)
  // A link to a topic far down the list opens with that topic in view.
  assert.equal(splitTopicRows(rows, { picked: 't13' }).hidden, 0)
  assert.equal(splitTopicRows(rows.slice(0, 8)).hidden, 0)
})

test('a mixed result is not called a score on the topic', () => {
  const marked = { right: 1, total: 5 }
  assert.equal(resultLine({ marked, topicLabel: 'Ratio' }), '1 of 5 on Ratio')
  assert.equal(resultLine({ marked, topicLabel: 'Ratio', mixed: true, subjectName: 'English' }), '1 of 5 · Mixed questions from English')
  assert.match(mixedResultNote('Ratio'), /not your score for Ratio\./)
})

test('the mixed line names the subject', () => {
  assert.doesNotMatch(mixedLine('Mathematics'), /being added/)
  assert.match(mixedLine('Integrated Science'), /Mixed questions from Integrated Science past papers\./)
  assert.match(mixedLine(''), /this subject/)
})

test('a question about a text the quiz does not show is left out', () => {
  assert.equal(needsMissingText({ text: 'In the passage, how far did the women walk?' }), true)
  assert.equal(needsMissingText({ text: 'Why did the young men build a fence?', explanation: 'Paragraph 3 gives this reason.' }), true)
  assert.equal(needsMissingText({ text: 'Which is the best title for the passage?' }), true)
  assert.equal(needsMissingText({ text: 'On the line graph, which day was the warmest?' }), true)
  assert.equal(needsMissingText({ text: 'On the line graph, which day was the warmest?', imageUrl: '/notes/graph.png' }), false)
  assert.equal(needsMissingText({ text: 'Which graph uses bars of different heights?' }), false)
  // With a picture, or only talking about passages in general, it stays.
  assert.equal(needsMissingText({ text: 'On the map of Zambia, which town is A?', imageUrl: '/notes/map.png' }), false)
  assert.equal(needsMissingText({ text: 'Reading quickly to get the general idea of a passage is called' }), false)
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
