/**
 * Everything Zedphonics teaches, as data. The screens hold no letters, words or
 * pictures of their own: a new sound is a new entry here.
 *
 * Rules the content keeps (zedphonicsContent.test.js checks each one):
 *   • a lesson's words use only sounds taught up to and including that lesson;
 *   • no picture of a word is shown inside its own lesson until the child has
 *     read it, so it never appears on the hear or find step;
 *   • the letters come from the alphabet, where pictures show from the start.
 *
 * A sound's `slot` names the recording it plays (see recordings.js).
 */

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u'])

/** `kind` tells apart the sounds one letter can make; '' when it has only one. */
export const soundSlot = (letter, kind = '') =>
  `sound:${letter}${kind ? `:${kind.replace(/\s+/g, '-')}` : ''}`
export const wordSlot = (word) => `word:${word}`

/**
 * Pictures. `file` is under public/images/zedphonics; `drawing` is a small
 * outline in WordDrawing.jsx, used until there is a picture for the word.
 */
export const PICTURES = Object.freeze({
  ant: { file: 'ant', say: 'ant' },
  ape: { file: 'ape', say: 'ape' },
  apple: { file: 'apple', say: 'apple' },
  axe: { file: 'axe', say: 'axe' },
  bag: { drawing: 'bag', say: 'bag' },
  ball: { file: 'ball', say: 'ball' },
  bed: { drawing: 'bed', say: 'bed' },
  bell: { file: 'bell', say: 'bell' },
  bin: { drawing: 'bin', say: 'bin' },
  box: { file: 'box', say: 'box' },
  bus: { drawing: 'bus', say: 'bus' },
  cake: { file: 'cake', say: 'cake' },
  cap: { file: 'cap', say: 'cap' },
  car: { file: 'car', say: 'car' },
  cat: { file: 'cat', say: 'cat' },
  chair: { drawing: 'chair', say: 'chair' },
  cheese: { drawing: 'cheese', say: 'cheese' },
  city: { drawing: 'city', say: 'city' },
  clock: { drawing: 'clock', say: 'clock' },
  coffee: { drawing: 'coffee', say: 'coffee' },
  cow: { file: 'cow', say: 'cow' },
  cross: { drawing: 'cross', say: 'cross' },
  cup: { drawing: 'cup', say: 'cup' },
  dog: { file: 'dog', say: 'dog' },
  dress: { drawing: 'dress', say: 'dress' },
  drum: { file: 'drum', say: 'drum' },
  duck: { drawing: 'duck', say: 'duck' },
  eagle: { file: 'eagle', say: 'eagle' },
  egg: { drawing: 'egg', say: 'egg' },
  elephant: { file: 'elephant', say: 'elephant' },
  fan: { file: 'fan', say: 'fan' },
  fish: { file: 'fish', say: 'fish' },
  fly: { file: 'fly', say: 'fly' },
  fox: { drawing: 'fox', say: 'fox' },
  gate: { drawing: 'gate', say: 'gate' },
  giraffe: { file: 'giraffe', say: 'giraffe' },
  goat: { file: 'goat', say: 'goat' },
  hat: { file: 'hat', say: 'hat' },
  heart: { drawing: 'heart', say: 'heart' },
  hen: { file: 'hen', say: 'hen' },
  hill: { drawing: 'hill', say: 'hill' },
  house: { drawing: 'house', say: 'house' },
  hut: { drawing: 'hut', say: 'hut' },
  icecream: { file: 'icecream', say: 'ice cream' },
  igloo: { file: 'igloo', say: 'igloo' },
  insect: { file: 'insect', say: 'insect' },
  jam: { file: 'jam', say: 'jam' },
  jet: { drawing: 'jet', say: 'jet' },
  jug: { drawing: 'jug', say: 'jug' },
  juice: { file: 'juice', say: 'juice' },
  key: { file: 'key', say: 'key' },
  king: { drawing: 'king', say: 'king' },
  kite: { file: 'kite', say: 'kite' },
  leaf: { file: 'leaf', say: 'leaf' },
  leg: { drawing: 'leg', say: 'leg' },
  lion: { file: 'lion', say: 'lion' },
  log: { drawing: 'log', say: 'log' },
  mango: { file: 'mango', say: 'mango' },
  map: { drawing: 'map', say: 'map' },
  mat: { drawing: 'mat', say: 'mat' },
  monkey: { file: 'monkey', say: 'monkey' },
  moon: { file: 'moon', say: 'moon' },
  mop: { drawing: 'mop', say: 'mop' },
  mug: { drawing: 'mug', say: 'mug' },
  nest: { file: 'nest', say: 'nest' },
  net: { file: 'net', say: 'net' },
  nut: { drawing: 'nut', say: 'nut' },
  ocean: { file: 'wave', say: 'ocean' },
  octopus: { drawing: 'octopus', say: 'octopus' },
  orange: { file: 'orange', say: 'orange' },
  pan: { drawing: 'pan', say: 'pan' },
  pen: { file: 'pen', say: 'pen' },
  pig: { drawing: 'pig', say: 'pig' },
  pin: { drawing: 'pin', say: 'pin' },
  pot: { file: 'pot', say: 'pot' },
  puzzle: { drawing: 'puzzle', say: 'puzzle' },
  quail: { file: 'quail', say: 'quail' },
  queen: { file: 'queen', say: 'queen' },
  rabbit: { file: 'rabbit', say: 'rabbit' },
  rainbow: { file: 'rainbow', say: 'rainbow' },
  ring: { drawing: 'ring', say: 'ring' },
  rod: { drawing: 'rod', say: 'rod' },
  sheep: { drawing: 'sheep', say: 'sheep' },
  shell: { drawing: 'shell', say: 'shell' },
  ship: { drawing: 'ship', say: 'ship' },
  shoe: { drawing: 'shoe', say: 'shoe' },
  sitting: { drawing: 'sitting', say: 'someone sitting on a stool' },
  six: { drawing: 'six', say: 'six' },
  snake: { file: 'snake', say: 'snake' },
  sock: { drawing: 'sock', say: 'sock' },
  sun: { file: 'sun', say: 'sun' },
  swing: { drawing: 'swing', say: 'swing' },
  tap: { file: 'tap', say: 'tap' },
  three: { drawing: 'three', say: 'three' },
  thumb: { drawing: 'thumb', say: 'thumb' },
  tin: { file: 'tin', say: 'tin' },
  tomato: { file: 'tomato', say: 'tomato' },
  tree: { file: 'tree', say: 'tree' },
  truck: { drawing: 'truck', say: 'truck' },
  tub: { drawing: 'tub', say: 'tub' },
  umbrella: { file: 'umbrella', say: 'umbrella' },
  uniform: { file: 'uniform', say: 'uniform' },
  up: { drawing: 'up', say: 'up' },
  van: { file: 'van', say: 'van' },
  vest: { drawing: 'vest', say: 'vest' },
  volcano: { file: 'volcano', say: 'volcano' },
  watch: { file: 'watch', say: 'watch' },
  web: { drawing: 'web', say: 'web' },
  well: { file: 'well', say: 'well' },
  whale: { drawing: 'whale', say: 'whale' },
  wheel: { drawing: 'wheel', say: 'wheel' },
  yarn: { file: 'yarn', say: 'yarn' },
  yoghurt: { file: 'yoghurt', say: 'yoghurt' },
  zebra: { file: 'zebra', say: 'zebra' },
  zigzag: { drawing: 'zigzag', say: 'zigzag' },
  zip: { file: 'zip', say: 'zip' },
})

