/**
 * Tests for the Quiz Editor's collapse rules. Plain `node` ES-module script —
 * throws on the first failed assertion.
 *
 * Run: node src/features/quizEditor/lib/questionCollapse.test.js
 */

import assert from 'node:assert'
import {
  SUMMARY_MAX_CHARS,
  addCollapsed,
  answerLabel,
  collapseCounts,
  collapseSummary,
  collapsedSectionForQuestion,
  collapsibleSectionIds,
  finishedSectionIds,
  isQuestionFinished,
  questionHasPicture,
  toggleCollapsed,
} from './questionCollapse.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const mcq = (localId, over = {}) => ({
  localId, type: 'mcq', text: `Question ${localId}`, options: ['a', 'b', 'c', 'd'], correctAnswer: 1, marks: 1, ...over,
})
const standalone = (id, question) => ({ id, kind: 'standalone', question })
const passage = (id, questions) => ({ id, kind: 'passage', passage: { questions } })

console.log('questionCollapse')

test('only ordinary question cards can collapse', () => {
  const sections = [
    standalone('s1', mcq('a')),
    passage('p1', [mcq('b')]),
    { id: 'pb', kind: 'pagebreak' },
    standalone('s2', mcq('c')),
  ]
  assert.deepEqual(collapsibleSectionIds(sections), ['s1', 's2'])
  assert.deepEqual(collapsibleSectionIds(null), [])
})

test('a finished question has text, an answer and nothing to fix', () => {
  assert.equal(isQuestionFinished(mcq('a')), true)
  assert.equal(isQuestionFinished(mcq('a'), { issueCount: 2 }), false)
  assert.equal(isQuestionFinished(mcq('a', { requiresReview: true })), false)
  assert.equal(isQuestionFinished(mcq('a', { correctAnswer: null })), false)
  assert.equal(isQuestionFinished(mcq('a', { correctAnswer: '' })), false)
  assert.equal(isQuestionFinished(null), false)
})

test('a new empty card is not finished, though its answer index is already 0', () => {
  const blank = mcq('a', { text: '', options: ['', '', '', ''], correctAnswer: 0 })
  assert.equal(isQuestionFinished(blank), false)
  // …but a picture-only question (no stem text) can be.
  assert.equal(isQuestionFinished({ ...blank, imageUrl: 'https://x/y.png' }), true)
})

test('a card with an upload in flight is not finished', () => {
  assert.equal(isQuestionFinished(mcq('a', { imageUploading: true })), false)
  assert.equal(isQuestionFinished(mcq('a', { optionImageUploadingIndex: 0 })), false)
})

test('emptiness is judged on plain text, not markup', () => {
  const toPlainText = value => String(value).replace(/<[^>]+>/g, ' ')
  assert.equal(isQuestionFinished(mcq('a', { text: '<p> </p>' }), { toPlainText }), false)
  assert.equal(isQuestionFinished(mcq('a', { text: '<p>What is 2 + 2?</p>' }), { toPlainText }), true)
  // A converter that throws never takes the editor down.
  assert.equal(isQuestionFinished(mcq('a'), { toPlainText: () => { throw new Error('x') } }), false)
})

test('the answer prints as a letter, a word or the typed answer', () => {
  assert.equal(answerLabel(mcq('a', { correctAnswer: 0 })), 'A')
  assert.equal(answerLabel(mcq('a', { correctAnswer: '2' })), 'C')
  assert.equal(answerLabel(mcq('a', { correctAnswer: 5, options: ['a', 'b', 'c', 'd', 'e', 'f'] })), 'F')
  assert.equal(answerLabel(mcq('a', { correctAnswer: 7 })), '', 'an index past the options prints nothing')
  assert.equal(answerLabel(mcq('a', { correctAnswer: null })), '')
  assert.equal(answerLabel({ type: 'tf', options: ['True', 'False'], correctAnswer: 1 }), 'False')
  assert.equal(answerLabel({ type: 'truefalse', options: ['True', 'False'], correctAnswer: 0 }), 'True')
  assert.equal(answerLabel({ type: 'numeric', correctAnswer: 12.5 }), '12.5')
  assert.equal(answerLabel({ type: 'short_answer', correctAnswer: '  Lusaka ' }), 'Lusaka')
  assert.equal(answerLabel({ type: 'short_answer', correctAnswer: 'x'.repeat(60) }).length, 40)
  assert.equal(answerLabel({ type: 'hotspot' }), '')
})

