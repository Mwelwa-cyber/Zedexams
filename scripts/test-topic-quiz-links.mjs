/**
 * scripts/test-topic-quiz-links.mjs → test:topic-quiz-links
 *
 * Plain node. Two things:
 *   1. the client's `topicKey` / `subjectSlug` / `gradeKey` agree with the
 *      server's (functions/topicQuiz/topicQuizIndexCore.js), which writes
 *      the keys the client looks up — a drift here means a Practise button
 *      that never finds its quiz, with no error anywhere;
 *   2. `findTopicQuiz` offers a quiz only for an exact topic in the
 *      learner's own grade and subject, and never a locked one.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  topicKey, subjectSlug, gradeKey, topicQuizPath, findTopicQuiz,
} from '../src/shared/utils/topicQuizLinks.js'

const require = createRequire(import.meta.url)
const server = require('../functions/topicQuiz/topicQuizIndexCore.js')
const pool = require('../functions/dailyQuiz/pastPaperPoolCore.js')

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

const TOPICS = [
  'Plants', ' plants  ', 'PLANTS', 'Fractions & Decimals', "Newton's laws", 'Area (rectangles)',
  'Health – HIV/AIDS', 'Ratio: 2:3', 'Sets', '', null, undefined, 42, 'x'.repeat(120), 'Multi   space  topic',
]
const SUBJECTS = [
  'Integrated Science', 'Mathematics', ' Social Studies ', 'Creative & Technology Studies',
  'Zambian Languages', 'science', '', null, 'Home_Economics',
]
const GRADES = ['7', 7, 'Grade 7', 'G07', '', null, 'Form 1', '12']

test('topicKey matches the server for every sample', () => {
  for (const t of TOPICS) assert.equal(topicKey(t), server.topicKey(t), `topic ${JSON.stringify(t)}`)
})
test('subjectSlug matches the server for every sample', () => {
  for (const s of SUBJECTS) assert.equal(subjectSlug(s), server.subjectSlug(s), `subject ${JSON.stringify(s)}`)
})
test('gradeKey matches the server for every sample', () => {
  for (const g of GRADES) assert.equal(gradeKey(g), pool.gradeKey(g), `grade ${JSON.stringify(g)}`)
})

const catalog = {
  grades: [
    {
      grade: '7',
      subjects: [
        {
          subject: 'Mathematics', slug: 'mathematics',
          topics: [
            { key: 'fractions', label: 'Fractions', count: 30, freeCount: 12, papers: 5 },
            { key: 'ratio', label: 'Ratio', count: 9, freeCount: 2, papers: 3 },
          ],
        },
        {
          subject: 'Integrated Science', slug: 'integrated-science',
          topics: [{ key: 'plants', label: 'Plants', count: 8, freeCount: 6, papers: 4 }],
        },
      ],
    },
    { grade: '6', subjects: [{ subject: 'Mathematics', slug: 'mathematics', topics: [{ key: 'sets', label: 'Sets', count: 9, freeCount: 9, papers: 2 }] }] },
  ],
}

test('finds the quiz for an exact topic, whatever its capitals and spaces', () => {
  const hit = findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: '  FRACTIONS ' })
  assert.deepEqual(hit, { path: '/topics/7/mathematics/fractions', label: 'Fractions', usable: 12 })
})
test('any spelling of the subject the caller holds may match', () => {
  const hit = findTopicQuiz(catalog, { grade: '7', subjects: ['science', 'Integrated Science'], topic: 'Plants' })
  assert.equal(hit.path, '/topics/7/integrated-science/plants')
})
test('a near match is not a match', () => {
  assert.equal(findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: 'Fraction' }), null)
})
test('another grade’s topic is not offered', () => {
  assert.equal(findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: 'Sets' }), null)
})
test('another subject’s topic is not offered', () => {
  assert.equal(findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: 'Plants' }), null)
})
test('a topic with too few free questions is offered only with premium', () => {
  assert.equal(findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: 'Ratio' }), null)
  const hit = findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: 'Ratio', unlocked: true })
  assert.equal(hit.usable, 9)
})
test('nothing to go on returns null rather than throwing', () => {
  assert.equal(findTopicQuiz(null, { grade: 7, subjects: ['Mathematics'], topic: 'Fractions' }), null)
  assert.equal(findTopicQuiz(catalog, {}), null)
  assert.equal(findTopicQuiz(catalog, { grade: 7, subjects: [null, ''], topic: 'Fractions' }), null)
  assert.equal(findTopicQuiz(catalog, { grade: '', subjects: ['Mathematics'], topic: 'Fractions' }), null)
  assert.equal(findTopicQuiz({ grades: [{ grade: '7' }] }, { grade: 7, subjects: ['Mathematics'], topic: 'Fractions' }), null)
})
test('the path encodes its parts', () => {
  assert.equal(topicQuizPath({ grade: '7', slug: 'a b', key: "newton's-laws" }), "/topics/7/a%20b/newton's-laws")
})

if (failures) {
  console.error(`\n${failures} failed`)
  process.exit(1)
}
console.log('\ntopic quiz links: all passed')
