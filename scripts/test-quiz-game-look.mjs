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

// 4. (2026-12-21) The Spelling Bee column fills the shell's page column.
//    `.bee-page` is a flex item of `.lhx-page`; `margin: 0 auto` stops the
//    stretch, so without a width the page shrank to its content and the
//    loading card drew as a thin white sliver.
assert.match(beeCss, /\.bee-page \{ width: 100%;/, 'Spelling Bee .bee-page lost width: 100% (the page shrinks to its content)')
assert.ok(!/lhx-skel/.test(bee), 'SpellingBee.jsx loads with an empty skeleton again; it collapses to nothing in the centred column')

// 5. Pages mounted OUTSIDE the learner shell (the race screens and the game
//    page's own loading / lock / timed-quiz screens) must use `lhx-bare`.
//    A plain `.lhx` adds the sidebar's width as left padding from 1000px,
//    with no sidebar there, which pushed them off to the right.
for (const file of ['DuelRace.jsx', 'DuelLive.jsx', 'PlayGame.jsx']) {
  const src = read(`src/features/games/pages/${file}`)
  assert.ok(!/className="lhx"/.test(src), `${file} mounts a plain .lhx outside the learner shell; use "lhx lhx-bare"`)
}
const proto = read('src/features/games/gamesProto.css')
assert.match(proto, /\.lhx-vs-wrap > \.lhx-skel,\s*\.lhx-vs-wrap > \.lhx-btn-block \{ width: 100%; max-width: 420px; \}/,
  'the race screens lost their one readable width for the searching bar and buttons')

// 6. (2026-12-29) The keyboard's place shows on the answers, the bookmark and
//    the timer. They set `box-shadow`, so the app-wide ring (a shadow in
//    index.css) never draws on them; they need an outline of their own.
const outlined = css.match(/([^{}]*)\{ outline: 3px solid var\(--text\); outline-offset: 2px; \}/)?.[1] || ''
for (const sel of ['.quiz-proto .zx-opt', '.quiz-proto button.quiz-card-shadow', '.quiz-proto .quiz-topbar .zx-timer']) {
  assert.ok(outlined.includes(`${sel}:focus-visible`), `${sel} lost its keyboard outline`)
}

console.log('quiz game look + Spelling Bee + bare game page layout guards: ok')
