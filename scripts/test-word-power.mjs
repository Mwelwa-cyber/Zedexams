/**
 * Tests for Word Power, the Grade 7 vocabulary game:
 *   - the word list (src/data/vocabularyBank.js) is complete and playable
 *   - the rules in src/features/games/lib/vocabularyCore.js: which words a
 *     round holds, when a missed word comes back, when a word counts as known,
 *     and what a round scores.
 *
 * Run: node scripts/test-word-power.mjs
 * Plain node script, throws on assertion failure — repo test convention.
 */
import { VOCABULARY_BANK } from '../src/data/vocabularyBank.js'
import {
  MASTERY_DAYS,
  POINTS_PER_WORD,
  ROUND_SIZE,
  addDays,
  buildDailySet,
  choiceLetter,
  choicesFor,
  countMastered,
  dayKey,
  emptyProgress,
  isValidEntry,
  normalizeProgress,
  recordAnswer,
  roundResult,
  starsForScore,
  storageKey,
} from '../src/features/games/lib/vocabularyCore.js'

let passed = 0
function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`)
  passed++
}

function mulberry32(seed) {
  let s = seed >>> 0
  return function () {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ── the word list ─────────────────────────────────────────────── */

assert(VOCABULARY_BANK.length >= 30, `bank holds ${VOCABULARY_BANK.length} words, want at least 30`)
for (const entry of VOCABULARY_BANK) {
  assert(isValidEntry(entry), `"${entry?.word}" is not a playable entry`)
}
const lowerWords = VOCABULARY_BANK.map((e) => e.word.toLowerCase())
assert(new Set(lowerWords).size === lowerWords.length, 'no word appears twice in the bank')
// The first ten are the words Mahenga saw in the preview, in that order.
const PREVIEW = ['drought', 'famine', 'courageous', 'ancient', 'generous', 'scarce', 'reluctant', 'punctual', 'abundant', 'fragile']
assert(PREVIEW.every((w, i) => VOCABULARY_BANK[i].word === w), 'the bank opens with the ten preview words')
// No meaning may give away its own word.
for (const entry of VOCABULARY_BANK) {
  assert(!entry.meaning.toLowerCase().includes(entry.word.toLowerCase()), `the meaning of "${entry.word}" names the word`)
}

/* ── isValidEntry rejects what cannot be played ────────────────── */

const good = { word: 'vast', meaning: 'very large', sentence: 'The desert is vast.', wrong: ['very small', 'very loud'] }
assert(isValidEntry(good), 'a complete entry is valid')
assert(!isValidEntry({ ...good, sentence: 'The desert is huge.' }), 'a sentence that does not use the word is refused')
assert(!isValidEntry({ ...good, wrong: ['very small'] }), 'one wrong meaning is refused')
assert(!isValidEntry({ ...good, wrong: ['very large', 'tiny'] }), 'a wrong meaning equal to the right one is refused')
assert(!isValidEntry({ ...good, meaning: '' }), 'an empty meaning is refused')
assert(!isValidEntry(null), 'null is refused')

/* ── days ──────────────────────────────────────────────────────── */

assert(dayKey(new Date(2026, 11, 16, 23, 59)) === '2026-12-16', 'dayKey is the local date')
assert(addDays('2026-12-31', 1) === '2027-01-01', 'addDays crosses a year')
assert(addDays('2026-12-16', 7) === '2026-12-23', 'addDays adds a week')

/* ── storage ───────────────────────────────────────────────────── */

assert(storageKey('abc') === 'zedexams:vocab:g7:abc', 'progress is stored per learner')
assert(storageKey(null) === 'zedexams:vocab:g7:guest', 'a signed-out learner has a guest key')
assert(Object.keys(normalizeProgress('junk').words).length === 0, 'unreadable progress starts empty')
assert(Object.keys(normalizeProgress(null).words).length === 0, 'missing progress starts empty')

/* ── a round's words ───────────────────────────────────────────── */

const today = '2026-12-16'
const first = buildDailySet(VOCABULARY_BANK, emptyProgress(), today)
assert(first.length === ROUND_SIZE, `a first round has ${ROUND_SIZE} words`)
assert(first.map((e) => e.word).join() === PREVIEW.join(), 'a first round is the first ten words in order')

// Play the first round: miss two, get the rest right.
let progress = emptyProgress()
for (const entry of first) {
  const right = !['famine', 'scarce'].includes(entry.word)
  progress = recordAnswer(progress, entry.word, right, today)
}
const again = buildDailySet(VOCABULARY_BANK, progress, today)
assert(!again.some((e) => PREVIEW.includes(e.word)), 'a second round the same day brings new words')

const tomorrow = addDays(today, 1)
const nextDay = buildDailySet(VOCABULARY_BANK, progress, tomorrow)
assert(nextDay[0].word === 'famine' && nextDay[1].word === 'scarce', 'missed words come back first the next day')
assert(nextDay.length === ROUND_SIZE, 'the rest of tomorrow is filled')
const reviews = nextDay.slice(2).filter((e) => PREVIEW.includes(e.word))
assert(reviews.length === ROUND_SIZE / 2, `tomorrow repeats half a round of yesterday's right words (got ${reviews.length})`)
assert(nextDay.some((e) => !PREVIEW.includes(e.word)), 'tomorrow still brings new words')