test('the summary carries the first line, answer, marks and picture marker', () => {
  const summary = collapseSummary(mcq('a', { text: '  What is\n the capital   of Zambia? ', marks: 2, imageUrl: 'u' }))
  assert.deepEqual(summary, {
    text: 'What is the capital of Zambia?',
    answer: 'B',
    needsAnswer: false,
    typeLabel: '',
    marks: 2,
    hasPicture: true,
  })
  const long = collapseSummary(mcq('a', { text: 'word '.repeat(80) }))
  assert.equal(long.text.length <= SUMMARY_MAX_CHARS, true)
  assert.equal(long.text.endsWith('…'), true)
  const unanswered = collapseSummary(mcq('a', { correctAnswer: null, marks: 0 }))
  assert.equal(unanswered.needsAnswer, true)
  assert.equal(unanswered.answer, '')
  assert.equal(unanswered.marks, null)
  assert.equal(collapseSummary({ type: 'short_answer', text: 'Name it', correctAnswer: '' }).typeLabel, 'Short answer')
  assert.equal(collapseSummary(undefined).text, '')
})

test('the default answer on an option nobody typed is not printed as a key', () => {
  const blank = collapseSummary(mcq('a', { options: ['', '', '', ''], correctAnswer: 0 }))
  assert.equal(blank.answer, '')
  assert.equal(blank.needsAnswer, true)
  // A picture-only option is a real choice.
  const pictured = collapseSummary(mcq('a', { options: ['', '', '', ''], correctAnswer: 0, optionMedia: [{ imageUrl: 'u' }] }))
  assert.equal(pictured.answer, 'A')
  assert.equal(pictured.needsAnswer, false)
})

test('a picture is an upload, a library figure, a printed page or a stacked figure', () => {
  assert.equal(questionHasPicture({ imageUrl: ' ' }), false)
  assert.equal(questionHasPicture({ imageUrl: 'u' }), true)
  assert.equal(questionHasPicture({ imageDiagram: { libraryKey: 'k' } }), true)
  assert.equal(questionHasPicture({ tickPage: { imageUrl: 'u', zones: [] } }), true)
  assert.equal(questionHasPicture({ images: [{ url: 'u' }] }), true)
  assert.equal(questionHasPicture(null), false)
})

test('"Collapse finished" picks finished cards only, using each card\'s own issue count', () => {
  const sections = [
    standalone('s1', mcq('a')),
    standalone('s2', mcq('b')),
    standalone('s3', mcq('c', { correctAnswer: null })),
    passage('p1', [mcq('d')]),
  ]
  assert.deepEqual(finishedSectionIds(sections, new Map([['b', 1]])), ['s1'])
  assert.deepEqual(finishedSectionIds(sections, null), ['s1', 's2'])
})

test('the collapsed set is never mutated in place', () => {
  const start = new Set(['s1'])
  const toggled = toggleCollapsed(start, 's2')
  assert.deepEqual([...toggled], ['s1', 's2'])
  assert.deepEqual([...toggleCollapsed(toggled, 's1')], ['s2'])
  assert.deepEqual([...addCollapsed(start, ['s1', 's3'])], ['s1', 's3'])
  assert.deepEqual([...start], ['s1'])
})

test('a jump opens the card only when that card is collapsed', () => {
  const sections = [standalone('s1', mcq('a')), standalone('s2', mcq('b')), passage('p1', [mcq('c')])]
  const collapsed = new Set(['s1', 'p1'])
  assert.equal(collapsedSectionForQuestion(sections, collapsed, 'a'), 's1')
  assert.equal(collapsedSectionForQuestion(sections, collapsed, 'b'), null, 'already open')
  assert.equal(collapsedSectionForQuestion(sections, collapsed, 'c'), null, 'a passage question is not ours')
  assert.equal(collapsedSectionForQuestion(sections, collapsed, 'zz'), null)
  assert.equal(collapsedSectionForQuestion(sections, new Set(), 'a'), null)
})

test('the counts ignore cards that no longer exist', () => {
  const sections = [standalone('s1', mcq('a')), standalone('s2', mcq('b')), standalone('s3', mcq('c', { text: '' }))]
  const counts = collapseCounts(sections, new Set(['s1', 'gone']))
  assert.deepEqual(counts, { total: 3, collapsed: 1, finishedOpen: 1 })
  assert.deepEqual(collapseCounts([], new Set(['gone'])), { total: 0, collapsed: 0, finishedOpen: 0 })
})

console.log(`\n${passed} passed`)