export const pictureUrl = (file) => `/images/zedphonics/${file}.webp`

/**
 * A to Z. Short before long, hard before soft; one sound on the screen at a
 * time. It teaches each letter's SOUND: letter names are never said or shown.
 */
export const ALPHABET = Object.freeze([
  { letter: 'a', sounds: [{ kind: 'short', pics: ['apple'] }, { kind: 'long', pics: ['ape'] }] },
  { letter: 'b', sounds: [{ kind: '', pics: ['ball', 'bell'] }] },
  { letter: 'c', sounds: [{ kind: 'hard', pics: ['cat', 'car'] }, { kind: 'soft', pics: ['city'] }] },
  { letter: 'd', sounds: [{ kind: '', pics: ['dog', 'drum'] }] },
  { letter: 'e', sounds: [{ kind: 'short', pics: ['elephant'] }, { kind: 'long', pics: ['eagle'] }] },
  { letter: 'f', sounds: [{ kind: '', pics: ['fish', 'fan'] }] },
  { letter: 'g', sounds: [{ kind: 'hard', pics: ['goat'] }, { kind: 'soft', pics: ['giraffe'] }] },
  { letter: 'h', sounds: [{ kind: '', pics: ['hat', 'hen'] }] },
  { letter: 'i', sounds: [{ kind: 'short', pics: ['igloo'] }, { kind: 'long', pics: ['icecream'] }] },
  { letter: 'j', sounds: [{ kind: '', pics: ['juice', 'jam'] }] },
  { letter: 'k', sounds: [{ kind: '', pics: ['key', 'kite'] }] },
  { letter: 'l', sounds: [{ kind: '', pics: ['lion', 'leaf'] }] },
  { letter: 'm', sounds: [{ kind: '', pics: ['mango', 'moon'] }] },
  { letter: 'n', sounds: [{ kind: '', pics: ['nest', 'net'] }] },
  { letter: 'o', sounds: [{ kind: 'short', pics: ['orange'] }, { kind: 'long', pics: ['ocean'] }, { kind: 'unusual', pics: ['monkey'] }] },
  { letter: 'p', sounds: [{ kind: '', pics: ['pen', 'pot'] }] },
  { letter: 'q', sounds: [{ kind: '', pics: ['queen', 'quail'] }] },
  { letter: 'r', sounds: [{ kind: '', pics: ['rabbit', 'rainbow'] }] },
  { letter: 's', sounds: [{ kind: '', pics: ['sun', 'snake'] }] },
  { letter: 't', sounds: [{ kind: '', pics: ['tomato', 'tree'] }] },
  { letter: 'u', sounds: [{ kind: 'short', pics: ['umbrella'] }, { kind: 'long', pics: ['uniform'] }] },
  { letter: 'v', sounds: [{ kind: '', pics: ['volcano', 'van'] }] },
  { letter: 'w', sounds: [{ kind: '', pics: ['watch', 'well'] }] },
  { letter: 'x', sounds: [{ kind: '', pics: ['box'] }] },
  { letter: 'y', sounds: [{ kind: 'at the start', pics: ['yoghurt', 'yarn'] }, { kind: 'at the end', pics: ['fly'] }] },
  { letter: 'z', sounds: [{ kind: '', pics: ['zebra', 'zip'] }] },
])