// A word right on the first day comes back after REVIEW_GAPS[0] days.
assert(progress.words.drought.due === addDays(today, 1), 'one right day: due after 1 day')

/* ── mastery ───────────────────────────────────────────────────── */

let p = emptyProgress()
p = recordAnswer(p, 'vast', true, '2026-12-01')
p = recordAnswer(p, 'vast', true, '2026-12-01')
assert(p.words.vast.rightDays.length === 1, 'two rights on one day count once')
assert(p.words.vast.due === '2026-12-02', 'one right day: back tomorrow')
p = recordAnswer(p, 'vast', true, '2026-12-02')
assert(p.words.vast.due === '2026-12-05', 'two right days: back in three days')
assert(!p.words.vast.mastered, 'two right days is not yet known')
p = recordAnswer(p, 'vast', true, '2026-12-05')
assert(p.words.vast.rightDays.length === MASTERY_DAYS, 'three right days recorded')
assert(p.words.vast.mastered === true && p.words.vast.due === null, `${MASTERY_DAYS} right days makes a word known`)
assert(countMastered(p) === 1, 'countMastered counts it')
p = recordAnswer(p, 'vast', false, '2026-12-10')
assert(p.words.vast.mastered === false && p.words.vast.due === '2026-12-11', 'a miss takes a known word back to tomorrow')
assert(countMastered(p) === 0, 'and it is no longer counted as known')

// recordAnswer never mutates what it is given.
const frozen = Object.freeze({ v: 1, words: Object.freeze({}) })
const after = recordAnswer(frozen, 'vast', true, today)
assert(after !== frozen && Object.keys(frozen.words).length === 0, 'recordAnswer returns a new record')

// Known words are only repeated once everything else is used up.
let allKnown = emptyProgress()
for (const entry of VOCABULARY_BANK.slice(0, VOCABULARY_BANK.length - 3)) {
  for (const day of ['2026-11-01', '2026-11-02', '2026-11-05']) allKnown = recordAnswer(allKnown, entry.word, true, day)
}
const late = buildDailySet(VOCABULARY_BANK, allKnown, today)
assert(late.slice(0, 3).every((e) => !allKnown.words[e.word]), 'unseen words come before known ones')
assert(late.length === ROUND_SIZE, 'a round is still full when most words are known')

/* ── choices ───────────────────────────────────────────────────── */

const rng = mulberry32(7)
const positions = new Set()
for (let i = 0; i < 40; i += 1) {
  const choices = choicesFor(VOCABULARY_BANK[0], rng)
  assert(choices.length === 3, 'three choices')
  assert(choices.filter((c) => c.correct).length === 1, 'exactly one right choice')
  assert(choices.find((c) => c.correct).text === VOCABULARY_BANK[0].meaning, 'the right choice is the meaning')
  positions.add(choices.findIndex((c) => c.correct))
}
assert(positions.size === 3, 'the right meaning is not always in the same place')

// The choices used to have no letters, so a learner could not say which one
// they meant. Letters go by place: first is A whatever was shuffled into it.
assert(choiceLetter(0) === 'A' && choiceLetter(1) === 'B' && choiceLetter(2) === 'C', 'choices are lettered A, B, C by place')
assert(choiceLetter(3) === '' && choiceLetter(-1) === '' && choiceLetter(undefined) === '', 'a place with no choice has no letter')
{
  const lettered = choicesFor(VOCABULARY_BANK[0], mulberry32(11)).map((c, i) => choiceLetter(i))
  assert(lettered.join('') === 'ABC', 'every one of a word\'s choices gets its own letter')
}

/* ── scoring ───────────────────────────────────────────────────── */

assert(starsForScore(10, 10) === 3 && starsForScore(9, 10) === 3, '9-10 right is three stars')
assert(starsForScore(8, 10) === 2 && starsForScore(6, 10) === 2, '6-8 right is two stars')
assert(starsForScore(5, 10) === 1 && starsForScore(0, 10) === 1, 'under 6 is one star')
const result = roundResult({ game: { id: 'g' }, correct: 7, wrong: 3, bestStreak: 4, timeSpent: 90 })
assert(result.score === 7 * POINTS_PER_WORD, 'score is 15 points per word known')
assert(result.correct === 7 && result.wrong === 3 && result.bestStreak === 4, 'round counts are passed through')
assert(result.accuracy === 70, `accuracy is a percentage (got ${result.accuracy})`)

console.log(`test-word-power: ${passed} checks passed`)
