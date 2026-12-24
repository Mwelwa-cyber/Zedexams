// Run: npm run test:notes-topic-list  (also via npm run test:all)
//
// The Notes hub's topic list (design A): textbook order, per-topic state,
// quiz scores and the term's progress bar.

import assert from 'node:assert/strict'
import {
  bestQuizResults, compareTopicRows, quizIdsOfBlocks, quizScoreLabel, searchTopicSections, seedTopicNumber, sortTopicRows,
  splitTopicTitle, termProgress, topicHref, topicState,
} from './topicList.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

test('a free learner who read the free part is told so, not shown a percentage that cannot grow', () => {
  const read = { status: 'in-progress', step: 2, maxStep: 6, percent: 33 }
  assert.equal(topicState(read, { freeSections: 2 }).label, 'Free part read')
  assert.equal(topicState(read).label, 'Started · 33%')
  assert.equal(topicState({ ...read, step: 1 }, { freeSections: 2 }).label, 'Started · 33%')
  // A note short enough to be read whole is never "the free part".
  assert.equal(topicState({ ...read, maxStep: 2 }, { freeSections: 2 }).label, 'Started · 33%')
  assert.equal(topicState({ status: 'completed', step: 6, maxStep: 6 }, { freeSections: 2 }).kind, 'learned')
})

test('search puts a topic named by the word before one that only mentions it', () => {
  const row = (title, words = '') => ({ title, searchText: `${title} ${words}`.toLowerCase() })
  const has = (text, q) => text.includes(q)
  const sections = [
    { key: 'english', rows: [row('1.4 Nouns', 'heart')] },
    { key: 'science', rows: [row('1.9 Blood', 'heart'), row('1.2 Lungs', 'heart'), row('1.5 The Heart'), row('1.1 Food')] },
  ]
  const found = searchTopicSections(sections, 'heart', has)
  assert.deepEqual(found.map((s) => s.key), ['science', 'english'])
  assert.deepEqual(found[0].rows.map((r) => r.title), ['1.5 The Heart', '1.2 Lungs', '1.9 Blood'])
  assert.deepEqual(searchTopicSections(sections, 'zebra', has), [])
})

test('splits a numbered title into its number and name', () => {
  assert.deepEqual(splitTopicTitle('1.4 Nouns'), { number: '1.4', major: 1, minor: 4, name: 'Nouns' })
  assert.deepEqual(splitTopicTitle('  2.10 Debate and speeches '), { number: '2.10', major: 2, minor: 10, name: 'Debate and speeches' })
})

test('a new-curriculum title numbers its sub-topic in three parts', () => {
  assert.deepEqual(splitTopicTitle('4.1.2 The Blood Circulatory System'), { number: '4.1.2', major: 4, minor: 1, part: 2, name: 'The Blood Circulatory System' })
  const rows = ['4.1.10 Z', '4.1.2 Blood', '4.1.1 Breathing'].map((title) => ({ title }))
  assert.deepEqual(sortTopicRows(rows).map((r) => r.title), ['4.1.1 Breathing', '4.1.2 Blood', '4.1.10 Z'])
})

test('a title with no number keeps its whole text', () => {
  assert.deepEqual(splitTopicTitle('Conjunctions — Joining Words'), { number: null, major: null, minor: null, name: 'Conjunctions — Joining Words' })
  assert.equal(splitTopicTitle(undefined).name, '')
  assert.equal(splitTopicTitle('1.4').number, null)
})

test('sorts topics in textbook order, 1.1 first, whatever order they arrive in', () => {
  // Firestore hands them over newest published first.
  const rows = ['1.8 Tenses', '1.3 Pronouns', '1.10 Idioms', '1.1 Greetings', '1.2 Nouns'].map((title) => ({ title }))
  assert.deepEqual(sortTopicRows(rows).map((r) => r.title), ['1.1 Greetings', '1.2 Nouns', '1.3 Pronouns', '1.8 Tenses', '1.10 Idioms'])
})

test('numbered topics come before unnumbered ones, which sort by title', () => {
  const rows = [{ title: 'Zebra crossings' }, { title: '2.1 Debate' }, { title: 'Apples' }]
  assert.deepEqual(sortTopicRows(rows).map((r) => r.title), ['2.1 Debate', 'Apples', 'Zebra crossings'])
  assert.ok(compareTopicRows({ title: '3.1 X' }, { title: '2.9 Y' }) > 0)
})

test('sorting returns a copy and tolerates a non-array', () => {
  const rows = [{ title: '1.2 B' }, { title: '1.1 A' }]
  sortTopicRows(rows)
  assert.equal(rows[0].title, '1.2 B')
  assert.deepEqual(sortTopicRows(null), [])
})

test('finds the quiz ids a note links, once each', () => {
  const blocks = [{ type: 'p', text: 'x' }, { type: 'quiz', quizId: 'q1' }, { type: 'quiz', quizId: 'q1' }, { type: 'quiz', quizId: '' }, { type: 'quiz', quizId: 'q2' }]
  assert.deepEqual(quizIdsOfBlocks(blocks), ['q1', 'q2'])
  assert.deepEqual(quizIdsOfBlocks(undefined), [])
})

