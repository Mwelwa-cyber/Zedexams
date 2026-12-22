/**
 * Words as a teacher sees them, each part on its own colour: 's.[a].t' is three
 * parts with the a being taught. A vowel has a colour too, y included when it
 * comes later in the word, as in city.
 */
const VOWEL = /^[aeiou]/

export const partsOf = (word) => word.split('.').map((part, i) => {
  const taught = part.startsWith('[')
  const text = taught ? part.slice(1, -1) : part
  return { text, tint: taught ? 'taught' : VOWEL.test(text) || (text === 'y' && i > 0) ? 'vowel' : 'other' }
})

export const wordOf = (word) => partsOf(word).map((p) => p.text).join('')
