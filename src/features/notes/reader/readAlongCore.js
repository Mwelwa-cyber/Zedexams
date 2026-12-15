/**
 * readAlongCore — the pure half of the note "Listen" read-along.
 *
 * A note reading is a recorded audio file plus its word timings
 * ({ text, start, end } per spoken word, seconds). The recording's
 * script is the note's text lightly reworded for speech ("(chewing)" is
 * read "when you chew"), and may read text that is not on screen at that
 * moment (a Learn section not yet revealed, a tap-to-explore card). So
 * the spoken words are matched to the words on the page TOLERANTLY: in
 * order, with a short look-ahead, and a skip forward only counts when
 * the next spoken word agrees — a stray "the" must not drag the
 * highlight half a page ahead. Spoken words with no match on the page
 * simply highlight nothing there (the player's caption still shows them).
 *
 * No DOM, no audio: everything here runs under plain `node`
 * (readAlongCore.test.js).
 */

// A word: letters/digits, with inner . ' ’ - joins ("1.1", "food’s",
// "well-known"). Trailing punctuation is not part of the word.
const WORD_RE = /[\p{L}\p{N}]+(?:[.'’-][\p{L}\p{N}]+)*/gu

/** Lowercase, accents and apostrophes stripped: the form two words are
 * compared in. */
export function normalizeWord(raw) {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .toLowerCase()
}

/** The words of a piece of text, with their character offsets — what a
 * DOM Range needs to highlight one of them in its text node. */
export function tokenizeText(text) {
  const out = []
  const s = String(text ?? '')
  for (const m of s.matchAll(WORD_RE)) {
    out.push({ norm: normalizeWord(m[0]), start: m.index, end: m.index + m[0].length })
  }
  return out
}

/** One spoken token ("System.", "mouth,") → its comparison form. A token
 * that holds two words ("mouth→gullet") compares on its first. */
export function spokenNorm(text) {
  const first = tokenizeText(text)[0]
  return first ? first.norm : ''
}

/** Same word, allowing a spoken/written stem difference of the
 * "chew"/"chewing" kind for words long enough not to collide. */
export function wordsMatch(a, b) {
  if (!a || !b) return false
  if (a === b) return true
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.length >= 4 && long.startsWith(short) && long.length - short.length <= 3
}

/**
 * Match spoken words to written words, in order. A part read in a
 * different place from where the page shows it is found again only on
 * three words in a row.
 * @param {string[]} spoken  normalised spoken words
 * @param {string[]} written normalised words on the page, in reading order
 * @returns {number[]} for each spoken word, the index of its written
 *   word, or -1 when it has none.
 */
const LITTLE_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'is', 'are', 'it', 'its', 'of', 'to', 'in', 'into', 'on', 'by', 'for', 'with', 'from', 'that', 'this', 'which', 'where'])

export function alignWords(spoken, written, { lookahead = 30 } = {}) {
  const out = []
  let j = 0
  // A skip forward is only taken when the spoken words after it agree
  // with the page too: one more word for a short skip, two for a long
  // one (past a tip box or a heading the reading leaves out).
  const agrees = (i, k, n) => {
    for (let d = 1; d <= n; d += 1) {
      if (spoken[i + d] == null) return true
      if (!wordsMatch(spoken[i + d], written[k + d])) return false
    }
    return true
  }
  for (let i = 0; i < spoken.length; i += 1) {
    const s = spoken[i]
    let found = -1
    const stop = Math.min(written.length, j + lookahead)
    for (let k = j; k < stop; k += 1) {
      if (!wordsMatch(s, written[k])) continue
      // A longer word a step or two ahead ("duodenum" after "the", which
      // the page leaves out) is taken on its own: it cannot be confused.
      const sure = k - j <= 3 && s.length >= 5 && !LITTLE_WORDS.has(s)
      if (k === j || sure || agrees(i, k, k - j > 6 ? 2 : 1)) {
        found = k
        break
      }
    }
    // Not nearby: the page may show this part elsewhere (Revise lifts
    // the key points to the top). Re-anchor anywhere, but only on three
    // words in a row.
    // Ahead first, then behind, and never on a little word ("the", "is"),
    // which repeats everywhere and would pull the highlight backwards.
    if (found < 0 && spoken[i + 2] != null && !LITTLE_WORDS.has(s)) {
      const order = []
      for (let k = stop; k < written.length; k += 1) order.push(k)
      for (let k = 0; k < j; k += 1) order.push(k)
      for (const k of order) {
        if (wordsMatch(s, written[k]) && agrees(i, k, 2)) { found = k; break }
      }
    }
    out.push(found)
    if (found >= 0) j = found + 1
  }
  return out
}