/** How a letter's sound is named to a grown-up: "the short sound of a". */
export function soundLabel(letter, kind) {
  if (!kind) return `the sound of ${letter}`
  if (kind.startsWith('at ')) return `the sound of ${letter} ${kind}`
  return `the ${kind} sound of ${letter}`
}

/**
 * The nine stages, in teaching order. Only a stage with `groups` can be opened;
 * the others are named so the child sees the road ahead. A group's `sounds` are
 * its lessons: letters in stage 1, word endings in stage 2, two letters with
 * one sound in stage 3.
 */
export const STAGES = Object.freeze([
  {
    n: 1,
    name: 'Letter sounds',
    icon: 's',
    tint: 'blue',
    about: 'The 26 letters, in 4 groups',
    groups: [
      { name: 'Group 1', sounds: ['s', 'a', 't', 'p', 'i', 'n', 'c', 'm'] },
      { name: 'Group 2', sounds: ['o', 'd', 'g', 'k', 'e', 'r'] },
      { name: 'Group 3', sounds: ['h', 'b', 'u', 'f', 'l', 'j'] },
      { name: 'Group 4', sounds: ['v', 'w', 'x', 'y', 'z', 'q'] },
    ],
  },
  {
    n: 2,
    name: 'CVC words',
    icon: '',
    tint: 'yellow',
    about: 'Three sounds, one after the other',
    groups: [
      { name: 'Words with a', sounds: ['at', 'an', 'ap', 'ag'] },
      { name: 'Words with i', sounds: ['in', 'ig', 'it', 'ip'] },
      { name: 'Words with o', sounds: ['ot', 'og', 'op', 'od'] },
      { name: 'Words with e', sounds: ['en', 'et', 'ed', 'eg'] },
      { name: 'Words with u', sounds: ['un', 'ug', 'ut', 'ub'] },
    ],
  },
  {
    n: 3,
    name: 'Digraphs',
    icon: 'sh',
    tint: 'peach',
    about: 'Two letters, one sound',
    groups: [
      { name: 'Group 1', sounds: ['sh', 'ch', 'ck', 'ng'] },
      { name: 'Group 2', sounds: ['th', 'th-voice', 'wh'] },
      { name: 'Group 3', sounds: ['ss', 'ff', 'll', 'zz'] },
    ],
  },
  { n: 4, name: 'Blends', icon: 'st', tint: 'blue', opens: 'Opens after digraphs' },
  { n: 5, name: 'Magic e', icon: 'a_e', tint: 'yellow', opens: 'Opens after blends' },
  { n: 6, name: 'Vowel teams', icon: 'ai', tint: 'green', opens: 'Opens after magic e' },
  { n: 7, name: 'R sounds', icon: 'ar', tint: 'peach', opens: 'Opens after vowel teams' },
  { n: 8, name: 'Trigraphs', icon: 'igh', tint: 'blue', opens: 'Opens after R sounds' },
  { n: 9, name: 'Other spellings', icon: 'kn', tint: 'green', opens: 'Opens after trigraphs' },
])

