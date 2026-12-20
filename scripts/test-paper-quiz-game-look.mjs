/**
 * Guards for the past paper quiz's game look (2026-12-20, from the "Past
 * paper quiz new look" mockup Mahenga approved), as text (jsdom applies no
 * cascade): the question screen draws the question in a card with a "Q46"
 * badge, the answers stacked under it, and a reading passage in a box that
 * scrolls on its own. Only the runner's numbered card takes the look; the
 * results review and Take a quiz keep theirs.
 */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

const card = read('src/features/papers/quiz/components/QuestionCard.jsx')
assert.match(card, /numberBadge = null/, 'QuestionCard lost its numberBadge prop (default off)')
assert.match(card, /className=\{numberBadge \? 'pq-qwrap pq-qcard' : 'pq-qwrap'\}/,
  'QuestionCard must only become the game card when given a number')
assert.match(card, /<span className="pq-qbadge">Q\{numberBadge\}<\/span>/, 'the Q badge is missing')

const runner = read('src/features/papers/quiz/components/QuizRunner.jsx')
assert.match(runner, /numberBadge=\{currentIndex \+ 1\}/,
  'the runner must number the badge like its "Question N of M" line')

const css = read('src/features/papers/quiz/paperQuiz.css')
assert.match(css, /\.pq-runner \.pq-qcard \{/, 'the question card style is missing')
assert.match(css, /\.pq-runner \.pq-qcard \.pq-passage \{[^}]*overflow-y:\s*auto/,
  'a long passage must scroll inside its box so the question stays in view')
assert.ok(!/\.pq-qcard[^{]*\{[^}]*grid-template-columns/.test(css),
  'the answers belong under the question, not beside it')
for (const sel of ['.pq-opt.is-chosen', '.pq-opt.is-correct', '.pq-opt.is-wrong']) {
  assert.ok(css.includes(sel), `${sel} must still be drawn (exam and practice states)`)
}

console.log('paper quiz game look guards: ok')
