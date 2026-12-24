/**
 * Search over the saved documents: every word typed must be somewhere in the
 * document's title, type, class, subject, term, topic or folder, in any order.
 * Documents whose TITLE has the words come first, then the newest.
 */

const wordsOf = (text) => String(text || '').toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter(Boolean)

// Short forms teachers type, and the word a document uses.
const SAME_AS = { maths: 'math', math: 'math', eng: 'english', sci: 'science', sow: 'scheme' }
const SMALL_WORDS = new Set(['of', 'and', 'the', 'for', 'a', 'in', 'on'])

function hasWord(word, words) {
  // "5" finds "5" and "5A", never "50" or "2025".
  if (/^\d+$/.test(word)) return words.some((w) => w === word || (w.startsWith(word) && /^[a-z]+$/.test(w.slice(word.length))))
  // "g5" and "5a" are whole codes.
  if (/\d/.test(word) || word.length < 3) return words.some((w) => w.startsWith(word))
  return words.some((w) => w.includes(word))
}

/** The words a search asks for ("Schemes of Work" → schemes, work). */
export function searchWords(query) {
  const all = wordsOf(query).map((w) => SAME_AS[w] || w)
  const useful = all.filter((w) => !SMALL_WORDS.has(w))
  return useful.length ? useful : all
}

/**
 * @param {object[]} rows
 * @param {string} query
 * @param {{ title: (row) => string, about: (row) => string[], time: (row) => number }} read
 * @returns {object[]} the matching rows, best first
 */
export function searchLibrary(rows, query, { title, about, time }) {
  const wanted = searchWords(query)
  if (!wanted.length) return []
  return rows
    .map((row) => {
      const inTitle = wordsOf(title(row))
      const everywhere = [...inTitle, ...wordsOf(about(row).filter(Boolean).join(' '))]
      if (!wanted.every((w) => hasWord(w, everywhere))) return null
      return { row, titleHits: wanted.filter((w) => hasWord(w, inTitle)).length, at: time(row) }
    })
    .filter(Boolean)
    .sort((a, b) => b.titleHits - a.titleHits || b.at - a.at)
    .map((hit) => hit.row)
}
