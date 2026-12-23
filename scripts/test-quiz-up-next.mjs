#!/usr/bin/env node
/**
 * Up next after a quiz — the suggestion rule (src/features/quiz/lib/upNextCore.js).
 *
 * Run: npm run test:quiz-up-next
 */
import assert from 'node:assert/strict'
import {
  pickWeakTopic, findTopicNote, buildUpNext, WEAK_BELOW, MIN_TOPIC_QUESTIONS,
} from '../src/features/quiz/lib/upNextCore.js'

let n = 0
const test = (name, fn) => { fn(); n += 1; console.log(`  ok ${name}`) }

const scores = {
  Fractions: { correct: 1, total: 4 },
  Decimals: { correct: 4, total: 4 },
  Angles: { correct: 1, total: 2 },
}

test('the weakest topic below the line is picked', () => {
  assert.deepEqual(pickWeakTopic(scores), { topic: 'Fractions', correct: 1, total: 4, pct: 25 })
})

test('nothing is picked when every topic is at or above the line', () => {
  assert.equal(pickWeakTopic({ A: { correct: 7, total: 10 } }), null)
  assert.equal(WEAK_BELOW, 70)
})

test('one question is not enough to call a topic weak', () => {
  assert.equal(MIN_TOPIC_QUESTIONS, 2)
  assert.equal(pickWeakTopic({ Fractions: { correct: 0, total: 1 } }), null)
})

test('"General" — the untagged bucket — is never a topic', () => {
  assert.equal(pickWeakTopic({ General: { correct: 0, total: 9 }, ' general ': { correct: 0, total: 3 } }), null)
})

test('a tie goes to the topic with more questions', () => {
  const hit = pickWeakTopic({ A: { correct: 1, total: 2 }, B: { correct: 2, total: 4 } })
  assert.equal(hit.topic, 'B')
})

test('unreadable scores pick nothing', () => {
  assert.equal(pickWeakTopic(null), null)
  assert.equal(pickWeakTopic({ X: null }), null)
  assert.equal(pickWeakTopic({ X: { correct: 'a', total: 'b' } }), null)
})

const notes = [
  { id: 'l1', title: 'Fractions', slides: [{}] }, // a slide lesson — not a note
  { id: 'n1', title: '  fractions ', noteFormat: 'study' },
  { id: 'n2', title: 'Unit 3', topic: 'Angles', noteFormat: 'rich_text' },
  { id: 'n3', title: 'Fractions and decimals', noteFormat: 'study' },
]

test('a note matches on its title, ignoring case and spacing', () => {
  assert.deepEqual(findTopicNote(notes, 'Fractions'), { id: 'n1', title: '  fractions ' })
})

test('a note matches on its own topic field', () => {
  assert.equal(findTopicNote(notes, 'angles').id, 'n2')
})

test('a near match is not a match, and a slide lesson is not a note', () => {
  assert.equal(findTopicNote(notes, 'Fraction'), null)
  assert.equal(findTopicNote([notes[0]], 'Fractions'), null)
  assert.equal(findTopicNote(null, 'Fractions'), null)
  assert.equal(findTopicNote(notes, ''), null)
})

const catalog = {
  grades: [{
    grade: '7',
    subjects: [{
      subject: 'Mathematics', slug: 'mathematics',
      topics: [{ key: 'fractions', label: 'Fractions', count: 12, freeCount: 6 },
        { key: 'angles', label: 'Angles', count: 9, freeCount: 2 }],
    }],
  }],
}
const base = { topicScores: scores, grade: 7, subjects: ['Mathematics'] }

test('note and topic quiz are both offered when both exist', () => {
  const up = buildUpNext({ ...base, notes, catalog })
  assert.equal(up.topic, 'Fractions')
  assert.equal(up.note.id, 'n1')
  // Take a quiz, not /topics: it saves the score, so the topic can improve.
  assert.equal(up.quiz.path, '/take-quiz?subject=mathematics&topic=fractions')
})

test('either one alone is enough', () => {
  assert.equal(buildUpNext({ ...base, notes, catalog: null }).quiz, null)
  assert.equal(buildUpNext({ ...base, notes: [], catalog }).note, null)
})

test('nothing specific to offer means no card at all', () => {
  assert.equal(buildUpNext({ ...base, notes: [], catalog: { grades: [] } }), null)
  assert.equal(buildUpNext({ ...base, topicScores: {}, notes, catalog }), null)
  assert.equal(buildUpNext(), null)
})

test('a topic quiz locked for a free learner is not offered', () => {
  const only = { topicScores: { Angles: { correct: 0, total: 3 } }, grade: 7, subjects: ['Mathematics'] }
  assert.equal(buildUpNext({ ...only, notes: [], catalog }), null)
  assert.equal(buildUpNext({ ...only, notes: [], catalog, unlocked: true }).quiz.path, '/take-quiz?subject=mathematics&topic=angles')
})

test('a topic named with its section number finds the note and the quiz', () => {
  const up = buildUpNext({
    ...base,
    topicScores: { '1.4 Fractions': { correct: 1, total: 4 } },
    notes: [{ id: 'n9', title: 'Fractions', noteFormat: 'study' }],
    catalog,
  })
  assert.equal(up.note.id, 'n9')
  assert.equal(up.quiz.path, '/take-quiz?subject=mathematics&topic=fractions')
  assert.equal(findTopicNote([{ id: 'n8', title: '1.4 Fractions', noteFormat: 'study' }], 'fractions').id, 'n8')
})

test('another grade or subject in the catalog is not offered', () => {
  assert.equal(buildUpNext({ ...base, grade: 6, notes: [], catalog }), null)
  assert.equal(buildUpNext({ ...base, subjects: ['English'], notes: [], catalog }), null)
})

console.log(`\nquiz up-next: ${n} checks passed`)