test('keeps the best FINAL result per quiz and ignores provisional marks', () => {
  const best = bestQuizResults([
    { quizId: 'q1', percentage: 60, score: 6, totalMarks: 10 },
    { quizId: 'q1', percentage: 80, score: 8, totalMarks: 10 },
    { quizId: 'q1', percentage: 100, score: 10, totalMarks: 10, scoreStatus: 'provisional' },
    { quizId: 'q2', percentage: 72.4, score: 0, totalMarks: 0 },
    { quizId: '', percentage: 90 },
    null,
  ])
  assert.deepEqual(best.get('q1'), { score: 8, totalMarks: 10, percentage: 80 })
  assert.deepEqual(best.get('q2'), { score: 0, totalMarks: null, percentage: 72 })
  assert.equal(best.size, 2)
})

test('a score reads as marks when known, otherwise a percentage', () => {
  assert.equal(quizScoreLabel({ score: 8, totalMarks: 10, percentage: 80 }), '8/10')
  assert.equal(quizScoreLabel({ score: 0, totalMarks: null, percentage: 72 }), '72%')
  assert.equal(quizScoreLabel(null), '')
})

test('each topic shows its real state', () => {
  assert.deepEqual(topicState({ status: 'completed', percent: 40 }), { kind: 'learned', label: 'Learned', percent: 100 })
  assert.deepEqual(topicState({ status: 'in-progress', percent: 40 }), { kind: 'started', label: 'Started · 40%', percent: 40 })
  assert.deepEqual(topicState({ status: 'in-progress' }), { kind: 'started', label: 'Started', percent: 0 })
  assert.equal(topicState({ status: 'in-progress', percent: 100 }).percent, 99)
  assert.deepEqual(topicState(undefined), { kind: 'new', label: 'Not started', percent: 0 })
})

test('the term bar counts learned topics', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const progress = { a: { status: 'completed' }, b: { status: 'in-progress', percent: 50 } }
  assert.deepEqual(termProgress(rows, progress), { learned: 1, total: 3, percent: 33 })
  assert.deepEqual(termProgress([], progress), { learned: 0, total: 0, percent: 0 })
})

test('a topic not learned yet opens in Learn; a learned one in Revise', () => {
  assert.equal(topicHref('n1', { kind: 'new' }), '/notes/n1')
  assert.equal(topicHref('n1', { kind: 'started' }), '/notes/n1')
  assert.equal(topicHref('n1', { kind: 'learned' }), '/notes/n1?mode=revise')
})

test('a seed key records the syllabus place of a note whose title has no number', () => {
  assert.deepEqual(seedTopicNumber('g7math_n_1_2'), { number: '1.2', major: 1, minor: 2 })
  assert.deepEqual(seedTopicNumber('g7sci_n_4_1_2'), { number: '4.1.2', major: 4, minor: 1, part: 2 })
  assert.equal(seedTopicNumber('g7sci_n_tips'), null)
  assert.equal(seedTopicNumber(null), null)
})

test('Grade 7 Maths topics (no numbers in their titles) sort in syllabus order, not A to Z', () => {
  // As the live page listed them on 2026-12-21: alphabetically.
  const rows = [
    { title: 'Addition of Fractions', seedKey: 'g7math_n_1_2' },
    { title: 'Direct Proportion', seedKey: 'g7math_n_4_1' },
    { title: 'Division of Fractions', seedKey: 'g7math_n_1_5' },
    { title: 'Graphs in Direct and Indirect Proportion', seedKey: 'g7math_n_4_3' },
    { title: 'Inverse / Indirect Proportion', seedKey: 'g7math_n_4_2' },
    { title: 'Multiplication of Fractions', seedKey: 'g7math_n_1_4' },
    { title: 'Operations on Fractions', seedKey: 'g7math_n_1_1' },
    { title: 'Subtraction of Fractions', seedKey: 'g7math_n_1_3' },
  ]
  assert.deepEqual(sortTopicRows(rows).map((r) => r.title), [
    'Operations on Fractions', 'Addition of Fractions', 'Subtraction of Fractions',
    'Multiplication of Fractions', 'Division of Fractions',
    'Direct Proportion', 'Inverse / Indirect Proportion', 'Graphs in Direct and Indirect Proportion',
  ])
})

test('a number in the title still wins over the seed key, and a note with neither sorts last by title', () => {
  const rows = [
    { title: 'How to Study & Exam Tips', seedKey: 'g7sci_n_tips' },
    { title: '2.1 Diseases', seedKey: 'g7sci_n_1_9' },
    { title: '1.1 The Digestive System', seedKey: 'g7sci_n_1_1' },
  ]
  assert.deepEqual(sortTopicRows(rows).map((r) => r.title), ['1.1 The Digestive System', '2.1 Diseases', 'How to Study & Exam Tips'])
})

console.log(`\n${pass} passed${process.exitCode ? ' — FAILURES above' : ''}`)