/** Index of the word being spoken at time `t` (seconds): the last word
 * that has started. -1 before the first word. */
export function activeWordIndex(words, t) {
  if (!Array.isArray(words) || words.length === 0 || !(t >= words[0].start)) return -1
  let lo = 0
  let hi = words.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (words[mid].start <= t) lo = mid
    else hi = mid - 1
  }
  return lo
}

const ENDS_SENTENCE = /[.!?]["'’”)]*$/

/** The caption around word `i`: its sentence, or at most `max` words of
 * it centred on `i` when the sentence is long. Returns [from, to)
 * indices into `words`. */
export function captionRange(words, i, max = 14) {
  if (!Array.isArray(words) || words.length === 0 || i < 0) return [0, 0]
  let from = i
  while (from > 0 && !ENDS_SENTENCE.test(words[from - 1].text)) from -= 1
  let to = i + 1
  while (to < words.length && !ENDS_SENTENCE.test(words[to - 1].text)) to += 1
  if (to - from <= max) return [from, to]
  const half = Math.floor(max / 2)
  const start = Math.max(from, Math.min(i - half, to - max))
  return [start, start + max]
}

/** A reading's timing file, checked: only words with a text and a sane
 * start/end survive, in time order. Anything else → null. */
export function parseReadingWords(data) {
  const list = Array.isArray(data) ? data : data?.words
  if (!Array.isArray(list)) return null
  const words = list
    .filter((w) => w && typeof w.text === 'string' && w.text.trim()
      && Number.isFinite(w.start) && Number.isFinite(w.end) && w.end >= w.start)
    .map((w) => ({ text: w.text, start: w.start, end: w.end }))
    .sort((a, b) => a.start - b.start)
  return words.length ? words : null
}

/**
 * Every piece of text a note block holds (its words, captions, list
 * items, card names and roles…), flattened, so the reading can tell
 * whether words it is about to speak live in a part of the note that
 * is not on screen yet. Markup (**bold**, [[word]]) is stripped by the
 * caller's `plain` function.
 */
export function blockTexts(block, plain = (s) => s) {
  const out = []
  const walk = (v, key) => {
    if (typeof v === 'string') {
      if (!['id', 'type', 'url', 'key', 'quizKey', 'alt'].includes(key)) out.push(plain(v))
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key))
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k))
  }
  walk(block, '')
  return out
}

/** Comparison-form words of some text. */
export function textNorms(text) {
  return tokenizeText(text).map((t) => t.norm)
}

/** True when the words of `phrase` occur together, in order, in `tokens`. */
export function containsPhrase(tokens, phrase) {
  if (!phrase.length || tokens.length < phrase.length) return false
  outer: for (let i = 0; i + phrase.length <= tokens.length; i += 1) {
    for (let k = 0; k < phrase.length; k += 1) {
      if (!wordsMatch(tokens[i + k], phrase[k])) continue outer
    }
    return true
  }
  return false
}

/**
 * The next few spoken phrases from word `i` on: three-word windows
 * starting at i, i+1 and i+2, so one odd spoken word ("1.1", a number
 * read out) can't stop the match.
 */
export function upcomingPhrases(spokenNorms, i, size = 3, tries = 3) {
  const out = []
  for (let s = Math.max(0, i); s < Math.max(0, i) + tries; s += 1) {
    const p = spokenNorms.slice(s, s + size).filter(Boolean)
    if (p.length === size) out.push(p)
  }
  return out
}
