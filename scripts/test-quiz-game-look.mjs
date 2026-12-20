/**
 * Guards for the 2026-12-20 look fixes, as text (jsdom applies no cascade):
 *
 * 1. The notes/practice quiz (QuizRunnerV2) stacks the answers UNDER the
 *    question on a computer, like the game quizzes. A grid that puts the
 *    answers beside the question left most of the screen empty.
 * 2. The soft answer edge applies in every reading theme, not only "light".
 * 3. Spelling Bee renders inside the learner shell without a second `.lhx`
 *    root (that root added the sidebar's width as padding again and pushed
 *    the page to the right), and its bare play screen uses `lhx-bare`.
 */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

const css = read('src/features/quiz/quizTheme.css')
assert.ok(!/quiz-single[^{]*\{[^}]*grid-template-columns/.test(css),
  'quizTheme.css lays the question card out in columns again; answers belong under the question')
assert.ok(!/grid-column:\s*2/.test(css), 'quizTheme.css still moves the answers into a second column')
assert.match(css, /\.quiz-proto\[data-quiz-theme\] \.zx-opt \{[^}]*box-shadow:\s*none/,
  'the soft answer tile must apply to every reading theme')
assert.match(css, /\.quiz-proto \.quiz-qbadge \{/, 'the game-look Q badge style is missing')

const runner = read('src/features/quiz/pages/QuizRunnerV2.jsx')
assert.match(runner, /className="quiz-qbadge"/, 'QuizRunnerV2 no longer draws the Q badge beside the question')

const bee = read('src/features/games/pages/SpellingBee.jsx')
assert.ok(!/className="lhx"/.test(bee) && !/className="lhx-page/.test(bee),
  'SpellingBee.jsx draws its own .lhx / .lhx-page inside the learner shell again')
const play = read('src/features/games/pages/SpellingBeePlay.jsx')
assert.match(play, /className="lhx lhx-bare"/, 'SpellingBeePlay must use lhx-bare to stay centred')

const beeCss = read('src/features/games/spellingBee.css')
assert.match(beeCss, /@media \(min-width: 1000px\) \{\s*\.bee-page \{ max-width: 780px/,
  'Spelling Bee lost its wider computer column')

console.log('quiz game look + Spelling Bee layout guards: ok')