/**
 * One lesson per sound, in teaching order.
 *   tile   the picture beside the sound on the front page
 *   hear   pictures whose names carry the sound
 *   find   four pictures; `yes` ones start with the sound
 *   ends   the sound comes at the end of its words, so `yes` ones end with it
 *   shown  what the child sees and says when it is more than the letter: qu
 *   listen the word sounded out for the child
 *   words  read by the child, one at a time, easiest first: slowly, then fast.
 *          `pic` opens only after the fast slide; a word with none gets a tick
 *   make   the word built from its letters
 * s and a have no word steps: no word can be read with those two sounds alone.
 */
export const LESSONS = Object.freeze([
  {
    sound: 's', tile: 'sun', hear: ['sun', 'snake'],
    find: { yes: ['sun', 'snake'], no: ['tomato', 'ant'] },
  },
  {
    sound: 'a', kind: 'short', tile: 'ant', hear: ['ant', 'apple', 'axe'],
    find: { yes: ['apple', 'ant'], no: ['sun', 'mango'] },
  },
  {
    sound: 't', tile: 'tomato', hear: ['tomato', 'tap', 'tin'],
    find: { yes: ['tomato', 'tap'], no: ['sun', 'orange'] },
    listen: 'sat', words: [{ text: 'sat', pic: 'sitting' }], make: 'sat',
  },
  {
    sound: 'p', tile: 'pot', hear: ['pot', 'pen'],
    find: { yes: ['pen', 'pot'], no: ['sun', 'ant'] },
    listen: 'pat', words: [{ text: 'pat' }, { text: 'tap', pic: 'tap' }], make: 'tap',
  },
  {
    sound: 'i', kind: 'short', tile: 'insect', hear: ['insect', 'igloo'],
    find: { yes: ['igloo', 'insect'], no: ['tomato', 'pen'] },
    listen: 'sit', words: [{ text: 'it' }, { text: 'sit', pic: 'sitting' }], make: 'sit',
  },
  {
    sound: 'n', tile: 'nest', hear: ['nest', 'net'],
    find: { yes: ['nest', 'net'], no: ['apple', 'pot'] },
    listen: 'pin', words: [{ text: 'in' }, { text: 'tin', pic: 'tin' }, { text: 'pin', pic: 'pin' }], make: 'pin',
  },
  {
    sound: 'c', kind: 'hard', tile: 'cat', hear: ['car', 'cow', 'cake'],
    find: { yes: ['car', 'cow'], no: ['sun', 'net'] },
    listen: 'cat', words: [{ text: 'cat', pic: 'cat' }, { text: 'cap', pic: 'cap' }], make: 'cat',
  },
  {
    sound: 'm', tile: 'mango', hear: ['mango', 'moon', 'monkey'],
    find: { yes: ['monkey', 'mango'], no: ['car', 'pen'] },
    listen: 'mat', words: [{ text: 'am' }, { text: 'mat', pic: 'mat' }, { text: 'map', pic: 'map' }], make: 'map',
  },
  // Letter group 2.
  {
    sound: 'o', kind: 'short', tile: 'orange', hear: ['orange', 'octopus'],
    find: { yes: ['octopus', 'orange'], no: ['sun', 'tap'] },
    listen: 'top', words: [{ text: 'on' }, { text: 'pot', pic: 'pot' }], make: 'pot',
  },
  {
    sound: 'd', tile: 'dog', hear: ['dog', 'drum'],
    find: { yes: ['drum', 'dog'], no: ['mango', 'net'] },
    listen: 'sad', words: [{ text: 'dad' }, { text: 'sad' }], make: 'sad',
  },
  {
    sound: 'g', kind: 'hard', tile: 'goat', hear: ['goat', 'gate'],
    find: { yes: ['gate', 'goat'], no: ['sun', 'pen'] },
    listen: 'got', words: [{ text: 'got' }, { text: 'dog', pic: 'dog' }, { text: 'pig' }], make: 'dog',
  },
  {
    // The same sound as c, so nothing that starts with c may be a wrong answer.
    sound: 'k', tile: 'key', hear: ['key', 'kite'],
    find: { yes: ['kite', 'key'], no: ['moon', 'orange'] },
    listen: 'kit', words: [{ text: 'kit' }, { text: 'kid' }], make: 'kid',
  },
  {
    sound: 'e', kind: 'short', tile: 'egg', hear: ['egg', 'elephant'],
    find: { yes: ['elephant', 'egg'], no: ['tomato', 'dog'] },
    listen: 'ten', words: [{ text: 'ten' }, { text: 'pen', pic: 'pen' }], make: 'pen',
  },
  {
    sound: 'r', tile: 'rabbit', hear: ['rabbit', 'rainbow'],
    find: { yes: ['rainbow', 'rabbit'], no: ['goat', 'sun'] },
    listen: 'red', words: [{ text: 'red' }, { text: 'rat' }, { text: 'rag' }], make: 'red',
  },
  // Letter group 3.
  {
    sound: 'h', tile: 'hat', hear: ['house', 'heart'],
    find: { yes: ['house', 'heart'], no: ['tap', 'orange'] },
    listen: 'hot', words: [{ text: 'hot' }, { text: 'hat', pic: 'hat' }, { text: 'hen', pic: 'hen' }], make: 'hat',
  },
  {
    // b and d look alike, so no picture that starts with d is a wrong answer.
    sound: 'b', tile: 'ball', hear: ['ball', 'bell', 'box'],
    find: { yes: ['box', 'ball'], no: ['sun', 'key'] },
    listen: 'big', words: [{ text: 'big' }, { text: 'bag', pic: 'bag' }, { text: 'bed', pic: 'bed' }], make: 'bed',
  },
  {
    sound: 'u', kind: 'short', tile: 'umbrella', hear: ['umbrella', 'up'],
    find: { yes: ['up', 'umbrella'], no: ['goat', 'net'] },
    listen: 'mud', words: [{ text: 'sun', pic: 'sun' }, { text: 'cup', pic: 'cup' }, { text: 'bus', pic: 'bus' }], make: 'sun',
  },
  {
    sound: 'f', tile: 'fish', hear: ['fish', 'fly'],
    find: { yes: ['fish', 'fly'], no: ['mango', 'tomato'] },
    listen: 'fun', words: [{ text: 'if' }, { text: 'fun' }, { text: 'fan', pic: 'fan' }], make: 'fan',
  },
  {
    // l and r are easily mixed up, so no picture that starts with r is a wrong answer.
    sound: 'l', tile: 'lion', hear: ['lion', 'leaf'],
    find: { yes: ['leaf', 'lion'], no: ['cat', 'moon'] },
    listen: 'lip', words: [{ text: 'lip' }, { text: 'leg' }, { text: 'log', pic: 'log' }], make: 'log',
  },
  {
    // Soft g makes this sound too, so no picture that starts with g is a wrong answer.
    sound: 'j', tile: 'juice', hear: ['juice', 'jam'],
    find: { yes: ['jam', 'juice'], no: ['hen', 'pot'] },
    listen: 'job', words: [{ text: 'job' }, { text: 'jug', pic: 'jug' }, { text: 'jet', pic: 'jet' }], make: 'jug',
  },
  // Letter group 4.
  {
    sound: 'v', tile: 'volcano', hear: ['volcano', 'vest'],
    find: { yes: ['vest', 'volcano'], no: ['goat', 'moon'] },
    listen: 'vet', words: [{ text: 'vet' }, { text: 'van', pic: 'van' }], make: 'van',
  },
  {
    sound: 'w', tile: 'watch', hear: ['watch', 'well'],
    find: { yes: ['well', 'watch'], no: ['tap', 'lion'] },
    listen: 'win', words: [{ text: 'wet' }, { text: 'win' }, { text: 'web', pic: 'web' }], make: 'web',
  },
  {
    // No word a child reads here starts with x: it is heard at the end.
    sound: 'x', ends: true, tile: 'box', hear: ['box', 'axe'],
    find: { yes: ['axe', 'box'], no: ['hen', 'cup'] },
    listen: 'mix', words: [{ text: 'mix' }, { text: 'six', pic: 'six' }, { text: 'fox', pic: 'fox' }], make: 'fox',
  },
  {
    // "Uniform" starts with this sound too, so it may not be a wrong answer.
    sound: 'y', kind: 'at the start', tile: 'yoghurt', hear: ['yoghurt', 'yarn'],
    find: { yes: ['yarn', 'yoghurt'], no: ['pot', 'bed'] },
    listen: 'yes', words: [{ text: 'yes' }, { text: 'yet' }, { text: 'yam' }], make: 'yes',
  },
  {
    sound: 'z', tile: 'zebra', hear: ['zebra', 'zigzag'],
    find: { yes: ['zigzag', 'zebra'], no: ['fish', 'nest'] },
    listen: 'zap', words: [{ text: 'zap' }, { text: 'zip', pic: 'zip' }], make: 'zip',
  },
  {
    // q never comes without u, and the two make one sound: shown, slid and built as one.
    sound: 'q', shown: 'qu', tile: 'queen', hear: ['queen', 'quail'],
    find: { yes: ['quail', 'queen'], no: ['mango', 'jug'] },
    listen: 'quit', words: [{ text: 'quit' }, { text: 'quiz' }], make: 'quiz',
  },
])

