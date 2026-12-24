// src/features/notes/lib/searchSuggest.js
//
// "Did you mean fractions?" for the Notes search box, when nothing matched.
//
// Only the words of the note titles and topics are offered, never words from
// inside a note, and only when they really find something: a suggestion that
// leads to another empty page is worse than none.

const wordsOf = (text) => String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []

/**
 * Letters to change, add, remove or swap with the next one, to turn `a` into
 * `b`. Stops counting once it is more than `most`.
 */
export function letterSlips(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let before = []
  let last = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1]
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1)
      }
    }
    before = last
    last = row
  }
  return Math.min(last[b.length], most + 1)
}

/** How many slips still read as the same word. Short words allow one. */
const slipsAllowed = (word) => (word.length <= 3 ? 0 : word.length <= 6 ? 1 : 2)

function closest(word, titleWords) {
  const most = slipsAllowed(word)
  let best = null
  for (const [w, count] of titleWords) {
    const slips = letterSlips(word, w, most)
    if (slips > most) continue
    const rank = [slips, w[0] === word[0] ? 0 : 1, -count]
    const wins = !best || rank.some((v, i) => v < best.rank[i] && rank.slice(0, i).every((x, k) => x === best.rank[k]))
    if (wins) best = { word: w, rank }
  }
  return best?.word ?? null
}

/**
 * @param {Array<{title?: string, topic?: string, searchText?: string}>} rows every note in the list
 * @param {string} query what the learner typed, which matched nothing
 * @param {(searchText: string, query: string) => boolean} matches the search's own rule
 * @returns {string|null} words to search for instead
 */
export function suggestSearch(rows, query, matches) {
  const texts = (rows || []).map((r) => r.searchText || String(r.title || '').toLowerCase())
  const titleWords = new Map()
  for (const r of rows || []) {
    for (const w of new Set(wordsOf(`${r.title || ''} ${r.topic || ''}`))) {
      if (w.length >= 4) titleWords.set(w, (titleWords.get(w) || 0) + 1)
    }
  }
  const typed = wordsOf(query)
  const better = typed.map((w) => (texts.some((t) => t.includes(w)) ? w : closest(w, titleWords)))
  if (better.length === 0 || better.includes(null)) return null
  const said = better.join(' ')
  if (said === typed.join(' ')) return null
  return texts.some((t) => matches(t, said)) ? said : null
}
