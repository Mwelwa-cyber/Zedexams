/**
 * src/features/papers/topics/topicQuizCore.test.js → test:topic-quiz-pick
 *
 * Plain node. The pick is the one piece of logic the learner side owns:
 * spread across papers, respect the free set, and never change a question.
 */
import assert from 'node:assert/strict'
import {
  TOPIC_QUIZ_LENGTH,
  availableRefs,
  pickTopicQuestions,
  toRunnerQuestion,
  topicQuizPath,
  scoreLine,
} from './topicQuizCore.js'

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

/** A seeded random source, so a failure reproduces. */
function seeded(seed = 7) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

const refs = []
for (const [quizId, year] of [['qa', 2018], ['qb', 2019], ['qc', 2021]]) {
  for (let n = 1; n <= 8; n += 1) {
    refs.push({ quizId, id: `${quizId}-${n}`, n, year, free: n <= 4, source: `${year} past paper` })
  }
}

console.log('topic quiz pick')

test('ten questions by default', () => {
  assert.equal(TOPIC_QUIZ_LENGTH, 10)
  assert.equal(pickTopicQuestions(refs, { unlocked: true, rng: seeded() }).length, 10)
})

test('the pick takes from every paper before repeating one', () => {
  const picked = pickTopicQuestions(refs, { count: 3, unlocked: true, rng: seeded(3) })
  assert.equal(new Set(picked.map((r) => r.quizId)).size, 3)
  const ten = pickTopicQuestions(refs, { unlocked: true, rng: seeded(11) })
  const perPaper = {}
  for (const r of ten) perPaper[r.quizId] = (perPaper[r.quizId] || 0) + 1
  assert.ok(Math.max(...Object.values(perPaper)) - Math.min(...Object.values(perPaper)) <= 1)
})

test('no question is asked twice', () => {
  const picked = pickTopicQuestions(refs, { count: 24, unlocked: true, rng: seeded(5) })
  assert.equal(new Set(picked.map((r) => r.id)).size, picked.length)
  assert.equal(picked.length, 24)
})

test('without premium, only questions inside each paper\'s free run', () => {
  assert.equal(availableRefs(refs).length, 12)
  const picked = pickTopicQuestions(refs, { rng: seeded(9) })
  assert.equal(picked.length, 10)
  assert.ok(picked.every((r) => r.free === true))
})

test('a short topic gives what it has', () => {
  assert.equal(pickTopicQuestions(refs.slice(0, 3), { unlocked: true, rng: seeded() }).length, 3)
  assert.deepEqual(pickTopicQuestions([], {}), [])
  assert.deepEqual(pickTopicQuestions(null, {}), [])
})

test('the question travels unchanged; only bookkeeping is added', () => {
  const data = { text: '<p>Which part makes food?</p>', options: ['Root', 'Leaf'], correctAnswer: 1, topic: 'Plants' }
  const q = toRunnerQuestion(refs[9], data)
  assert.equal(q.text, data.text)
  assert.deepEqual(q.options, data.options)
  assert.equal(q.correctAnswer, 1)
  assert.equal(q.id, 'qb~qb-2')
  assert.equal(q.section, 'From the 2019 past paper, question 2')
})

test('links and score lines', () => {
  assert.equal(topicQuizPath({ grade: '7', slug: 'integrated-science', key: 'plants' }), '/topics/7/integrated-science/plants')
  assert.equal(scoreLine({ right: 7, total: 10 }), '7 of 10')
})

if (failures) {
  console.error(`topic quiz pick — ${failures} failed`)
  process.exit(1)
}
console.log('topic quiz pick — all passed')
