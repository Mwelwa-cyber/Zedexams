/**
 * scripts/test-topic-quiz-links.mjs → test:topic-quiz-links
 *
 * Plain node. Two things:
 *   1. the client's `topicKey` / `subjectSlug` / `gradeKey` agree with the
 *      server's (functions/topicQuiz/topicQuizIndexCore.js), which writes
 *      the keys the client looks up — a drift here means a Practise button
 *      that never finds its quiz, with no error anywhere;
 *   2. `findTopicQuiz` offers a quiz only for an exact topic in the
 *      learner's own grade and subject, and never a locked one;
 *   3. a topic is the same topic with or without a note's section number, and
 *      `practiceQuizPath` opens Take a quiz on it.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  topicKey, subjectSlug, gradeKey, topicQuizPath, findTopicQuiz,
  bareTopic, sameTopic, practiceQuizPath, topicScore,
} from '../src/shared/utils/topicQuizLinks.js'
import { takeQuizPath, readPreselect } from '../src/features/papers/takeQuiz/takeQuizCore.js'
import { subjectsFromNotes } from '../src/shared/utils/notesTopics.js'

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
  assert.deepEqual(hit, { path: '/topics/7/mathematics/fractions', slug: 'mathematics', key: 'fractions', label: 'Fractions', usable: 12 })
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

test('a section number is not part of a topic’s name; a plain number is', () => {
  assert.equal(bareTopic(' 3.2  The Digestive System '), 'The Digestive System')
  assert.equal(bareTopic('4.10.1 Soil'), 'Soil')
  assert.equal(bareTopic('4.3. Ratio'), 'Ratio')
  assert.equal(bareTopic('3 Digit Numbers'), '3 Digit Numbers')
  assert.equal(bareTopic('2.5'), '2.5')
  assert.equal(bareTopic(null), '')
  assert.equal(sameTopic('3.2 The Digestive System', 'the digestive  system'), true)
  assert.equal(sameTopic('Fraction', 'Fractions'), false)
  assert.equal(sameTopic('', ''), false)
})
test('a numbered topic finds its quiz, from either side', () => {
  assert.equal(findTopicQuiz(catalog, { grade: 7, subjects: ['Mathematics'], topic: '1.4 Fractions' }).key, 'fractions')
  const numbered = { grades: [{ grade: '7', subjects: [{ subject: 'Mathematics', slug: 'mathematics', topics: [{ key: topicKey('1.4 Fractions'), label: '1.4 Fractions', count: 9, freeCount: 9 }] }] }] }
  assert.equal(findTopicQuiz(numbered, { grade: 7, subjects: ['Mathematics'], topic: 'Fractions' }).usable, 9)
})
test('a topic’s score counts the quizzes that named it with its number', () => {
  const scores = [
    { subject: 'science', subjectLabel: 'Integrated Science', topic: '3.2 The Digestive System', correct: 8, total: 10 },
    { subject: 'Integrated Science', topic: 'The Digestive System', correct: 2, total: 10 },
    { subject: 'Integrated Science', topic: 'Digestion', correct: 0, total: 10 },
  ]
  assert.equal(topicScore(scores, { slug: 'integrated-science', key: 'the-digestive-system' }), 50)
  assert.equal(topicScore(scores, { slug: 'integrated-science', key: 'soil' }), null)
})
test('Practise opens Take a quiz on the topic, in the form that page reads', () => {
  const path = practiceQuizPath({ subject: 'Integrated Science', topic: '3.2 The Digestive System' })
  assert.equal(path, '/take-quiz?subject=integrated-science&topic=the-digestive-system')
  assert.equal(path, takeQuizPath({ slug: 'integrated-science', key: 'the-digestive-system' }))
  // The key is the one Take a quiz gives the note's topic.
  const [subject] = subjectsFromNotes([{ id: 'n1', title: '3.2 The Digestive System', subject: 'Integrated Science' }])
  assert.deepEqual(readPreselect(path.slice('/take-quiz'.length)), { slug: subject.slug, key: subject.topics[0].key })
  // No topic (untagged questions): the subject. No subject: the page itself.
  assert.equal(practiceQuizPath({ subject: 'Mathematics' }), '/take-quiz?subject=mathematics')
  assert.equal(practiceQuizPath({}), '/take-quiz')
})

if (failures) {
  console.error(`\n${failures} failed`)
  process.exit(1)
}
console.log('\ntopic quiz links: all passed')