/**
 * Stage 2: three-sound words, a few with the same ending in each lesson, so
 * only the first sound is new. The letters are known by now, so a lesson goes
 * straight to the words, and shows them together once each has been read.
 */
const FAMILIES = {
  at: 'cat hat mat rat',
  an: 'van fan pan man',
  ap: 'cap tap map nap',
  ag: 'bag rag tag wag',
  in: 'pin tin bin win',
  ig: 'pig big dig wig',
  it: 'sit hit bit kit',
  ip: 'zip lip tip dip',
  ot: 'pot hot dot got',
  og: 'dog log fog jog',
  op: 'mop top hop pop',
  od: 'rod nod pod',
  en: 'pen hen ten men',
  et: 'net jet wet vet',
  ed: 'bed red fed led',
  eg: 'leg peg beg',
  un: 'sun run bun fun',
  ug: 'jug mug bug hug',
  ut: 'nut hut cut but',
  ub: 'tub rub cub',
}
const WORD_PICTURES = { sit: 'sitting' }

/** "cat hat" as words, each with its picture if there is one. */
const wordsFrom = (list, sound) => list.split(' ').map((text) => {
  const pic = WORD_PICTURES[text] || (PICTURES[text] ? text : '')
  return pic ? { text, sound, pic } : { text, sound }
})

