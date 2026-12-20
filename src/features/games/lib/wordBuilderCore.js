/**
 * Pure logic for the `word_builder` engine — the prototype-v3 spelling
 * sprint (learner redesign step 4, the second rebuilt mechanic).
 *
 * The mechanic is the prototype's, minus its clock: a round is a FIXED
 * SET of `ROUND_WORDS` words off a shuffled queue. Each word shows its
 * clue (or, when text-to-speech is available, sometimes only says the
 * word aloud), its letters shuffled into tap tiles — the word's OWN
 * letters, no decoys — and auto-checks when every slot is filled:
 * correct pays 20 × combo and advances, wrong shakes, resets the combo
 * and clears the slots for another try. The round ends on the last word.
 *
 * The prototype ran this on a 60-second countdown. PROMPT 7b deleted it,
 * and this engine is the clearest case for why: spelling is accuracy,
 * never speed, and a clock on a spelling sprint punishes the slower
 * speller who is the entire reason the game exists. Nothing counts down.
 *
 * Content comes from the game doc's `questions` array
 * ({ question: clue, answer: word }), the same shape the old engine
 * read, with the prototype's word list as the fallback for a doc with
 * no usable words. No React, no DOM; every draw takes an injectable
 * `rng` so scripts/test-word-builder.mjs can drive it deterministically.
 */

/** Words in one round — the fixed set that replaced the countdown. */
export const ROUND_WORDS = 8

/** The prototype's word list — the fallback when a game doc has none. */
export const FALLBACK_WORDS = [
  { word: 'MARKET', clue: 'A place where people buy and sell things.' },
  { word: 'AUDIENCE', clue: 'The people watching or listening to a show.' },
  { word: 'HONORARY', clue: 'Given as an honour, without the usual duties.' },
  { word: 'EMPEROR', clue: 'A male ruler of an empire.' },
  { word: 'CAMPAIGN', clue: 'Activities to win an election or support.' },
  { word: 'INTELLIGENT', clue: 'Clever and quick to understand.' },
  { word: 'EMBARRASSED', clue: 'Feeling shy or silly in front of others.' },
  { word: 'POSTPONED', clue: 'Moved to a later time.' },
  { word: 'FAVOURITE', clue: 'The one you like best.' },
  { word: 'APARTMENT', clue: 'A set of rooms to live in; a flat.' },
]

function shuffled(list, rng = Math.random) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * The playable words of a game doc: uppercased, letters only (spaces and
 * punctuation cannot become tap tiles), clue from `question`.
 */
export function playableWords(questions) {
  return (questions || [])
    .map((q) => ({
      word: String(q?.answer || '').toUpperCase().trim(),
      clue: String(q?.question || '').trim(),
      // The BAND travels too. A stage belongs to a chapter, and a chapter is a
      // difficulty band — so `wordsForStage` has to be able to filter to one
      // without going back to the bank for a second lookup.
      band: q?.band || null,
      // The pre-generated pronunciation, when the word has one. Travels with
      // the item so the round plays a static file rather than spending one of
      // the learner's daily AI calls on a word an admin already voiced.
      audio: q?.audio || '',
      // The pack entry travels with the word so the "break it up" coach can
      // find its chunks after a miss without looking the word up again.
      source: q || null,
    }))
    .filter((it) => it.word.length >= 2 && /^[A-Z]+$/.test(it.word))
}

/** A fresh shuffled queue — the game's own words, or the fallback list. */
export function wordQueue(questions, rng = Math.random) {
  const words = playableWords(questions)
  return shuffled(words.length ? words : FALLBACK_WORDS, rng)
}

/** The word's own letters as shuffled tap tiles (prototype: no decoys). */
export function tilesFor(word, rng = Math.random) {
  return shuffled(String(word).split(''), rng).map((letter) => ({ letter, used: false }))
}

/**
 * Plausible decoy letters — letters a speller might reach for and that are
 * NOT in the word.
 *
 * Drawn from the letters English spelling mistakes are actually made of
 * (vowels first, then the common consonants), never at random from the
 * alphabet: a decoy `Q` beside `NEIGHBOUR` is not a temptation, it is a
 * letter the child can rule out on sight, which makes the exercise easier
 * rather than harder.
 *
 * A decoy is never a letter the word already needs — that would make the
 * exercise IMPOSSIBLE, because the learner would place a duplicate into a
 * slot the checker expects to be empty and could never finish. This is the
 * property `test:word-builder` pins.
 */
