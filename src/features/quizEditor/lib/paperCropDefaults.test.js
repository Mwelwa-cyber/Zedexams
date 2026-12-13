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
  boxForDrawnRegion,
  figureMetaForCrop,
  initialCropBoxIsOwn,
  optionCropBoxIsOwn,
  recordedFigurePage,
  padAndClampBox,
  rememberOptionCrop,
  resolveOptionCropStartPage,
  resolveOptionCropBox,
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

const near = (a, b) => Math.abs(a - b) < 1e-9
const sameBox = (a, b) => a && b && ['x', 'y', 'w', 'h'].every(k => near(a[k], b[k]))

test('a drawn region is stored so that padding it gives the region back', () => {
  const drawn = { x: 0.2, y: 0.35, w: 0.5, h: 0.25 }
  const stored = boxForDrawnRegion(drawn)
  assert.ok(stored.w < drawn.w && stored.h < drawn.h)
  assert.ok(sameBox(padAndClampBox(stored), drawn))
})

test('re-cropping the same region any number of times does not grow it', () => {
  let region = { x: 0.1, y: 0.1, w: 0.3, h: 0.2 }
  const first = region
  for (let i = 0; i < 10; i += 1) region = padAndClampBox(boxForDrawnRegion(region))
  assert.ok(sameBox(region, first))
})

test('a region touching the page edges round-trips too', () => {
  for (const drawn of [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0.5, w: 0.4, h: 0.5 }, { x: 0.6, y: 0, w: 0.4, h: 0.3 }]) {
    assert.ok(sameBox(padAndClampBox(boxForDrawnRegion(drawn)), drawn))
  }
})

test('a region spilling off the page is clamped; a useless one is refused', () => {
  assert.ok(sameBox(padAndClampBox(boxForDrawnRegion({ x: -0.1, y: 0.2, w: 0.5, h: 0.3 })), { x: 0, y: 0.2, w: 0.4, h: 0.3 }))
  assert.strictEqual(boxForDrawnRegion(null), null)
  assert.strictEqual(boxForDrawnRegion({ x: 0.1, y: 0.1, w: 0, h: 0.2 }), null)
  assert.strictEqual(boxForDrawnRegion({ x: 'a', y: 0, w: 1, h: 1 }), null)
  assert.strictEqual(boxForDrawnRegion({ x: 1.2, y: 0, w: 0.2, h: 0.2 }), null)
})

test('a crop from the paper records its page and region', () => {
  const meta = figureMetaForCrop({ fromPaper: true, page: 4, rect: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 } })
  assert.strictEqual(meta.sourcePage, 4)
  assert.ok(sameBox(padAndClampBox(meta.box), { x: 0.2, y: 0.3, w: 0.4, h: 0.2 }))
})

test('a crop from the paper is marked as the admin\'s own, an importer box is not', () => {
  const meta = figureMetaForCrop({ fromPaper: true, page: 4, rect: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 } })
  assert.strictEqual(meta.manual, true)
  assert.strictEqual(initialCropBoxIsOwn({ source: { figureMeta: meta }, page: 4, fromPaper: true }), true)
  const imported = { figureMeta: { sourcePage: 4, box: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 } } }
  assert.strictEqual(initialCropBoxIsOwn({ source: imported, page: 4, fromPaper: true }), false)
})

test('"own" is only claimed where a box is actually offered', () => {
  const source = { figureMeta: figureMetaForCrop({ fromPaper: true, page: 4, rect: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 } }) }
  assert.strictEqual(initialCropBoxIsOwn({ source, page: 5, fromPaper: true }), false)
  assert.strictEqual(initialCropBoxIsOwn({ source, page: 4, fromPaper: false }), false)
  assert.strictEqual(initialCropBoxIsOwn(), false)
})

test('an option box is the admin\'s own when it is the remembered option region or a hand crop', () => {
  const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.1 }
  const remembered = { questionKey: 'q1', page: 3, box }
  assert.strictEqual(optionCropBoxIsOwn({ questionKey: 'q1', source: {}, remembered, page: 3 }), true)
  assert.strictEqual(optionCropBoxIsOwn({ questionKey: 'q2', source: {}, remembered, page: 3 }), false)
  const imported = { figureMeta: { sourcePage: 3, box } }
  assert.strictEqual(optionCropBoxIsOwn({ questionKey: 'q2', source: imported, remembered, page: 3 }), false)
  const hand = { figureMeta: { sourcePage: 3, box, manual: true } }
  assert.strictEqual(optionCropBoxIsOwn({ questionKey: 'q2', source: hand, remembered, page: 3 }), true)
  assert.strictEqual(optionCropBoxIsOwn({ questionKey: 'q1', source: hand, remembered, page: null }), false)
})

test('a crop of the question\'s own picture records nothing', () => {
  assert.strictEqual(figureMetaForCrop({ fromPaper: false, page: 4, rect: { x: 0, y: 0, w: 1, h: 1 } }), null)
  assert.strictEqual(figureMetaForCrop({ fromPaper: true, page: null, rect: { x: 0, y: 0, w: 1, h: 1 } }), null)
  assert.strictEqual(figureMetaForCrop({ fromPaper: true, page: 4, rect: null }), null)
})

