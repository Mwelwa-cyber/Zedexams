/**
 * Tests for the question jump strip helpers. Plain `node` ES-module script —
 * throws on first failed assertion.
 *
 * Run: node src/features/quizEditor/lib/questionJump.test.js
 */

import assert from 'node:assert'
import {
  collectJumpItems,
  countNeedingAnswer,
  nextNeedingAnswer,
  pickActiveId,
} from './questionJump.js'
import { collectReviewItems } from './reviewUtils.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const standalone = (q) => ({ kind: 'standalone', question: q })
const passage = (questions, over = {}) => ({ kind: 'passage', passage: { questions, ...over } })
const mcq = (localId, over = {}) => ({ localId, type: 'mcq', options: ['a', 'b', 'c', 'd'], correctAnswer: 0, ...over })

console.log('questionJump')

test('lists every question in display order, passages included', () => {
  const items = collectJumpItems([
    standalone(mcq('a')),
    { kind: 'pagebreak' },
    passage([mcq('b'), mcq('c')]),
    standalone(mcq('d')),
  ])
  assert.deepEqual(items.map(i => i.localId), ['a', 'b', 'c', 'd'])
  assert.deepEqual(items.map(i => i.number), [1, 2, 3, 4])
  assert.deepEqual(items.map(i => i.inPassage), [false, true, true, false])
  assert.deepEqual(items.map(i => i.sectionIndex), [0, 2, 2, 3])
})

test('uses the editor numbering map so a chip matches its card', () => {
  const items = collectJumpItems(
    [standalone(mcq('a')), standalone(mcq('b'))],
    { a: 7, b: 8 },
  )
  assert.deepEqual(items.map(i => i.number), [7, 8])
})

test('falls back to the running count for an id the map does not know', () => {
  const items = collectJumpItems([standalone(mcq('a')), standalone(mcq('b'))], { a: 1 })
  assert.deepEqual(items.map(i => i.number), [1, 2])
})

test('marks an MCQ with no correct answer, and only that', () => {
  const items = collectJumpItems([
    standalone(mcq('a', { correctAnswer: '' })),
    standalone(mcq('b', { correctAnswer: 2 })),
    standalone(mcq('c', { correctAnswer: null })),
    standalone(mcq('d', { correctAnswer: '1' })), // legacy numeric string = answered
    standalone(mcq('e', { type: 'truefalse', correctAnswer: undefined })),
  ])
  assert.deepEqual(items.map(i => i.needsAnswer), [true, false, true, false, true])
  assert.equal(countNeedingAnswer(items), 3)
})

test('never marks a question type that has no answer key', () => {
  const items = collectJumpItems([
    standalone({ localId: 'a', type: 'short_answer', correctAnswer: '' }),
    standalone({ localId: 'b', type: 'fill', correctAnswer: '' }),
    standalone({ localId: 'c', type: 'diagram' }),
  ])
  assert.equal(countNeedingAnswer(items), 0)
})

test('marks exactly the questions the review list calls "No answer"', () => {
  const sections = [
    standalone(mcq('a', { correctAnswer: '' })),
    passage([mcq('b'), mcq('c', { correctAnswer: null })]),
    standalone({ localId: 'd', type: 'short_answer' }),
  ]
  const fromStrip = collectJumpItems(sections).filter(i => i.needsAnswer).map(i => i.localId)
  const fromReview = collectReviewItems(sections).items
    .filter(i => i.issues.includes('No answer')).map(i => i.localId)
  assert.deepEqual(fromStrip, fromReview)
})

test('reports a collapsed passage so the jump can open it first', () => {
  const items = collectJumpItems([
    passage([mcq('a')], { collapsed: true }),
    passage([mcq('b')]),
  ])
  assert.deepEqual(items.map(i => i.collapsed), [true, false])
})

test('skips a question with no localId but still counts it', () => {
  const items = collectJumpItems([standalone({ type: 'mcq' }), standalone(mcq('b'))])
  assert.equal(items.length, 1)
  assert.equal(items[0].number, 2)
})

test('tolerates junk input', () => {
  assert.deepEqual(collectJumpItems(null), [])
  assert.deepEqual(collectJumpItems([null, {}, { kind: 'standalone' }]), [])
})

const five = [
  { localId: 'a', needsAnswer: false },
  { localId: 'b', needsAnswer: true },
  { localId: 'c', needsAnswer: false },
  { localId: 'd', needsAnswer: true },
  { localId: 'e', needsAnswer: false },
]

test('next unanswered: first one when nothing is current', () => {
  assert.equal(nextNeedingAnswer(five, null).localId, 'b')
  assert.equal(nextNeedingAnswer(five, 'nope').localId, 'b')
})

test('next unanswered: moves forward from the current question', () => {
  assert.equal(nextNeedingAnswer(five, 'a').localId, 'b')
  assert.equal(nextNeedingAnswer(five, 'b').localId, 'd')
  assert.equal(nextNeedingAnswer(five, 'c').localId, 'd')
})

test('next unanswered: wraps round to the start', () => {
  assert.equal(nextNeedingAnswer(five, 'd').localId, 'b')
  assert.equal(nextNeedingAnswer(five, 'e').localId, 'b')
})

test('next unanswered: the current one when it is the only one left', () => {
  const one = [{ localId: 'a', needsAnswer: false }, { localId: 'b', needsAnswer: true }]
  assert.equal(nextNeedingAnswer(one, 'b').localId, 'b')
})

test('next unanswered: null when every question has an answer', () => {
  assert.equal(nextNeedingAnswer([{ localId: 'a', needsAnswer: false }], 'a'), null)
  assert.equal(nextNeedingAnswer([], null), null)
})

test('current question: the last card at or above the reading line', () => {
  const tops = [{ localId: 'a', top: -900 }, { localId: 'b', top: -200 }, { localId: 'c', top: 400 }]
  assert.equal(pickActiveId(tops, 250), 'b')
  assert.equal(pickActiveId(tops, 400), 'c')
})

test('current question: the first card before any reaches the line', () => {
  assert.equal(pickActiveId([{ localId: 'a', top: 600 }, { localId: 'b', top: 1200 }], 250), 'a')
  assert.equal(pickActiveId([], 250), null)
})

console.log(`\n${passed} passed`)
