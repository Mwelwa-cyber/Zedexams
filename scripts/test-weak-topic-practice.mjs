#!/usr/bin/env node
/**
 * scripts/test-weak-topic-practice.mjs
 *
 * Where "Practise" on a weak topic can go, from the quizzes and notes the
 * learner dashboard already loads. Regression for the Study Plan sending
 * every Practise button to the generic quiz library while the past-paper
 * topic index was empty: a weak topic always came from a quiz the learner
 * sat, so there is always something closer than "Pick a subject".
 */

import assert from 'node:assert/strict'
import {
  weakTopicPractice, isUntaggedTopic,
} from '../src/features/learnerHome/lib/weakTopicPractice.js'
import { extractWeakTopics } from '../src/features/learnerHome/lib/learnerHomeCore.js'

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`) }

const note = (id, title, subject, extra = {}) => ({
  id, title, subject, isPublished: true, noteFormat: 'study', blocks: [{ type: 'text', text: 'x' }], ...extra,
})
const quiz = (id, title, subject, extra = {}) => ({ id, title, subject, isPublished: true, quizType: 'practice', ...extra })

const quizzes = [
  quiz('he-spec', 'G7 Home Economics 2025 Specimen', 'Home Economics'),
  quiz('mining-q', '5.6 Mining — Practice Quiz', 'Integrated Science'),
  quiz('eng-p1', 'English Paper 1', 'English', { topic: 'Comprehension' }),
  quiz('eng-old', 'English Old Quiz', 'English', { isPublished: false }),
  quiz('frac', 'Fractions drill', 'Mathematics', { topic: 'Fractions' }),
]
const notes = [
  note('n-mining', '5.6 Mining', 'Integrated Science'),
  note('n-laundry', 'Laundry', 'Home Economics'),
  note('n-empty', 'Needlework', 'Home Economics', { blocks: [] }),
  note('n-frac', 'Addition of Fractions', 'Mathematics'),
]

test('a quiz on the topic wins, matched by its own topic or by its title', () => {
  const byTopic = weakTopicPractice({ subject: 'Mathematics', topic: 'Fractions', sources: [] }, { quizzes, notes })
  assert.equal(byTopic.quiz.id, 'frac')
  const byTitle = weakTopicPractice({ subject: 'Integrated Science', topic: '5.6 Mining', sources: [] }, { quizzes, notes })
  assert.equal(byTitle.quiz.id, 'mining-q')
  assert.equal(byTitle.note.id, 'n-mining')
  assert.equal(byTitle.subjectId, 'science')
})

test('a note on the topic is found when there is no quiz', () => {
  const t = weakTopicPractice({ subject: 'Home Economics', topic: 'Laundry', sources: [{ quizId: 'he-spec' }] }, { quizzes, notes })
  assert.equal(t.quiz, null)
  assert.equal(t.note.id, 'n-laundry')
  assert.equal(t.retake.id, 'he-spec')
})

test('an empty note is not offered; the quiz the questions came from is', () => {
  const t = weakTopicPractice({ subject: 'Home Economics', topic: 'Needlework', sources: [{ quizId: 'he-spec', title: 'old title' }] }, { quizzes, notes })
  assert.equal(t.note, null)
  assert.deepEqual(t.retake, { id: 'he-spec', title: 'G7 Home Economics 2025 Specimen' })
})

test('only same-subject material matches', () => {
  // "Mining" in Social Studies must not open the Science note.
  const t = weakTopicPractice({ subject: 'Social Studies', topic: 'Mining', sources: [] }, { quizzes, notes })
  assert.equal(t.quiz, null)
  assert.equal(t.note, null)
  assert.equal(t.subjectId, 'social-studies')
})

test('a retake skips quizzes that are no longer published', () => {
  const t = weakTopicPractice({
    subject: 'English', topic: 'General',
    sources: [{ quizId: 'eng-old' }, { quizId: 'eng-p1' }],
  }, { quizzes, notes })
  assert.equal(t.retake.id, 'eng-p1')
})

test('with the quiz catalogue unread, the newest source is offered as it is', () => {
  const t = weakTopicPractice({ subject: 'English', topic: 'General', sources: [{ quizId: 'x1', title: 'Unknown' }] }, { quizzes: null, notes })
  assert.deepEqual(t.retake, { id: 'x1', title: 'Unknown' })
})

test('"General" is the untagged bucket: no name matching, and the quiz’s own topic is shown', () => {
  assert.equal(isUntaggedTopic(' general '), true)
  assert.equal(isUntaggedTopic('Grammar'), false)
  const withGeneralNote = [...notes, note('n-gen', 'General', 'English')]
  const t = weakTopicPractice({ subject: 'English', topic: 'General', sources: [{ quizId: 'eng-p1' }] }, { quizzes, notes: withGeneralNote })
  assert.equal(t.untagged, true)
  assert.equal(t.note, null, 'a note titled "General" is not the topic')
  assert.equal(t.quiz, null)
  assert.equal(t.displayTopic, 'Comprehension')
  const noTopic = weakTopicPractice({ subject: 'English', topic: 'General', sources: [] }, { quizzes, notes })
  assert.equal(noTopic.displayTopic, 'General')
})

test('extractWeakTopics records the quizzes a topic came from, newest first, no daily exams', () => {
  const weak = extractWeakTopics([
    { subject: 'English', quizId: 'a', quizTitle: 'A', completedAt: { seconds: 100 }, topicScores: { General: { correct: 0, total: 5 } } },
    { subject: 'English', quizId: 'b', quizTitle: 'B', completedAt: { seconds: 200 }, topicScores: { General: { correct: 0, total: 5 } } },
    { subject: 'English', quizId: 'a', quizTitle: 'A', completedAt: { seconds: 300 }, topicScores: { General: { correct: 0, total: 5 } } },
    { subject: 'English', quizId: 'd', quizType: 'daily_exam', completedAt: { seconds: 400 }, topicScores: { General: { correct: 0, total: 5 } } },
  ])
  assert.equal(weak.length, 1)
  // 'a' was sat again after 'b', so it is the newest.
  assert.deepEqual(weak[0].sources.map((s) => s.quizId), ['a', 'b'])
  assert.equal(weak[0].total, 20, 'the daily exam still counts toward the score')
})

test('Practise opens Take a quiz on the topic itself; a free quiz is marked as one', () => {
  const path = (w) => weakTopicPractice(w, { quizzes, notes }).path
  assert.equal(path({ subject: 'Integrated Science', topic: '5.6 Mining', sources: [] }), '/take-quiz?subject=integrated-science&topic=mining')
  // Never the title of a narrower note that happens to match.
  assert.equal(weakTopicPractice({ subject: 'Mathematics', topic: 'Fractions', sources: [] }, { quizzes, notes }).note.id, 'n-frac')
  assert.equal(path({ subject: 'Mathematics', topic: 'Fractions', sources: [] }), '/take-quiz?subject=mathematics&topic=fractions')
  // No topic to name: the subject alone.
  assert.equal(path({ subject: 'English', topic: 'General', sources: [] }), '/take-quiz?subject=english')
  const from = (list) => weakTopicPractice({ subject: 'English', topic: 'General', sources: [{ quizId: 'eng-p1' }] }, { quizzes: list, notes }).retake
  assert.equal(from(quizzes).free, undefined)
  assert.equal(from(quizzes.map((q) => ({ ...q, isDemo: true }))).free, true)
})

console.log(`\nweak-topic-practice: ${passed} tests passed`)