export const DECOY_POOL = 'aeiouystrncldpmbhgfk'.toUpperCase().split('')

/** How many decoys a word of this length earns. Short words get none. */
export function decoyCountFor(wordLength) {
  const n = Number(wordLength) || 0
  if (n <= 4) return 0
  if (n <= 6) return 1
  if (n <= 9) return 2
  return 3
}

/** The decoy letters for a word — never one the word itself uses. */
export function decoysFor(word, rng = Math.random, count = null) {
  const letters = new Set(String(word).toUpperCase().split(''))
  const wanted = count == null ? decoyCountFor(String(word).length) : Math.max(0, count)
  if (!wanted) return []
  return shuffled(DECOY_POOL.filter((letter) => !letters.has(letter)), rng).slice(0, wanted)
}

/**
 * The tap tiles for a word: its own letters plus plausible decoys, shuffled
 * together so a decoy cannot be spotted by position.
 *
 * Each tile records whether it is a decoy — not to render differently (that
 * would give the game away) but so a tap on one can be told apart from a
 * spelling decision when the round is scored.
 */
export function tilesWithDecoys(word, rng = Math.random, decoyCount = null) {
  const own = String(word).toUpperCase().split('').map((letter) => ({ letter, decoy: false }))
  const fake = decoysFor(word, rng, decoyCount).map((letter) => ({ letter, decoy: true }))
  return shuffled([...own, ...fake], rng).map((tile) => ({ ...tile, used: false }))
}

/** The 26 letters, in the order a learner says them. */
export const ALPHABET = Object.freeze('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''))

/**
 * The tap tiles for a HARD stage: every letter of the alphabet, in order.
 *
 * The usual tiles are the word's own letters plus a few decoys, which still
 * lets a learner solve a word by arranging what they are given. Here nothing
 * about the word is on the board, so the spelling has to come from the
 * learner. A tile is never used up, because a word may need a letter twice.
 */
export function alphabetTiles() {
  return ALPHABET.map((letter) => ({ letter, decoy: false, used: false }))
}

/** The guess read off the placed tile indices. */
export function guessFrom(placed, tiles) {
  return placed.map((i) => tiles[i]?.letter || '').join('')
}

/** Points for a solved word — 20 × the current combo multiplier. */
export function solveGain(combo) {
  return 20 * Math.max(1, Math.floor(Number(combo) || 1))
}

/** Stars for a finished round — the prototype's word-game thresholds. */
export function starsForWordScore(score) {
  const s = Number(score) || 0
  return s >= 140 ? 3 : s >= 60 ? 2 : 1
}

/**
 * Whether this word plays in listen mode (the clue is replaced by
 * "tap what you hear" + the word spoken aloud). Only when speech is
 * available, and then half the time — the prototype's coin flip.
 */
export function pickListenMode(ttsAvailable, rng = Math.random) {
  return Boolean(ttsAvailable) && rng() < 0.5
}

/**
 * Map a finished round onto the shared `useGameFinish` result shape —
 * solved words count as correct answers, failed checks as wrong ones,
 * and the peak combo is the round's best streak. `timeSpent` is the
 * learner's actual elapsed seconds — a record, never a score.
 */
export function roundResult({ game, score, solved, misses, peakCombo, timeSpent }) {
  const correct = Math.max(0, Math.floor(Number(solved) || 0))
  const wrong = Math.max(0, Math.floor(Number(misses) || 0))
  const attempts = correct + wrong
  return {
    game,
    score: Math.max(0, Math.floor(Number(score) || 0)),
    correct,
    wrong,
    accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
    bestStreak: Math.max(0, Math.floor(Number(peakCombo) || 0)),
    // MEASURED, not the old fixed round length. Still recorded (My Progress
    // and the weekly report read it) — it is simply never scored or ranked.
    timeSpent: Math.max(0, Math.floor(Number(timeSpent) || 0)),
  }
}
