/**
 * Build the word: a word is said, and the child finds its first sound, its next
 * and its last, a box for each. Every word is one the child has read in a
 * lesson, so all of its letters are theirs. Three sounds a word for now.
 *
 * Letters with one sound are one tile: ck in back. Beside the letters of the
 * word lies one more, never one that could also be right by ear.
 */
import { learned } from './roundCore.js'
import { PICTURES, STAGES, lessonFor, wordParts, wordSlot } from './zedphonicsContent.js'

/** Letters not offered together: they say the same sound, or a young ear, or the device's voice, mixes them up. */
const CLOSE = ['c k', 'c ck', 'k ck', 'c g', 'k g', 'g ck', 't d', 'p b', 'f v', 'm n', 'n ng', 's z', 's ss', 'z zz', 'z ss', 's zz', 'f ff', 'l ll', 'v ff', 's sh', 's th', 'f th', 't th', 'd th', 'v th', 'z th', 'ff th', 'w wh', 'h wh', 't ch', 'j ch', 'j sh', 'ch sh', 'g j', 'b v', 'v w', 'i y', 'a u', 'a e', 'e i', 'a o', 'o u', 'g ng', 'r w', 'l r'].map((pair) => pair.split(' '))
const close = (a, b) => a === b || CLOSE.some((pair) => pair.includes(a) && pair.includes(b))

// Asked for by the owner, beside the words of the lesson.
const MORE = { ck: ['back'] }
// Two sounds in one letter, or a hard one to hear.
const LEAVE = /x|qu|^(off|if|this|that|them|then|which|whack)$/

const itemOf = (word, sound) => {
  const { text } = word
  const pic = word.pic && PICTURES[word.pic].file ? word.pic : ''
  return { id: text, text, sound, slot: wordSlot(text), parts: wordParts(word), pic }
}

/** The words of some lessons, one from each lesson in turn. */
function itemsOf(sounds) {
  const lists = sounds.map((sound) => [...(MORE[sound] || []).map((text) => ({ text, sound })), ...(lessonFor(sound).words || [])].filter((w) => !LEAVE.test(w.text)).map((w) => itemOf(w, sound)))
  const turns = Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, k) => lists.flatMap((l) => l[k] || []))
  const seen = new Set()
  return turns.flat().filter((w) => w.parts.length === 3 && !seen.has(w.text) && seen.add(w.text))
}

const soundsIn = (stage) => STAGES[stage - 1].groups.flatMap((g) => g.sounds)
/** A group's card wears a few of its sounds. */
const group = (n, name, stage, part, sounds, face = sounds) => ({ n, name, stage, part, sounds: face.slice(0, 3), items: itemsOf(sounds).map((w) => ({ ...w, id: `${n}:${w.text}` })) })
const LETTERS = soundsIn(1)

export const WORD_GAME = {
  id: 'words',
  name: 'Build the word',
  round: 4,
  done: (n) => `You built every word in group ${n}!`,
  groups: [
    group(1, STAGES[0].name, 1, 0, LETTERS),
    ...STAGES[1].groups.map((g, i) => group(i + 2, g.name, 2, i + 1, g.sounds)),
    group(STAGES[1].groups.length + 2, STAGES[2].name, 3, 0, soundsIn(3), ['sh', 'ch', 'ck']),
  ],
  /** The words the child can already read, each with its tiles. */
  known: ({ items, stage }, access) => {
    const letters = LETTERS.filter((s) => !['q', 'x'].includes(s) && learned(access, s, 1))
    const teams = ['sh', 'ch', 'th', 'ng', 'ck'].filter((s) => learned(access, s, 3))
    return items.filter((w) => learned(access, w.sound, stage)).map((w, i) => ({ ...w, tiles: tilesFor(w, i, stage === 3 && teams.length ? teams : letters) }))
  },
}

// How four tiles lie, never in the order of the word.
const LIE = [[2, 0, 3, 1], [1, 3, 2, 0], [3, 1, 0, 2], [2, 3, 1, 0]]
/** What a row of tiles must never spell by chance. */
export const RUDE = /cun|cum|fuc|fuk|fag|nig|tit|shi|dic|dik|coc|cok|pis|ass|ars|sex|slu|wog|poo|bum/

/** The letters of the word and one more, mixed. */
function tilesFor({ parts }, i, pool) {
  const extra = [...pool.slice(i * 3 % pool.length), ...pool].find((s) => !parts.some((p) => close(p.text, s)))
  const all = [...parts.map(({ text }) => ({ text })), ...(extra ? [{ text: extra }] : [])]
  const rows = LIE.map((_, k) => LIE[(i + k) % LIE.length].filter((n) => n < all.length).map((n) => all[n]))
  return rows.find((row) => !RUDE.test(row.map((t) => t.text).join(''))) || rows[0]
}

/** What the voice asks for the box at `at`. */
export const askSound = ({ text, parts }, at) => `What is the ${at === 0 ? 'first' : at === parts.length - 1 ? 'last' : 'next'} sound in ${text}?`

export const startBuild = (items) => ({ turns: items.map((item) => ({ item, again: false })), at: 0, filled: [], misses: 0, helped: false, stars: 0 })
export const built = ({ turns, at, filled }) => filled.length === turns[at].item.parts.length

/** Tile i goes into the next box. The same state back means nothing happened. */
export function placeTile(state, i) {
  const { turns, at, filled, misses, helped, stars } = state
  const { item, again } = turns[at]
  if (built(state) || filled.includes(i) || !item.tiles[i]) return state
  if (item.tiles[i].text === item.parts[filled.length].text) {
    const next = { ...state, filled: [...filled, i], misses: 0 }
    return { ...next, stars: stars + (built(next) && !helped ? 1 : 0) }
  }
  const missed = { ...state, misses: misses + 1 }
  if (missed.misses !== 2) return missed
  return { ...missed, helped: true, turns: again || helped ? turns : [...turns, { item, again: true }] }
}

/** After two misses the right tile glows: its place among the tiles, or -1. */
export const glowing = ({ turns, at, filled, misses }) => {
  const { tiles, parts } = turns[at].item
  return misses < 2 ? -1 : tiles.findIndex((t, i) => t.text === parts[filled.length]?.text && !filled.includes(i))
}

export const nextBuild = (state) => (state.at + 1 < state.turns.length ? { ...state, at: state.at + 1, filled: [], misses: 0, helped: false } : null)