export const WORD_LESSONS = Object.freeze(Object.entries(FAMILIES).map(([sound, list]) => {
  const words = wordsFrom(list, sound)
  return { sound, family: true, tile: words[0].pic, words, listen: words[0].text, make: words[1].text }
}))

/**
 * Stage 3: two letters, one sound. The child hears the sound, says it five
 * times, then reads words with it. `hear` is empty where no picture has the
 * sound in its name. th makes two sounds, so it has two lessons: the quiet one
 * in thin and the one with the voice in this. ph waits for a later stage: its
 * words are all long.
 */
const TEAMS = [
  { sound: 'sh', hear: ['shell', 'sheep', 'shoe'], list: 'ship shop fish dish' },
  { sound: 'ch', hear: ['chair', 'cheese'], list: 'chin chop rich much' },
  { sound: 'ck', hear: ['clock', 'truck'], list: 'duck sock kick neck' },
  { sound: 'ng', hear: ['king', 'swing'], list: 'ring song long wing' },
  { sound: 'th', like: 'thin', hear: ['thumb', 'three'], list: 'thin thick thing moth' },
  { sound: 'th-voice', shown: 'th', like: 'this', hear: [], list: 'this that them then' },
  { sound: 'wh', hear: ['wheel', 'whale'], list: 'when which whip whack' },
  { sound: 'ss', hear: ['dress', 'cross'], list: 'kiss mess miss boss' },
  { sound: 'ff', hear: ['giraffe', 'coffee'], list: 'off puff cuff huff' },
  { sound: 'll', hear: ['ball', 'shell'], list: 'bell well hill doll' },
  { sound: 'zz', hear: ['puzzle'], list: 'buzz fizz jazz fuzz' },
]

