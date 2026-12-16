/**
 * The quiz runner must leave room for the question on a phone turned sideways.
 *
 * WHAT WENT WRONG
 * QuizRunnerV2 pinned a header to the top and a three-row bar to the bottom.
 * In landscape a phone is ~360-420px tall, so the question got a thin strip
 * between them. The fix is CSS (src/index.css, short landscape media query)
 * keyed on class names in the JSX. Nothing ties the two together, so a rename
 * on either side would quietly bring the strip back. This test is that tie.
 *
 * node src/features/quiz/pages/quizLandscapeLayout.test.js
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const jsx = readFileSync(join(here, 'QuizRunnerV2.jsx'), 'utf8')
const css = readFileSync(join(here, '../../../index.css'), 'utf8')

let passed = 0
const t = (name, fn) => { fn(); passed++; console.log('ok -', name) }

const start = css.indexOf('@media (orientation: landscape) and (max-height: 500px)')
const block = start === -1 ? '' : css.slice(start, css.indexOf('\n}\n', start) + 2)

t('index.css has the short-landscape rule', () => {
  assert.ok(block, 'missing @media (orientation: landscape) and (max-height: 500px)')
})
t('in short landscape the header stops being pinned', () => {
  assert.match(block, /\.zx-quiz-top\s*\{[^}]*position:\s*static/)
})
t('in short landscape the bottom bar drops its progress rows', () => {
  assert.match(block, /\.zx-quiz-bottom-progress\s*\{[^}]*display:\s*none/)
})
t('in short landscape the page padding shrinks to the one-row bar', () => {
  assert.match(block, /\.zx-quiz-body\s*\{[^}]*padding-bottom/)
})
t('the quiz runner uses every class the rule targets', () => {
  assert.match(jsx, /className="[^"]*\bzx-quiz-top\b[^"]*\bsticky\b/)
  assert.match(jsx, /className="[^"]*\bzx-quiz-body\b/)
  assert.match(jsx, /className="[^"]*\bzx-quiz-bottom\b[^"]*\bfixed\b/)
  // The section label row, and whichever progress row is shown (dots or bar).
  const progressRows = jsx.match(/\bzx-quiz-bottom-progress\b/g) || []
  assert.equal(progressRows.length, 3)
})
t('the Prev / Submit / Next row is NOT hidden', () => {
  const navRowAt = jsx.indexOf('← Prev')
  const navRowStart = jsx.lastIndexOf('<div className="', navRowAt)
  assert.doesNotMatch(jsx.slice(navRowStart, navRowAt), /zx-quiz-bottom-progress/)
})

console.log(`\n${passed} passed`)
