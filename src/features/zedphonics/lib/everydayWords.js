/**
 * The everyday words: the few that fill most sentences, five to practise each
 * day. The first group is the owner's; the rest go from easy to harder.
 */
import { wordSlot } from './zedphonicsContent.js'

export const EVERYDAY_GROUPS = Object.freeze([
  ['is', 'they', 'and', 'she', 'on'],
  ['the', 'he', 'we', 'for', 'to'],
  ['you', 'his', 'are', 'was', 'your'],
  ['like', 'play', 'put', 'were', 'use'],
  ['after', 'every', 'before', 'down', 'took'],
])
export const EVERYDAY_WORDS = Object.freeze(EVERYDAY_GROUPS.flat())

/** The ones a child can sound out early. The others are learnt by sight at first. */
export const EARLY_WORDS = Object.freeze(['is', 'and', 'on', 'his'])

// How each word breaks into sounds. A space parts the sounds, i-k-e is one
// sound written round another letter (i and e), and (e) is silent.
const SOUNDS = {
  is: 'i s', they: 'th ey', and: 'a n d', she: 'sh e', on: 'o n',
  the: 'th e', he: 'h e', we: 'w e', for: 'f or', to: 't o',
  you: 'y ou', his: 'h i s', are: 'are', was: 'w a s', your: 'y our',
  like: 'l i-k-e', play: 'p l ay', put: 'p u t', were: 'w ere', use: 'u-s-e',
  after: 'a f t er', every: 'e v (e) r y', before: 'b e f ore', down: 'd ow n', took: 't oo k',
}

/**
 * The marks under a word, one for each sound: [{ split, bits: [{ t, mark }] }].
 * A dot is one letter, a dash is letters that share a sound, and the two dashes
 * of a split sound are joined by a line. A silent letter has none.
 */
export const marksOf = (word) => SOUNDS[word].split(' ').map((sound) => {
  if (sound[0] === '(') return { split: false, bits: [{ t: sound.slice(1, -1), mark: '' }] }
  const bits = sound.split('-')
  if (bits.length === 1) return { split: false, bits: [{ t: sound, mark: sound.length > 1 ? 'dash' : 'dot' }] }
  return { split: true, bits: bits.map((t, i) => ({ t, mark: i === 1 ? 'dot' : 'dash' })) }
})

/** The day's words as one part of the birds game: each is asked for while the others fly past. */
export const everydayBirds = (words) => words.map((t, i) => ({
  t, slot: wordSlot(t), word: true, o: [...words.slice(i + 1), ...words.slice(0, i)],
}))