export const TEAM_LESSONS = Object.freeze(TEAMS.map(({ list, ...lesson }) => {
  const words = wordsFrom(list, lesson.sound)
  return { ...lesson, team: true, tile: lesson.hear[0], words, listen: words[0].text, make: words[1].text }
}))

const EVERY_LESSON = [...LESSONS, ...WORD_LESSONS, ...TEAM_LESSONS]

export const lessonFor = (sound) => EVERY_LESSON.find((l) => l.sound === sound) || null

/** What a lesson is called: "The sound s", "Words with at", "The sound th, as in this". */
export const lessonName = ({ sound, shown = sound, family, like }) =>
  (family ? `Words with ${sound}` : `The sound ${shown}${like ? `, as in ${like}` : ''}`)

/** The lesson after this one in its stage, or null when it is the stage's last. */
export function soundAfter(sound) {
  const all = stageOf(sound)?.groups.flatMap((g) => g.sounds) || []
  return all[all.indexOf(sound) + 1] || null
}

// Letters that make one sound together, so one part of a word.
const PARTS = /qu|sh|ch|ck|ng|th|wh|ss|ff|ll|zz|./g

// th has two sounds, so a word's own lesson says which: thin or this.
const partSlot = (part, lesson) => {
  const sound = lesson?.shown === part ? lesson.sound : part === 'qu' ? 'q' : part
  return soundSlot(sound, lessonFor(sound)?.kind || '')
}

/**
 * A word as the sounds a finger slides under, one line each. A later stage can
 * pass `parts` ("spl", "a", "sh"); a plain word is its letters, with sh, qu and
 * their like as one.
 * The colour says where the sound sits: before the vowel, the vowel, after it.
 */
export function wordParts(word) {
  const parts = Array.isArray(word?.parts) ? word.parts : String(word?.text ?? word ?? '').match(PARTS) || []
  const vowelAt = parts.findIndex((p) => p !== 'qu' && [...p].some((c) => VOWELS.has(c)))
  return parts.map((text, i) => ({
    text,
    tint: i === vowelAt ? 'yellow' : i < vowelAt ? 'blue' : 'peach',
    slot: partSlot(text, lessonFor(word?.sound)),
  }))
}

/** The letters of a word out of order, never in the order that spells it. */
export function mixedTiles(parts) {
  const n = parts.length
  return parts.map((_, i) => ({ ...parts[(i + n - 1) % n], home: (i + n - 1) % n }))
}

/** The four cards of the find step, right answers never side by side in a row. */
export function findCards({ yes, no }) {
  return [
    { pic: yes[0], right: true },
    { pic: no[0], right: false },
    { pic: no[1], right: false },
    { pic: yes[1], right: true },
  ]
}

/**
 * A lesson as its steps. `bar` is the mark the step fills in the progress bar:
 * the slow and the fast slide of one word share a mark.
 */
export function lessonSteps(lesson) {
  const sound = lesson.team ? lesson.sound : undefined
  const steps = lesson.family ? [] : [{ kind: 'hear' }]
  if (lesson.team) steps.push({ kind: 'say' })
  else if (!lesson.family) steps.push({ kind: 'trace' }, { kind: 'find' })
  if (lesson.listen) steps.push({ kind: 'listen', word: { text: lesson.listen, sound } })
  for (const [i, word] of (lesson.words || []).entries()) {
    const which = { word, nth: i + 1, of: lesson.words.length }
    steps.push({ kind: 'slow', ...which }, { kind: 'fast', ...which })
  }
  if (lesson.make) steps.push({ kind: 'make', word: { text: lesson.make, sound } })
  if (lesson.family || lesson.team) steps.push({ kind: 'all' })
  steps.push({ kind: 'done' })
  let bar = -1
  return steps.map((s) => {
    if (s.kind !== 'fast') bar += 1
    return { ...s, bar }
  })
}

/** The next lesson to do: the first one not finished, or the first of all. */
export function nextSound(done) {
  const left = EVERY_LESSON.find((l) => !done.includes(l.sound))
  return (left || EVERY_LESSON[0]).sound
}

/** The stage a lesson belongs to. */
export const stageOf = (sound) => STAGES.find((s) => s.groups?.some((g) => g.sounds.includes(sound)))
