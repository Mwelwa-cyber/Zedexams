/**
 * Tests for the Quiz Editor's paper panel rules. Plain `node` ES-module
 * script — throws on the first failed assertion.
 *
 * Run: node src/features/quizEditor/lib/paperPanel.test.js
 */

import assert from 'node:assert'
import {
  PAPER_ZOOM_FIT,
  PAPER_ZOOM_LEVELS,
  canStepPaperPage,
  canStepPaperZoom,
  clampPaperPage,
  normalizePaperZoom,
  paperPageLabel,
  paperZoomLabel,
  questionPaperPage,
  stepPaperPage,
  stepPaperZoom,
} from './paperPanel.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

test('a page is kept inside the paper', () => {
  assert.strictEqual(clampPaperPage(3, 12), 3)
  assert.strictEqual(clampPaperPage(40, 12), 12)
  assert.strictEqual(clampPaperPage(0, 12), 1)
  assert.strictEqual(clampPaperPage(-2, 12), 1)
  assert.strictEqual(clampPaperPage('4', 12), 4)
})

test('anything that is not a page is page 1', () => {
  for (const junk of [null, undefined, '', 'abc', NaN, 2.5, {}, '3 of 12']) {
    assert.strictEqual(clampPaperPage(junk, 12), 1, String(junk))
  }
})

test('an unknown page count clamps the low end only', () => {
  assert.strictEqual(clampPaperPage(40, null), 40)
  assert.strictEqual(clampPaperPage(40, 0), 40)
  assert.strictEqual(clampPaperPage(0, undefined), 1)
})

test('Previous and Next stop at the ends', () => {
  assert.strictEqual(stepPaperPage(1, -1, 12), 1)
  assert.strictEqual(stepPaperPage(1, 1, 12), 2)
  assert.strictEqual(stepPaperPage(12, 1, 12), 12)
  assert.strictEqual(stepPaperPage(12, -1, 12), 11)
  assert.strictEqual(canStepPaperPage(1, -1, 12), false)
  assert.strictEqual(canStepPaperPage(1, 1, 12), true)
  assert.strictEqual(canStepPaperPage(12, 1, 12), false)
  // A one-page paper has nowhere to go.
  assert.strictEqual(canStepPaperPage(1, 1, 1), false)
  assert.strictEqual(canStepPaperPage(1, -1, 1), false)
})

test('Next still works while the page count is unknown', () => {
  assert.strictEqual(stepPaperPage(3, 1, null), 4)
  assert.strictEqual(canStepPaperPage(3, 1, null), true)
  assert.strictEqual(canStepPaperPage(1, -1, null), false)
})

test('the page label names the count only when it is known', () => {
  assert.strictEqual(paperPageLabel(3, 12), 'Page 3 of 12')
  assert.strictEqual(paperPageLabel(3, null), 'Page 3')
  assert.strictEqual(paperPageLabel(40, 12), 'Page 12 of 12')
})

test('zoom starts at fit-to-width and steps through fixed levels', () => {
  assert.strictEqual(PAPER_ZOOM_LEVELS[0], PAPER_ZOOM_FIT)
  assert.deepStrictEqual([...PAPER_ZOOM_LEVELS].sort((a, b) => a - b), PAPER_ZOOM_LEVELS)
  assert.strictEqual(stepPaperZoom(1, 1), 1.5)
  assert.strictEqual(stepPaperZoom(1.5, 1), 2)
  assert.strictEqual(stepPaperZoom(2, -1), 1.5)
})

test('zoom is held at both ends', () => {
  const max = PAPER_ZOOM_LEVELS[PAPER_ZOOM_LEVELS.length - 1]
  assert.strictEqual(stepPaperZoom(max, 1), max)
  assert.strictEqual(stepPaperZoom(PAPER_ZOOM_FIT, -1), PAPER_ZOOM_FIT)
  assert.strictEqual(canStepPaperZoom(max, 1), false)
  assert.strictEqual(canStepPaperZoom(PAPER_ZOOM_FIT, -1), false)
  assert.strictEqual(canStepPaperZoom(PAPER_ZOOM_FIT, 1), true)
})

test('an unusable zoom is fit-to-width; an off-step one snaps to the nearest', () => {
  for (const junk of [null, undefined, 'x', NaN, 0, -1]) {
    assert.strictEqual(normalizePaperZoom(junk), PAPER_ZOOM_FIT, String(junk))
  }
  assert.strictEqual(normalizePaperZoom(1.4), 1.5)
  assert.strictEqual(normalizePaperZoom(99), 3)
  assert.strictEqual(paperZoomLabel(1), '100%')
  assert.strictEqual(paperZoomLabel(1.5), '150%')
})

test('a picture cropped from the paper gives the question its page', () => {
  assert.strictEqual(questionPaperPage({ figureMeta: { sourcePage: 4 } }), 4)
  // The crop wins over the importer's page.
  assert.strictEqual(questionPaperPage({ figureMeta: { sourcePage: 4 }, sourcePage: 2 }), 4)
})

test("the importer's numeric page counts", () => {
  assert.strictEqual(questionPaperPage({ sourcePage: 6 }), 6)
  assert.strictEqual(questionPaperPage({ sourcePage: '6', sourceQuestionNumber: 21 }), 6)
})

test('an old import that stored the QUESTION NUMBER in sourcePage has no page', () => {
  // Pre-fix imports: sourcePage is a string holding the printed number and
  // there is no sourceQuestionNumber. "Show on paper" must not open page 37.
  assert.strictEqual(questionPaperPage({ sourcePage: '37' }), null)
})

test('a hand-typed question has no known page', () => {
  assert.strictEqual(questionPaperPage({ text: 'What is 2 + 2?' }), null)
  assert.strictEqual(questionPaperPage({ sourcePage: 0 }), null)
  assert.strictEqual(questionPaperPage({ figureMeta: { sourcePage: 'x' } }), null)
  assert.strictEqual(questionPaperPage(null), null)
  assert.strictEqual(questionPaperPage(undefined), null)
})

console.log(`\npaperPanel: ${passed} tests passed`)
