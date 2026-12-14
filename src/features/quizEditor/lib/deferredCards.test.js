/**
 * Tests for the Quiz Editor's deferred card drawing rules. Plain `node`
 * ES-module script — throws on the first failed assertion.
 *
 * Run: node src/features/quizEditor/lib/deferredCards.test.js
 */

import assert from 'node:assert'
import {
  EAGER_CARD_COUNT,
  PASSAGE_PLACEHOLDER_BASE_HEIGHT,
  PASSAGE_QUESTION_PLACEHOLDER_HEIGHT,
  STANDALONE_PLACEHOLDER_HEIGHT,
  SMALL_ADD_LIMIT,
  canDeferCards,
  eagerSectionIds,
  idsToDrawOnAdd,
  isCardDrawn,
  placeholderHeight,
  sectionIdForQuestion,
  sectionQuestionIds,
  withDrawn,
} from './deferredCards.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const standalone = (id, localId) => ({ id, kind: 'standalone', question: { localId } })
const passage = (id, localIds, over = {}) => ({
  id,
  kind: 'passage',
  passage: { questions: localIds.map(localId => ({ localId })), ...over },
})

console.log('deferredCards')

test('defers only where IntersectionObserver exists', () => {
  assert.equal(canDeferCards({ IntersectionObserver: function IO() {} }), true)
  assert.equal(canDeferCards({}), false)
  assert.equal(canDeferCards(undefined), false)
})

test('draws the first few cards straight away, in display order', () => {
  const sections = ['a', 'b', 'c', 'd', 'e'].map((id, i) => standalone(id, `q${i}`))
  assert.deepEqual(eagerSectionIds(sections), sections.slice(0, EAGER_CARD_COUNT).map(s => s.id))
  assert.deepEqual(eagerSectionIds(sections, 1), ['a'])
  assert.deepEqual(eagerSectionIds([null, standalone('x', 'q')], 5), ['x'])
  assert.deepEqual(eagerSectionIds(undefined), [])
})

test('withDrawn returns the same set when nothing is new', () => {
  const drawn = new Set(['a'])
  assert.equal(withDrawn(drawn, ['a']), drawn)
  assert.equal(withDrawn(drawn, []), drawn)
  const next = withDrawn(drawn, ['a', 'b', null])
  assert.notEqual(next, drawn)
  assert.deepEqual([...next], ['a', 'b'])
  assert.deepEqual([...drawn], ['a'], 'never mutates the old set')
})

test('finds the section that holds a question', () => {
  const sections = [standalone('s1', 'q1'), passage('p1', ['q2', 'q3'])]
  assert.deepEqual(sectionQuestionIds(sections[1]), ['q2', 'q3'])
  assert.deepEqual(sectionQuestionIds(sections[0]), ['q1'])
  assert.equal(sectionIdForQuestion(sections, 'q1'), 's1')
  assert.equal(sectionIdForQuestion(sections, 'q3'), 'p1')
  assert.equal(sectionIdForQuestion(sections, 'nope'), null)
  assert.equal(sectionIdForQuestion(sections, ''), null)
})

test('placeholder height follows the card', () => {
  assert.equal(placeholderHeight(standalone('s', 'q')), STANDALONE_PLACEHOLDER_HEIGHT)
  assert.equal(
    placeholderHeight(passage('p', ['a', 'b'])),
    PASSAGE_PLACEHOLDER_BASE_HEIGHT + 2 * PASSAGE_QUESTION_PLACEHOLDER_HEIGHT,
  )
  assert.equal(placeholderHeight(passage('p', ['a'], { collapsed: true })), 120)
})

test('a card is drawn when it cannot defer, is eager, or has been near', () => {
  assert.equal(isCardDrawn({ sectionId: 'z', canDefer: false, eagerIds: [], drawn: new Set() }), true)
  assert.equal(isCardDrawn({ sectionId: 'a', canDefer: true, eagerIds: ['a'], drawn: new Set() }), true)
  assert.equal(isCardDrawn({ sectionId: 'b', canDefer: true, eagerIds: ['a'], drawn: new Set(['b']) }), true)
  assert.equal(isCardDrawn({ sectionId: 'c', canDefer: true, eagerIds: ['a'], drawn: new Set(['b']) }), false)
})

test('draws a few newly added cards at once, not a whole import', () => {
  assert.deepEqual(idsToDrawOnAdd(null, ['a', 'b']), [], 'first render adds nothing')
  assert.deepEqual(idsToDrawOnAdd(['a'], ['a', 'b']), ['b'])
  assert.deepEqual(idsToDrawOnAdd(['a', 'b'], ['b']), [], 'a removal adds nothing')
  const many = Array.from({ length: SMALL_ADD_LIMIT + 1 }, (_, i) => `n${i}`)
  assert.deepEqual(idsToDrawOnAdd(['a'], ['a', ...many]), [], 'an import stays deferred')
  assert.deepEqual(idsToDrawOnAdd(['a'], ['a', ...many.slice(0, SMALL_ADD_LIMIT)]), many.slice(0, SMALL_ADD_LIMIT))
})

console.log(`\n${passed} passed`)
