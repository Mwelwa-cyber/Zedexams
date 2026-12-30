/** How a spoken line finds its recording. Pure: test:guided-lessons. */

/** A line without its stops and quotes, so that it is found however it is written. */
export const keyOf = (words) => words.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** The sentences of a line. */
export const sentencesOf = (words) => {
  const plain = words.replace(/\*\*/g, '')
  return (plain.match(/[^.!?]+[.!?]*[”"]?\s*/g) ?? [plain]).map((s) => s.trim()).filter(Boolean)
}

/** The recordings that make up a line, longest first, or null when a part of it has none. */
export function recordingsOf(find, who, sentences) {
  const found = []
  for (let i = 0; i < sentences.length;) {
    let n = sentences.length - i
    let line = null
    while (n && !(line = find(who, keyOf(sentences.slice(i, i + n).join(' '))))) n -= 1
    if (!line) return null
    found.push({ line, words: sentences.slice(i, i + n).join(' ') })
    i += n
  }
  return found
}
