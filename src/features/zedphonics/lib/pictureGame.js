/**
 * The picture game: a word, three pictures, and the child taps the one that
 * matches. One group for each stage. Every word is one the child has read in a
 * lesson, and is asked only once that lesson is done or its stage was passed.
 *
 * A line is `word: two other pictures`, both one of our own (never a drawing).
 * They mostly share a letter with the word, so the first letter alone does not
 * give it away, and neither could also be called by the word: no hut beside
 * home, no mug beside cup, no foot beside feet. A word whose picture is hard to
 * name (turn, high, cure) is left out.
 */
import { learned } from './roundCore.js'
import { STAGES, lessonFor, wordSlot } from './zedphonicsContent.js'

const WORDS = {
  1: ['sit: mat map', 'mat: map pen', 'map: mat pot', 'pot: pen mop', 'pen: pot bed', 'bag: bed bus', 'bed: bag pen', 'cup: map bus', 'bus: bag cup', 'fan: fox pen', 'log: bag pot', 'jet: pen web', 'van: fan map', 'web: bed pen', 'six: fox sitting', 'fox: six box', 'zip: cup six'],
  2: ['mop: map pot', 'net: nut bed', 'bin: pen bag', 'leg: log bed', 'mug: map bag', 'nut: net hut', 'hut: nut hill', 'fan: van leg', 'map: mop mug', 'pot: hut mop', 'bed: web net', 'log: leg pot', 'bag: bin bed', 'pen: net bin', 'van: fan nut', 'zip: bin leg'],
  3: ['ship: shelf zip', 'ring: rain pen', 'bell: bed well', 'well: web bell', 'hill: bell bin'],
  4: ['glass: grass gate', 'plum: plus drop', 'plus: plum bus', 'sled: slide bed', 'cross: frog corn', 'drop: desk mop', 'frog: fox drop', 'grass: glass gate', 'truck: tent drop', 'tent: net vest', 'vest: tent web', 'desk: bed vest', 'lamp: log map', 'sink: six ring', 'belt: bell bed', 'shelf: ship shrub', 'spring: ring spoon', 'shrub: shelf cup'],
  5: ['gate: glass snake', 'bike: bee bone', 'five: fan bike', 'bone: boat cone', 'rope: rose ring', 'cone: bone corn', 'home: bone hill', 'snake: stone plane', 'plane: plate snake', 'slide: sled bike', 'stone: stove star', 'stove: stone vest', 'flute: fork plum'],
  6: ['bee: bed feet', 'feet: bee tent', 'sea: saw bee', 'rain: ring van', 'pie: pen tie', 'tie: pie tent', 'boat: book bone', 'moon: mop food', 'food: foot moon', 'book: foot boat', 'foot: food fork', 'toy: tie coin', 'oil: coin tie', 'coin: corn oil', 'saw: paw sea', 'paw: saw pie', 'head: bed thread', 'thread: head three'],
  7: ['jar: star jet', 'farm: fan fork', 'star: jar stove', 'corn: cone fork', 'fork: foot cone', 'bird: bed girl', 'girl: bird gate', 'river: ring spider'],
  8: ['chair: hut deer', 'hair: jar bear', 'bear: deer bed', 'deer: bear desk', 'light: night leg', 'night: net knot', 'badge: bag bridge', 'bridge: badge fridge', 'match: mat mop'],
  9: ['knot: net nut', 'lamb: lamp leg', 'ghost: gate glass', 'twelve: three six', 'phone: bone plane', 'fly: flute fan', 'sky: skirt snake', 'ice: pie slide', 'face: fan cage', 'gem: jam gate', 'page: cage paw', 'cage: page cone', 'bottle: boat book', 'puzzle: plum zip', 'camel: cage lamp', 'tunnel: tent tie', 'pencil: pie spring', 'wall: well web', 'swan: saw van', 'worm: world corn', 'world: worm well', 'treasure: tent truck'],
}

/** A few sounds of each group, for its card. */
const SOUNDS = ['s a t', 'an ig ot', 'sh ch ng', 'bl st nk', 'a_e i_e', 'ee oa oo', 'ar or er', 'igh air', 'kn ph le'].map((line) => line.split(' '))

function wordOf(line, stage) {
  const [text, others] = line.split(': ')
  for (const sound of STAGES[stage - 1].groups.flatMap((g) => g.sounds)) {
    const word = lessonFor(sound).words?.find((w) => w.text === text)
    if (word) return { id: `${stage}:${text}`, text, sound, ...(word.parts && { parts: word.parts }), slot: wordSlot(text), opts: [word.pic, ...others.split(' ').map((p) => (p === 'sea' ? 'ocean' : p))] }
  }
  throw new Error(`${text} is in no lesson of stage ${stage}`)
}

export const PICTURE_GAME = {
  id: 'pictures',
  name: 'Picture game',
  done: (n) => `You read every word in group ${n}!`,
  groups: STAGES.filter(({ n }) => WORDS[n]).map(({ n, name }, i) => ({ n, name, stage: n, sounds: SOUNDS[i], items: WORDS[n].map((line) => wordOf(line, n)) })),
  /** The words of a group the child can already read. */
  known: ({ items, stage }, access) => items.filter((w) => learned(access, w.sound, stage)),
}
