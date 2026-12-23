/**
 * The everyday words: the few that fill most sentences, five to practise each
 * day. The first group is the owner's; the rest go from easy to harder in our
 * own order. Ninety-six are from Dolch's list of the words children's books use
 * most; day, time, took and people are ours. "a" is left out: a phone's voice says
 * its name, and we never teach a letter's name.
 */
import { wordSlot } from './zedphonicsContent.js'

export const EVERYDAY_GROUPS = Object.freeze([
  ['is', 'they', 'and', 'she', 'on'],
  ['it', 'in', 'the', 'to', 'he'],
  ['at', 'can', 'not', 'we', 'me'],
  ['up', 'get', 'but', 'I', 'go'],
  ['am', 'had', 'did', 'no', 'so'],
  ['his', 'has', 'as', 'you', 'for'],
  ['him', 'if', 'my', 'are', 'do'],
  ['run', 'yes', 'of', 'was', 'be'],
  ['this', 'that', 'with', 'said', 'your'],
  ['then', 'them', 'will', 'have', 'by'],
  ['see', 'like', 'play', 'look', 'good'],
  ['went', 'help', 'big', 'come', 'some'],
  ['make', 'came', 'down', 'now', 'were'],
  ['when', 'what', 'who', 'want', 'one'],
  ['her', 'or', 'day', 'use', 'put'],
  ['here', 'there', 'where', 'all', 'two'],
  ['after', 'just', 'out', 'from', 'new'],
  ['took', 'time', 'made', 'their', 'many'],
  ['under', 'over', 'every', 'before', 'first'],
  ['could', 'would', 'people', 'because', 'little'],
])
export const EVERYDAY_WORDS = Object.freeze(EVERYDAY_GROUPS.flat())

/**
 * The words that can be sounded out: every part makes a sound our lessons teach
 * for it. A space parts the sounds, and i-k-e is one sound written round another
 * letter (i and e). A word that is not here (they, she, said) is learnt by
 * sight, and shows no marks: the owner's rule.
 */
const SOUNDS = {
  is: 'i s', and: 'a n d', on: 'o n', it: 'i t', in: 'i n', at: 'a t', can: 'c a n', not: 'n o t',
  up: 'u p', get: 'g e t', but: 'b u t', am: 'a m', had: 'h a d', did: 'd i d', his: 'h i s', has: 'h a s', as: 'a s', for: 'f or',
  him: 'h i m', if: 'i f', run: 'r u n', yes: 'y e s', this: 'th i s', that: 'th a t', with: 'w i th', then: 'th e n', them: 'th e m', will: 'w i ll',
  see: 's ee', like: 'l i-k-e', play: 'p l ay', look: 'l oo k', good: 'g oo d', went: 'w e n t', help: 'h e l p', big: 'b i g',
  make: 'm a-k-e', came: 'c a-m-e', down: 'd ow n', now: 'n ow', when: 'wh e n', her: 'h er', or: 'or', day: 'd ay', use: 'u-s-e',
  after: 'a f t er', just: 'j u s t', out: 'ou t', from: 'f r o m', new: 'n ew', took: 't oo k', time: 't i-m-e', made: 'm a-d-e',
  under: 'u n d er', first: 'f ir s t', little: 'l i tt le',
}
export const hasMarks = (word) => word in SOUNDS

/**
 * The marks under a word, one for each sound: [{ split, bits: [{ t, mark }] }].
 * A dot is one letter, a dash is letters that share a sound, and the two dashes
 * of a split sound are joined by a line. A word learnt by sight has none.
 */
export const marksOf = (word) => (SOUNDS[word] || `(${word})`).split(' ').map((sound) => {
  if (sound[0] === '(') return { split: false, bits: [{ t: word, mark: '' }] }
  const bits = sound.split('-')
  if (bits.length === 1) return { split: false, bits: [{ t: sound, mark: sound.length > 1 ? 'dash' : 'dot' }] }
  return { split: true, bits: bits.map((t, i) => ({ t, mark: i === 1 ? 'dot' : 'dash' })) }
})

/** The ones a child can sound out early: a letter for each sound. */
export const EARLY_WORDS = Object.freeze(EVERYDAY_WORDS.filter((w) => hasMarks(w) && marksOf(w).every((m) => m.bits.length === 1 && m.bits[0].mark === 'dot')))

/** The day's words as one part of the birds game: each is asked for while the others fly past. */
export const everydayBirds = (words) => words.map((t, i) => ({
  t, slot: wordSlot(t), word: true, o: [...words.slice(i + 1), ...words.slice(0, i)],
}))