test('the crop box opens on the recorded region, on its own page only', () => {
  const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
  const source = { figureMeta: { sourcePage: 6, box } }
  assert.deepStrictEqual(resolveInitialCropBox({ source, page: 6, fromPaper: true }), box)
  assert.strictEqual(resolveInitialCropBox({ source, page: 7, fromPaper: true }), null)
})

test('no recorded region, or a broken one, falls back to the modal default', () => {
  assert.strictEqual(resolveInitialCropBox({ source: {}, page: 1, fromPaper: true }), null)
  assert.strictEqual(resolveInitialCropBox({ source: null, page: 1, fromPaper: true }), null)
  assert.strictEqual(
    resolveInitialCropBox({ source: { figureMeta: { sourcePage: 2, box: { x: 0, y: 0, w: 0, h: 1 } } }, page: 2, fromPaper: true }),
    null,
  )
})

test('a page-relative box is never used when cropping the picture itself', () => {
  const source = { figureMeta: { sourcePage: 6, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } } }
  assert.strictEqual(resolveInitialCropBox({ source, page: null, fromPaper: false }), null)
  assert.strictEqual(resolveInitialCropBox({ source, page: 6, fromPaper: false }), null)
})

test('the recorded page falls back to the legacy sourcePage field', () => {
  assert.strictEqual(recordedFigurePage({ sourcePage: '3' }), 3)
  assert.strictEqual(recordedFigurePage({ figureMeta: { sourcePage: 5 }, sourcePage: 3 }), 5)
  assert.strictEqual(recordedFigurePage({}), null)
})

console.log('an option picture cropped from the paper')
const DRAWN = { x: 0.1, y: 0.5, w: 0.2, h: 0.15 }
const samePlace = (a, b) => ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1e-9)

test('the next option of the same question opens on that page, on the region just drawn', () => {
  const remembered = rememberOptionCrop({ questionKey: 'q-1', page: 4, rect: DRAWN })
  assert.strictEqual(remembered.page, 4)
  assert.strictEqual(resolveOptionCropStartPage({ questionKey: 'q-1', source: {}, remembered, rememberedPage: 9 }), 4)
  const box = resolveOptionCropBox({ questionKey: 'q-1', source: {}, remembered, page: 4 })
  // The modal pads the box it is given; padded, it is the drawn region again.
  assert.ok(samePlace(padAndClampBox(box), DRAWN))
})

test('another question does not inherit it', () => {
  const remembered = rememberOptionCrop({ questionKey: 'q-1', page: 4, rect: DRAWN })
  assert.strictEqual(resolveOptionCropBox({ questionKey: 'q-2', source: {}, remembered, page: 4 }), null)
  // It opens on the page last cropped from instead, like any hand-added question.
  assert.strictEqual(resolveOptionCropStartPage({ questionKey: 'q-2', source: {}, remembered, rememberedPage: 4 }), 4)
  assert.strictEqual(resolveOptionCropStartPage({ questionKey: 'q-2', source: {}, remembered, rememberedPage: null }), 1)
})

test('the remembered region is dropped on any other page', () => {
  const remembered = rememberOptionCrop({ questionKey: 'q-1', page: 4, rect: DRAWN })
  assert.strictEqual(resolveOptionCropBox({ questionKey: 'q-1', source: {}, remembered, page: 5 }), null)
})

test("a question's first option opens where the question's own picture was cut from", () => {
  const figure = { x: 0.2, y: 0.3, w: 0.4, h: 0.2 }
  const source = { figureMeta: { sourcePage: 6, box: figure } }
  assert.strictEqual(resolveOptionCropStartPage({ questionKey: 'q-1', source, remembered: null, rememberedPage: 2 }), 6)
  assert.deepStrictEqual(resolveOptionCropBox({ questionKey: 'q-1', source, remembered: null, page: 6 }), figure)
  assert.strictEqual(resolveOptionCropBox({ questionKey: 'q-1', source, remembered: null, page: 7 }), null)
})

test('nothing is remembered without a question, a page and a usable region', () => {
  assert.strictEqual(rememberOptionCrop({ questionKey: '', page: 4, rect: DRAWN }), null)
  assert.strictEqual(rememberOptionCrop({ questionKey: 'q-1', page: 0, rect: DRAWN }), null)
  assert.strictEqual(rememberOptionCrop({ questionKey: 'q-1', page: 4, rect: { x: 0, y: 0, w: 0, h: 1 } }), null)
  assert.strictEqual(rememberOptionCrop({ questionKey: 'q-1', page: 4, rect: null }), null)
  // A question with no key never matches a remembered crop.
  const remembered = rememberOptionCrop({ questionKey: 'q-1', page: 4, rect: DRAWN })
  assert.strictEqual(resolveOptionCropBox({ questionKey: undefined, source: {}, remembered, page: 4 }), null)
})

console.log(`\n${passed} passed`)
