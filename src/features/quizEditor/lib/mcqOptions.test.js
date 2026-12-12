/**
 * Tests for adding/removing an MCQ option. Plain `node` ES-module script.
 *
 * Run: node src/features/quizEditor/lib/mcqOptions.test.js
 */

import assert from 'node:assert'
import {
  MIN_OPTIONS,
  MAX_OPTIONS,
  OPTION_LETTERS,
  canAddOption,
  removeOptionBlocker,
  addOptionPatch,
  removeOptionPatch,
} from './mcqOptions.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const mcq = (overrides = {}) => ({
  type: 'mcq',
  options: ['Lusaka', 'Ndola', 'Kitwe', 'Livingstone'],
  correctAnswer: 2,
  ...overrides,
})

console.log('bounds')

test('the limits are 2 to 6 and every option has a letter', () => {
  assert.strictEqual(MIN_OPTIONS, 2)
  assert.strictEqual(MAX_OPTIONS, 6)
  assert.strictEqual(OPTION_LETTERS.length, MAX_OPTIONS)
})

console.log('addOptionPatch')

test('an imported question with 3 options gets its 4th', () => {
  const q = mcq({ options: ['a', 'b', 'c'], correctAnswer: 1 })
  const patch = addOptionPatch(q)
  assert.deepStrictEqual(patch.options, ['a', 'b', 'c', ''])
  // Appending never moves the answer, so the patch does not touch it.
  assert.ok(!('correctAnswer' in patch))
  assert.deepStrictEqual(q.options, ['a', 'b', 'c'], 'input is not mutated')
})

test('adding stops at 6', () => {
  const five = mcq({ options: ['a', 'b', 'c', 'd', 'e'] })
  assert.strictEqual(addOptionPatch(five).options.length, 6)
  const six = mcq({ options: ['a', 'b', 'c', 'd', 'e', 'f'] })
  assert.strictEqual(canAddOption(six), false)
  assert.strictEqual(addOptionPatch(six), null)
})

test('adding keeps option pictures aligned, and leaves optionMedia alone when unused', () => {
  const pic = { imageUrl: 'https://x/y.png', alt: 'a map' }
  const withMedia = mcq({ options: ['a', 'b', 'c'], optionMedia: [null, pic] })
  assert.deepStrictEqual(addOptionPatch(withMedia).optionMedia, [null, pic, null, null])
  assert.ok(!('optionMedia' in addOptionPatch(mcq({ optionMedia: [] }))))
  assert.ok(!('optionMedia' in addOptionPatch(mcq())))
})

console.log('removeOptionPatch')

test('removing an option ABOVE the answer shifts the answer down with its option', () => {
  const patch = removeOptionPatch(mcq(), 0) // answer was index 2 = Kitwe
  assert.deepStrictEqual(patch.options, ['Ndola', 'Kitwe', 'Livingstone'])
  assert.strictEqual(patch.correctAnswer, 1)
  assert.strictEqual(patch.options[patch.correctAnswer], 'Kitwe')
})

test('removing an option BELOW the answer leaves the answer where it is', () => {
  const patch = removeOptionPatch(mcq(), 3)
  assert.deepStrictEqual(patch.options, ['Lusaka', 'Ndola', 'Kitwe'])
  assert.ok(!('correctAnswer' in patch))
})

test('the correct option cannot be removed', () => {
  assert.strictEqual(removeOptionBlocker(mcq(), 2), 'correct')
  assert.strictEqual(removeOptionPatch(mcq(), 2), null)
})

test('a question with no answer set can lose any option and stays unanswered', () => {
  const q = mcq({ correctAnswer: '' })
  const patch = removeOptionPatch(q, 0)
  assert.deepStrictEqual(patch.options, ['Ndola', 'Kitwe', 'Livingstone'])
  assert.ok(!('correctAnswer' in patch))
})

test('removing stops at 2', () => {
  const q = mcq({ options: ['a', 'b'], correctAnswer: 0 })
  assert.strictEqual(removeOptionBlocker(q, 1), 'min')
  assert.strictEqual(removeOptionPatch(q, 1), null)
})

test('an index outside the list is refused', () => {
  assert.strictEqual(removeOptionBlocker(mcq(), 9), 'range')
  assert.strictEqual(removeOptionBlocker(mcq(), -1), 'range')
  assert.strictEqual(removeOptionPatch(mcq(), 1.5), null)
})

test('the removed option takes its picture with it and the rest stay aligned', () => {
  const picB = { imageUrl: 'https://x/b.png', alt: 'b' }
  const picD = { imageUrl: 'https://x/d.png', alt: 'd' }
  const q = mcq({ optionMedia: [null, picB, null, picD], correctAnswer: 3 })
  const patch = removeOptionPatch(q, 1)
  assert.deepStrictEqual(patch.optionMedia, [null, null, picD])
  assert.strictEqual(patch.correctAnswer, 2)
  // A short optionMedia array is padded before the removal, not misaligned.
  const short = mcq({ optionMedia: [picB], correctAnswer: 3 })
  assert.deepStrictEqual(removeOptionPatch(short, 0).optionMedia, [null, null, null])
})

console.log('what is left alone')

test('true/false and non-MCQ questions cannot change their options', () => {
  const tf = { type: 'tf', options: ['True', 'False'], correctAnswer: 0 }
  assert.strictEqual(canAddOption(tf), false)
  assert.strictEqual(removeOptionBlocker(tf, 1), 'not-mcq')
  assert.strictEqual(canAddOption({ type: 'short_answer', options: [] }), false)
})

test('a tick-page question keeps the options its rings sit on', () => {
  const q = mcq({ tickPage: { imageUrl: 'u', zones: [{ x: 0, y: 0 }, { x: 1, y: 1 }], zoneSize: 0.1 } })
  assert.strictEqual(canAddOption(q), false)
  assert.strictEqual(removeOptionBlocker(q, 0), 'not-mcq')
})

test('nothing changes while an option picture is uploading', () => {
  const q = mcq({ optionImageUploadingIndex: 1 })
  assert.strictEqual(canAddOption(q), false)
  assert.strictEqual(removeOptionBlocker(q, 0), 'uploading')
})

test('a question with no type is treated as MCQ, like the rest of the editor', () => {
  assert.strictEqual(canAddOption({ options: ['a', 'b'] }), true)
})

console.log(`\n${passed} passed`)
