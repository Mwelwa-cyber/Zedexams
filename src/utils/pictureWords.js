/**
 * The words that travel with a printed picture: the Word file's picture
 * description, the preview's, and the box printed when a picture is missing.
 *
 * An AI paper keeps the artist's instructions as the picture's description, and
 * those say what each pointer is ("P = cell membrane; Q = nucleus"). That is
 * the answer to "Identify the parts labelled P and Q", so those sentences stay
 * in the studio, where a redraw needs them, and never go on the paper.
 */
const POINTER = '(?:[A-Z]|\\d{1,2})'
const NAMES_A_POINTER = new RegExp([
  `(?:^|[^\\w'-])${POINTER}\\s*(?:=|:|–|—)`,
  `(?:^|[^\\w'-])${POINTER}\\s+(?:is|are|points?|touch(?:es)?|shows?|marks?|labels?|names?)\\b`,
  `\\(\\s*${POINTER}\\s*\\)`,
  `\\b(?:label(?:l?ed)?|marked|lettered|numbered|letters?|numbers?|pointers?)\\s+${POINTER}\\b`,
].join('|'))

export function pictureWordsForPaper(alt) {
  return String(alt ?? '')
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !NAMES_A_POINTER.test(sentence))
    .join(' ')
    .trim()
}
