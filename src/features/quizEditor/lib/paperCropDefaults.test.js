/**
 * Tests for the past-paper crop defaults. Plain `node` ES-module script.
 *
 * Run: node src/features/quizEditor/lib/paperCropDefaults.test.js
 */

import assert from 'node:assert'
import {
  resolveCropStartPage,
  imagePositionForUpload,
  resolveInitialCropBox,
  figureMetaAfterPaperCrop,
} from './paperCropDefaults.js'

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

console.log('resolveInitialCropBox')

const BOX = { x: 0.1, y: 0.4, w: 0.5, h: 0.3 }

test('a hand crop reopens exactly where it was left, on its own page', () => {
  const source = { figureMeta: { sourcePage: 3, box: BOX, manual: true } }
  assert.deepStrictEqual(resolveInitialCropBox({ source, page: 3 }), { box: BOX, exact: true })
})

test('an importer-located box is offered as a suggestion (not exact)', () => {
  const source = { figureMeta: { sourcePage: 3, box: BOX } }
  assert.deepStrictEqual(resolveInitialCropBox({ source, page: 3 }), { box: BOX, exact: false })
})

test('the page falls back to the question page when figureMeta has none', () => {
  const source = { sourcePage: '5', figureMeta: { sourcePage: null, box: BOX } }
  assert.deepStrictEqual(resolveInitialCropBox({ source, page: 5 }), { box: BOX, exact: false })
})

test('no box on any other page of the paper', () => {
  const source = { figureMeta: { sourcePage: 3, box: BOX, manual: true } }
  assert.strictEqual(resolveInitialCropBox({ source, page: 4 }), null)
  assert.strictEqual(resolveInitialCropBox({ source: { figureMeta: { sourcePage: null, box: BOX } }, page: 1 }), null)
})

test('cropping the picture itself: importer box kept, hand crop not re-applied', () => {
  assert.deepStrictEqual(
    resolveInitialCropBox({ source: { figureMeta: { sourcePage: 3, box: BOX } }, page: null }),
    { box: BOX, exact: false },
  )
  assert.strictEqual(
    resolveInitialCropBox({ source: { figureMeta: { sourcePage: 3, box: BOX, manual: true } }, page: null }),
    null,
  )
})

test('nothing recorded, or an unusable box, gives no box', () => {
  assert.strictEqual(resolveInitialCropBox(), null)
  assert.strictEqual(resolveInitialCropBox({ source: {}, page: 2 }), null)
  assert.strictEqual(resolveInitialCropBox({ source: { figureMeta: { sourcePage: 2, box: null } }, page: 2 }), null)
  assert.strictEqual(
    resolveInitialCropBox({ source: { figureMeta: { sourcePage: 2, box: { x: 0, y: 0, w: 0, h: 1 } } }, page: 2 }),
    null,
  )
})

console.log('figureMetaAfterPaperCrop')

test('records the page and the region, marked as a hand crop', () => {
  assert.deepStrictEqual(
    figureMetaAfterPaperCrop({ page: 4, rect: { x: 0.123456, y: 0.2, w: 0.5, h: 0.25 } }),
    { sourcePage: 4, box: { x: 0.1235, y: 0.2, w: 0.5, h: 0.25 }, manual: true },
  )
})

test('the region is kept inside the page', () => {
  const meta = figureMetaAfterPaperCrop({ page: 1, rect: { x: 0.8, y: -0.1, w: 0.5, h: 0.4 } })
  assert.deepStrictEqual(meta.box, { x: 0.8, y: 0, w: 0.2, h: 0.4 })
})

test('what it records is what reopens', () => {
  const meta = figureMetaAfterPaperCrop({ page: 6, rect: BOX })
  assert.deepStrictEqual(resolveInitialCropBox({ source: { figureMeta: meta }, page: 6 }), { box: BOX, exact: true })
})

test('nothing usable records nothing', () => {
  assert.strictEqual(figureMetaAfterPaperCrop(), null)
  assert.strictEqual(figureMetaAfterPaperCrop({ page: 0, rect: BOX }), null)
  assert.strictEqual(figureMetaAfterPaperCrop({ page: 2, rect: null }), null)
  assert.strictEqual(figureMetaAfterPaperCrop({ page: 2, rect: { x: 0, y: 0, w: 0, h: 0.5 } }), null)
  assert.strictEqual(figureMetaAfterPaperCrop({ page: 2, rect: { x: 1, y: 0, w: 0.2, h: 0.5 } }), null)
})

console.log(`\n${passed} passed`)
