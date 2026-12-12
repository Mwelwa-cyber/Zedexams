/**
 * Tests for the past-paper crop defaults. Plain `node` ES-module script.
 *
 * Run: node src/features/quizEditor/lib/paperCropDefaults.test.js
 */

import assert from 'node:assert'
import { resolveCropStartPage, imagePositionForUpload } from './paperCropDefaults.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

console.log('resolveCropStartPage')

test('a page recorded on the question wins over the remembered page', () => {
  assert.strictEqual(resolveCropStartPage({ sourcePage: 4, rememberedPage: 9 }), 4)
})

test('a hand-added question opens on the page last cropped from', () => {
  assert.strictEqual(resolveCropStartPage({ sourcePage: undefined, rememberedPage: 7 }), 7)
  assert.strictEqual(resolveCropStartPage({ sourcePage: null, rememberedPage: '3' }), 3)
})

test('nothing known opens page 1', () => {
  assert.strictEqual(resolveCropStartPage({}), 1)
  assert.strictEqual(resolveCropStartPage(), 1)
})

test('unusable values are skipped, never returned', () => {
  assert.strictEqual(resolveCropStartPage({ sourcePage: 0, rememberedPage: -2 }), 1)
  assert.strictEqual(resolveCropStartPage({ sourcePage: 'abc', rememberedPage: 5 }), 5)
  assert.strictEqual(resolveCropStartPage({ sourcePage: NaN, rememberedPage: null }), 1)
})

console.log('imagePositionForUpload')

test('first picture on a past-paper question goes below the text', () => {
  assert.strictEqual(
    imagePositionForUpload({ isPastPaperQuiz: true, previousImageUrl: '', currentPosition: null }),
    'below',
  )
})

test('a position the admin chose is never overwritten', () => {
  assert.strictEqual(
    imagePositionForUpload({ isPastPaperQuiz: true, previousImageUrl: '', currentPosition: 'right' }),
    'right',
  )
})

test('replacing an existing picture keeps its position (null stays null)', () => {
  assert.strictEqual(
    imagePositionForUpload({ isPastPaperQuiz: true, previousImageUrl: 'https://x/y.png', currentPosition: null }),
    null,
  )
})

test('ordinary quizzes keep the old default', () => {
  assert.strictEqual(
    imagePositionForUpload({ isPastPaperQuiz: false, previousImageUrl: '', currentPosition: null }),
    null,
  )
  assert.strictEqual(
    imagePositionForUpload({ isPastPaperQuiz: false, previousImageUrl: '', currentPosition: undefined }),
    null,
  )
})

console.log(`\n${passed} passed`)
