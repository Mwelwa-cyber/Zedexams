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
import { SENTENCES, plainWord } from './sentences.js'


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
  badge: { file: 'badge', say: 'badge' },
  bag: { file: 'bag', say: 'bag' },
  ball: { file: 'ball', say: 'ball' },
  bear: { file: 'bear', say: 'bear' },
  bed: { file: 'bed', say: 'bed' },
  bee: { file: 'bee', say: 'bee' },
  bell: { file: 'bell', say: 'bell' },
  belt: { file: 'belt', say: 'belt' },
  bike: { file: 'bike', say: 'bike' },
  bin: { file: 'bin', say: 'bin' },
  bird: { file: 'bird', say: 'bird' },
  blanket: { drawing: 'blanket', say: 'blanket' },
  block: { drawing: 'block', say: 'block' },
  boat: { file: 'boat', say: 'boat' },
  bone: { file: 'bone', say: 'bone' },
  book: { file: 'book', say: 'book' },
  bottle: { file: 'bottle', say: 'bottle' },
  box: { file: 'box', say: 'box' },
  boy: { drawing: 'boy', say: 'boy' },
  bread: { drawing: 'bread', say: 'bread' },
  brick: { drawing: 'brick', say: 'brick' },
  bridge: { file: 'bridge', say: 'bridge' },
  brush: { drawing: 'brush', say: 'brush' },
  bus: { file: 'bus', say: 'bus' },
  cage: { file: 'cage', say: 'cage' },
  cake: { file: 'cake', say: 'cake' },
  camel: { file: 'camel', say: 'camel' },
  cap: { file: 'cap', say: 'cap' },
  car: { file: 'car', say: 'car' },
  cat: { file: 'cat', say: 'cat' },
  chair: { file: 'chair', say: 'chair' },
  cheese: { drawing: 'cheese', say: 'cheese' },
  city: { file: 'city', say: 'city' },
  clock: { file: 'clock', say: 'clock' },
  cloud: { drawing: 'cloud', say: 'cloud' },
  coffee: { file: 'coffee', say: 'coffee' },
  coin: { file: 'coin', say: 'coin' },
  cone: { file: 'cone', say: 'cone' },
  corn: { file: 'corn', say: 'corn' },
  cow: { file: 'cow', say: 'cow' },
  crab: { drawing: 'crab', say: 'crab' },
  cross: { file: 'cross', say: 'cross' },
  crown: { drawing: 'crown', say: 'crown' },
  cube: { drawing: 'block', say: 'cube' },
  cup: { file: 'cup', say: 'cup' },
  cure: { file: 'cure', say: 'cure' },
  deer: { file: 'deer', say: 'deer' },
  desk: { file: 'desk', say: 'desk' },
  dog: { file: 'dog', say: 'dog' },
  dolphin: { drawing: 'dolphin', say: 'dolphin' },
  doughnut: { drawing: 'doughnut', say: 'doughnut' },
  down: { file: 'down', say: 'down' },
  draw: { file: 'draw', say: 'draw' },
  dress: { file: 'dress', say: 'dress' },
  drop: { file: 'drop', say: 'drop' },
  drum: { file: 'drum', say: 'drum' },
  duck: { drawing: 'duck', say: 'duck' },
  eagle: { file: 'eagle', say: 'eagle' },
  egg: { drawing: 'egg', say: 'egg' },
  elephant: { file: 'elephant', say: 'elephant' },
  face: { file: 'face', say: 'face' },
  fan: { file: 'fan', say: 'fan' },
  farm: { file: 'farm', say: 'farm' },
  feet: { file: 'feet', say: 'feet' },
  fish: { file: 'fish', say: 'fish' },
  five: { file: 'five', say: 'five' },
  flag: { drawing: 'flag', say: 'flag' },
  flute: { file: 'flute', say: 'flute' },
  fly: { file: 'fly', say: 'fly' },
  food: { file: 'food', say: 'food' },
  foot: { file: 'foot', say: 'foot' },
  fork: { file: 'fork', say: 'fork' },
  fox: { file: 'fox', say: 'fox' },
  fridge: { file: 'fridge', say: 'fridge' },
  frog: { file: 'frog', say: 'frog' },
  gate: { file: 'gate', say: 'gate' },
  gem: { file: 'gem', say: 'gem' },
  ghost: { file: 'ghost', say: 'ghost' },
  gift: { drawing: 'present', say: 'gift' },
  giraffe: { file: 'giraffe', say: 'giraffe' },
  girl: { file: 'girl', say: 'girl' },
  glass: { file: 'glass', say: 'glass' },
  globe: { file: 'globe', say: 'globe' },
  goat: { file: 'goat', say: 'goat' },
  grapes: { file: 'grapes', say: 'grapes' },
  grass: { file: 'grass', say: 'grass' },
  hair: { file: 'hair', say: 'hair' },
  hat: { file: 'hat', say: 'hat' },
  head: { file: 'head', say: 'head' },
  hear: { file: 'hear', say: 'hear' },
  heart: { file: 'heart', say: 'heart' },
  hen: { file: 'hen', say: 'hen' },
  high: { file: 'high', say: 'high' },
  hill: { file: 'hill', say: 'hill' },
  house: { file: 'house', say: 'house' },
  hut: { file: 'hut', say: 'hut' },
  ice: { file: 'ice', say: 'ice' },
  icecream: { file: 'icecream', say: 'ice cream' },
  igloo: { file: 'igloo', say: 'igloo' },
  insect: { file: 'insect', say: 'insect' },
  jam: { file: 'jam', say: 'jam' },
  jar: { file: 'jar', say: 'jar' },
  jet: { file: 'jet', say: 'jet' },
  jug: { drawing: 'jug', say: 'jug' },
  juice: { file: 'juice', say: 'juice' },
  key: { file: 'key', say: 'key' },
  king: { drawing: 'king', say: 'king' },
  kite: { file: 'kite', say: 'kite' },
  knot: { file: 'knot', say: 'knot' },
  lamb: { file: 'lamb', say: 'lamb' },
  lamp: { file: 'lamp', say: 'lamp' },
  launch: { file: 'launch', say: 'launch' },
  leaf: { file: 'leaf', say: 'leaf' },
  leg: { file: 'leg', say: 'leg' },
  light: { file: 'light', say: 'light' },
  lion: { file: 'lion', say: 'lion' },
  log: { file: 'log', say: 'log' },
  mango: { file: 'mango', say: 'mango' },
  map: { file: 'map', say: 'map' },
  mat: { file: 'mat', say: 'mat' },
  match: { file: 'match', say: 'match' },
  monkey: { file: 'monkey', say: 'monkey' },
  moon: { file: 'moon', say: 'moon' },
  mop: { file: 'mop', say: 'mop' },
  mug: { file: 'mug', say: 'mug' },
  nest: { file: 'nest', say: 'nest' },
  net: { file: 'net', say: 'net' },
  night: { file: 'night', say: 'night' },
  nut: { file: 'nut', say: 'nut' },
  ocean: { file: 'wave', say: 'ocean' },
  octopus: { file: 'octopus', say: 'octopus' },
  oil: { file: 'oil', say: 'oil' },
  orange: { file: 'orange', say: 'orange' },
  page: { file: 'page', say: 'page' },
  pan: { drawing: 'pan', say: 'pan' },
  paw: { file: 'paw', say: 'paw' },
  pen: { file: 'pen', say: 'pen' },
  pencil: { file: 'pencil', say: 'pencil' },
  phone: { file: 'phone', say: 'phone' },
  pie: { file: 'pie', say: 'pie' },
  pig: { drawing: 'pig', say: 'pig' },
  pin: { drawing: 'pin', say: 'pin' },
  pitch: { file: 'pitch', say: 'pitch' },
  plane: { file: 'plane', say: 'plane' },
  plate: { file: 'plate', say: 'plate' },
  plum: { file: 'plum', say: 'plum' },
  plus: { file: 'plus', say: 'plus' },
  pot: { file: 'pot', say: 'pot' },
  present: { file: 'present', say: 'present' },
  puzzle: { file: 'puzzle', say: 'puzzle' },
  quail: { file: 'quail', say: 'quail' },
  queen: { file: 'queen', say: 'queen' },
  rabbit: { file: 'rabbit', say: 'rabbit' },
  rain: { file: 'rain', say: 'rain' },
  rainbow: { file: 'rainbow', say: 'rainbow' },
  right: { file: 'right', say: 'right' },
  ring: { file: 'ring', say: 'ring' },
  river: { file: 'river', say: 'river' },
  rod: { drawing: 'rod', say: 'rod' },
  rope: { file: 'rope', say: 'rope' },
  rose: { file: 'rose', say: 'rose' },
  saw: { file: 'saw', say: 'saw' },
  scarf: { file: 'scarf', say: 'scarf' },
  score: { file: 'score', say: 'score' },
  screen: { file: 'screen', say: 'screen' },
  sheep: { drawing: 'sheep', say: 'sheep' },
  shelf: { file: 'shelf', say: 'shelf' },
  shell: { drawing: 'shell', say: 'shell' },
  ship: { file: 'ship', say: 'ship' },
  shoe: { file: 'shoe', say: 'shoe' },
  shrub: { file: 'shrub', say: 'shrub' },
  sink: { file: 'sink', say: 'sink' },
  sister: { drawing: 'sister', say: 'sister' },
  sitting: { file: 'sitting', say: 'someone sitting on a stool' },
  six: { file: 'six', say: 'six' },
  skirt: { file: 'skirt', say: 'skirt' },
  sky: { file: 'sky', say: 'sky' },
  sled: { file: 'sled', say: 'sled' },
  slide: { file: 'slide', say: 'slide' },
  smile: { file: 'smile', say: 'smile' },
  snake: { file: 'snake', say: 'snake' },
  snow: { drawing: 'snow', say: 'snow' },
  sock: { drawing: 'sock', say: 'sock' },
  spider: { file: 'spider', say: 'spider' },
  spoon: { file: 'spoon', say: 'spoon' },
  sport: { drawing: 'sport', say: 'sport' },
  spring: { file: 'spring', say: 'spring' },
  square: { file: 'square', say: 'square' },
  star: { file: 'star', say: 'star' },
  stone: { file: 'stone', say: 'stone' },
  store: { file: 'store', say: 'store' },
  stove: { file: 'stove', say: 'stove' },
  straw: { file: 'straw', say: 'straw' },
  sun: { file: 'sun', say: 'sun' },
  swan: { file: 'swan', say: 'swan' },
  sweets: { file: 'sweets', say: 'sweets' },
  swing: { drawing: 'swing', say: 'swing' },
  tap: { file: 'tap', say: 'tap' },
  tent: { file: 'tent', say: 'tent' },
  thread: { file: 'thread', say: 'thread' },
  three: { file: 'three', say: 'three' },
  thumb: { drawing: 'thumb', say: 'thumb' },
  tie: { file: 'tie', say: 'tie' },
  tin: { file: 'tin', say: 'tin' },
  toast: { file: 'toast', say: 'toast' },
  tomato: { file: 'tomato', say: 'tomato' },
  toy: { file: 'toy', say: 'toy' },
  treasure: { file: 'treasure', say: 'treasure' },
  tree: { file: 'tree', say: 'tree' },
  truck: { file: 'truck', say: 'truck' },
  tub: { drawing: 'tub', say: 'tub' },
  tube: { drawing: 'tube', say: 'tube' },
  tunnel: { file: 'tunnel', say: 'tunnel' },
  turn: { file: 'turn', say: 'turn' },
  twelve: { file: 'twelve', say: 'twelve' },
  umbrella: { file: 'umbrella', say: 'umbrella' },
  under: { drawing: 'under', say: 'under' },
  uniform: { file: 'uniform', say: 'uniform' },
  up: { file: 'up', say: 'up' },
  van: { file: 'van', say: 'van' },
  vest: { file: 'vest', say: 'vest' },
  volcano: { file: 'volcano', say: 'volcano' },
  wall: { file: 'wall', say: 'wall' },
  watch: { file: 'watch', say: 'watch' },
  web: { file: 'web', say: 'web' },
  well: { file: 'well', say: 'well' },
  whale: { file: 'whale', say: 'whale' },
  wheel: { file: 'wheel', say: 'wheel' },
  world: { file: 'world', say: 'world' },
  worm: { file: 'worm', say: 'worm' },
  yarn: { file: 'yarn', say: 'yarn' },
  yoghurt: { file: 'yoghurt', say: 'yoghurt' },
  zebra: { file: 'zebra', say: 'zebra' },
  zigzag: { file: 'zigzag', say: 'zigzag' },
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
 * The ten stages, in teaching order. Only a stage with `groups` can be opened;
 * the others are named so the child sees the road ahead. A group's `sounds` are
 * its lessons: letters in stage 1, word endings in stage 2, two letters with
 * one sound in stage 3, blends in stage 4, a vowel and its magic e in stage 5,
 * one sound with all its spellings from stage 6 on, and in stage 10 a part put on a word.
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
      { name: 'Twin letters', sounds: ['bb', 'dd', 'gg', 'mm'] },
      { name: 'More twin letters', sounds: ['nn', 'pp', 'rr', 'tt'] },
    ],
  },
  {
    n: 4,
    name: 'Blends',
    icon: 'st',
    tint: 'blue',
    about: 'Sounds said close together',
    groups: [
      { name: 'With l', sounds: ['bl', 'cl', 'fl', 'gl', 'pl', 'sl'] },
      { name: 'With r', sounds: ['br', 'cr', 'dr', 'fr', 'gr', 'pr', 'tr'] },
      { name: 'With s, and tw', sounds: ['sc', 'sk', 'sm', 'sn', 'sp', 'st', 'sw', 'tw'] },
      { name: 'At the end', sounds: ['nd', 'nt', 'st-end', 'sk-end', 'sp-end', 'ft', 'mp', 'nk'] },
      { name: 'More at the end', sounds: ['lt', 'lp', 'lf', 'lk', 'ld', 'ct', 'pt', 'xt', 'nch'] },
      { name: 'Three letters', sounds: ['str', 'spl', 'spr', 'scr', 'squ', 'shr', 'thr'] },
    ],
  },
  {
    n: 5,
    name: 'Magic e',
    icon: 'a_e',
    tint: 'yellow',
    about: 'The e at the end is quiet',
    groups: [
      { name: 'Magic e', sounds: ['a_e', 'i_e', 'o_e', 'u_e', 'e_e'] },
      { name: 'More magic e', sounds: ['a_e-more', 'i_e-more', 'o_e-more', 'u_e-oo'] },
    ],
  },
  {
    n: 6,
    name: 'Vowel teams',
    icon: 'ai',
    tint: 'green',
    about: 'Two letters, one vowel sound',
    groups: [
      { name: 'A vowel by itself', sounds: ['e-he', 'o-go', 'i-find'] },
      { name: 'Long sounds', sounds: ['ee', 'ay', 'ie', 'oa', 'oo'] },
      { name: 'More vowel teams', sounds: ['oo-short', 'ow', 'oi', 'aw', 'ea-short'] },
      { name: 'Other spellings', sounds: ['u-put', 'ew-new', 'ui-fruit', 'ey-they'] },
    ],
  },
  {
    n: 7,
    name: 'R sounds',
    icon: 'ar',
    tint: 'peach',
    about: 'A vowel and r work together',
    groups: [{ name: 'R sounds', sounds: ['ar', 'or', 'oor', 'er', 'er-end', 'ear-learn', 'or-doctor'] }],
  },
  {
    n: 8,
    name: 'Trigraphs',
    icon: 'igh',
    tint: 'blue',
    about: 'Three letters, one sound',
    groups: [{ name: 'Three letters', sounds: ['air', 'ear', 'igh', 'ore', 'ure', 'dge', 'tch', 'ere-there'] }],
  },
  {
    n: 9,
    name: 'Other spellings',
    icon: 'kn',
    tint: 'green',
    about: 'New ways to write a sound',
    groups: [
      { name: 'Quiet letters', sounds: ['kn', 'wr', 'mb', 'gh', 've', 'ph'] },
      { name: 'y, and soft c and g', sounds: ['y-end', 'y-fly', 'c-soft', 'g-soft'] },
      { name: 'Ends of words', sounds: ['tion', 'le', 'le-more'] },
      { name: 'Vowels that change', sounds: ['ough', 'a-ball', 'a-want', 'o-mother', 'or-worm', 's-treasure'] },
      { name: 'More long vowels', sounds: ['a-baby', 'u-music'] },
      { name: 'More ways to write a sound', sounds: ['s-nose', 'se-horse', 'ch-school', 'ch-chef', 'gu-penguin'] },
      { name: 'More vowels', sounds: ['al-walk', 'ou-young', 'y-gym'] },
      { name: 'More surprises', sounds: ['gh-laugh', 'wh-who', 'st-listen'] },
      { name: 'More ends of words', sounds: ['ture', 'ti-ci', 'sion', 'ssion'] },
    ],
  },
  {
    n: 10,
    name: 'Word parts',
    icon: 'ing',
    tint: 'yellow',
    about: 'Beginnings and endings that change a word',
    groups: [
      { name: 'Endings', sounds: ['s-cats', 's-dogs', 'es', 'ing', 'ed-t', 'ed-d', 'ed-id'] },
      { name: 'More, and the most', sounds: ['er-quick', 'est'] },
      { name: 'At the front', sounds: ['un-happy', 'two-words'] },
      { name: 'When the word changes', sounds: ['double', 'drop-e', 'y-to-i'] },
      { name: 'Endings with a meaning', sounds: ['ly', 'ful', 'less', 'ness', 'ment', 'y-rainy'] },
      { name: 'More beginnings', sounds: ['re', 'dis', 'mis'] },
      { name: 'Words made short', sounds: ['short-is', 'short-not'] },
    ],
  },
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
const WORD_PICTURES = { sit: 'sitting', home: 'house', sea: 'ocean' }

/** "cat hat" as words, each with its picture if there is one. "kn-o-t" also says its parts. */
const wordsFrom = (list, sound) => list.split(' ').map((spelt) => {
  const text = spelt.replaceAll('-', '')
  const pic = WORD_PICTURES[text] || (PICTURES[text] ? text : '')
  return { text, sound, ...(pic && { pic }), ...(spelt !== text && { parts: spelt.split('-') }) }
})

export const WORD_LESSONS = Object.freeze(Object.entries(FAMILIES).map(([sound, list]) => {
  const words = wordsFrom(list, sound)
  return { sound, family: true, tile: words[0].pic, words, listen: words[0].text, make: words[1].text }
}))

/**
 * Stage 3: two letters, one sound. The child hears the sound, says it five
 * times, then reads words with it. `hear` is empty where no picture has the
 * sound in its name. th makes two sounds, so it has two lessons: the quiet one
 * in thin and the one with the voice in this. ph waits for stage 9: its words
 * are all long.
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

/**
 * Twin letters, in the middle of a word or at its end: they say the one sound of
 * their letter, so they share its recording. The first words with two beats, so
 * each word says its own parts.
 */
const TWINS = [
  { sound: 'bb', like: 'rabbit', list: 'r-a-bb-i-t r-i-bb-o-n r-u-bb-i-sh' },
  { sound: 'dd', like: 'add', list: 'a-dd o-dd h-i-dd-e-n s-u-dd-e-n' },
  { sound: 'gg', like: 'egg', list: 'e-gg n-u-gg-e-t' },
  { sound: 'mm', like: 'summit', list: 's-u-mm-i-t c-o-mm-o-n h-a-mm-o-ck' },
  { sound: 'nn', like: 'tennis', list: 't-e-nn-i-s c-a-nn-o-t b-o-nn-e-t' },
  { sound: 'pp', like: 'puppet', list: 'p-u-pp-e-t h-a-pp-e-n' },
  { sound: 'rr', like: 'carrot', list: 'c-a-rr-o-t p-a-rr-o-t' },
  { sound: 'tt', like: 'kitten', list: 'k-i-tt-e-n c-o-tt-o-n b-u-tt-o-n' },
]
const letterSlot = (letter) => { const { sound, kind } = LESSONS.find((l) => l.sound === letter); return soundSlot(sound, kind) }

export const TEAM_LESSONS = Object.freeze([
  ...TEAMS, ...TWINS.map((twin) => ({ ...twin, hear: [], twin: true, slot: letterSlot(twin.sound[0]) })),
].map(({ list, ...lesson }) => {
  const words = wordsFrom(list, lesson.sound)
  return { ...lesson, team: true, tile: lesson.hear[0], words, listen: words[0].text, make: words[1].text }
}))

/**
 * Stage 4: blends, two or three sounds said close together. A blend is one part
 * of its word, with one line under it, so splash is spl, a, sh. The steps are
 * those of stage 3. A blend at the end of its words names one of them (`like`),
 * and st, sk and sp come at both ends, so each has two lessons. dw is left out:
 * a child meets it in no short word but dwell.
 */
const BLENDS = [
  // With l.
  { sound: 'bl', hear: ['blanket'], list: 'black block bled blob' },
  { sound: 'cl', hear: ['clock', 'cloud'], list: 'clap clip club class' },
  { sound: 'fl', hear: ['fly'], list: 'flag flat flip flock' },
  { sound: 'gl', hear: ['globe'], list: 'glad glass glum gloss' },
  { sound: 'pl', hear: ['plate'], list: 'plum plus plan plug' },
  { sound: 'sl', hear: ['slide'], list: 'slip sled slug slam' },
  // With r.
  { sound: 'br', hear: ['bread'], list: 'brick brush brag bring' },
  { sound: 'cr', hear: ['crown'], list: 'crab cross crop crack' },
  { sound: 'dr', hear: ['dress'], list: 'drop drum drip drag' },
  { sound: 'fr', hear: ['fridge'], list: 'frog fresh frill frock' },
  { sound: 'gr', hear: ['grapes'], list: 'grin grass grab grub' },
  { sound: 'pr', hear: ['present'], list: 'press pram prod prop' },
  { sound: 'tr', hear: ['tree'], list: 'trip truck trap trim' },
  // With s, and tw.
  { sound: 'sc', hear: ['scarf'], list: 'scan scab scam scuff' },
  { sound: 'sk', hear: ['skirt'], list: 'skip skin skid skill' },
  { sound: 'sm', hear: ['smile'], list: 'smell smash smog smug' },
  { sound: 'sn', hear: ['snake'], list: 'snap snack snug sniff' },
  { sound: 'sp', hear: ['spoon', 'spider'], list: 'spin spot spell spill' },
  { sound: 'st', hear: ['star'], list: 'stop step stick stem' },
  { sound: 'sw', hear: ['sweets'], list: 'swim swing swell swish' },
  { sound: 'tw', hear: ['twelve'], list: 'twin twig twist' },
  // At the end.
  { sound: 'nd', like: 'hand', hear: [], list: 'hand sand pond bend' },
  { sound: 'nt', like: 'tent', hear: ['elephant'], list: 'tent ant mint hunt' },
  { sound: 'st-end', shown: 'st', like: 'nest', hear: ['toast'], list: 'nest vest fist dust' },
  { sound: 'sk-end', shown: 'sk', like: 'desk', hear: [], list: 'desk mask risk dusk' },
  { sound: 'sp-end', shown: 'sp', like: 'gasp', hear: [], list: 'gasp crisp wisp' },
  { sound: 'ft', like: 'gift', hear: [], list: 'gift left soft raft' },
  { sound: 'mp', like: 'lamp', hear: [], list: 'lamp jump camp bump' },
  { sound: 'nk', like: 'sink', hear: [], list: 'sink pink bank think' },
  // More at the end.
  { sound: 'lt', like: 'belt', hear: [], list: 'belt melt felt tilt' },
  { sound: 'lp', like: 'help', hear: [], list: 'help gulp yelp scalp' },
  { sound: 'lf', like: 'shelf', hear: [], list: 'shelf self elf golf' },
  { sound: 'lk', like: 'milk', hear: [], list: 'milk silk sulk' },
  { sound: 'ld', like: 'held', hear: [], list: 'held weld' },
  { sound: 'ct', like: 'fact', hear: ['insect'], list: 'fact act duct pact' },
  { sound: 'pt', like: 'kept', hear: [], list: 'kept wept slept crept' },
  { sound: 'xt', like: 'next', hear: [], list: 'next text' },
  { sound: 'nch', like: 'lunch', hear: [], list: 'lunch bench bunch branch' },
  // Three letters.
  { sound: 'str', hear: ['straw'], list: 'strong string strap stress' },
  { sound: 'spl', like: 'splash', hear: [], list: 'splash split splat splint' },
  { sound: 'spr', like: 'spring', hear: [], list: 'spring sprig sprint sprung' },
  { sound: 'scr', hear: ['screen'], list: 'scrub scrap scruff script' },
  { sound: 'squ', hear: ['square'], list: 'squid squish squint' },
  { sound: 'shr', like: 'shrub', hear: [], list: 'shrub shrug shred shrink' },
  { sound: 'thr', hear: ['three'], list: 'thrush thrill throb thrust' },
]

export const BLEND_LESSONS = Object.freeze(BLENDS.map(({ list, ...lesson }) => {
  const words = wordsFrom(list, lesson.sound)
  return { ...lesson, blend: true, tile: lesson.hear[0], words, listen: words[0].text, make: words[1].text }
}))

/**
 * Stage 5: magic e. The e at the end is quiet and tells the vowel to say its
 * long sound. `rule` is the pair of words the first page shows, cap and cape;
 * then the steps are those of stage 3. The second group reads the same vowels
 * with sh and blends, and u_e as in rule, which has no such pair of its own.
 * No word here has a soft c or g, or an e that changes nothing (have, come).
 */
const MAGIC = [
  { sound: 'a_e', like: 'cake', rule: 'cap cape', hear: ['ape', 'plate'], list: 'cake gate name tape' },
  { sound: 'i_e', like: 'bike', rule: 'kit kite', hear: ['smile'], list: 'bike kite five time' },
  { sound: 'o_e', like: 'bone', rule: 'hop hope', hear: ['rose', 'globe'], list: 'bone rope cone home' },
  { sound: 'u_e', like: 'cube', rule: 'cub cube', hear: [], list: 'cube tube cute mute' },
  { sound: 'e_e', like: 'these', rule: 'them theme', hear: [], list: 'these theme eve' },
  { sound: 'a_e-more', like: 'snake', rule: 'plan plane', hear: ['whale'], list: 'snake plane skate shape' },
  { sound: 'i_e-more', like: 'slide', rule: 'slid slide', hear: ['five'], list: 'slide prize shine drive' },
  { sound: 'o_e-more', like: 'stone', rule: 'slop slope', hear: ['bone'], list: 'stone stove smoke broke' },
  { sound: 'u_e-oo', like: 'rule', slot: soundSlot('oo'), hear: [], list: 'rule rude flute prune' },
]

export const MAGIC_LESSONS = Object.freeze(MAGIC.map(({ list, rule, ...lesson }) => {
  const { sound } = lesson
  const vowel = sound[0]
  const words = wordsFrom(list, sound)
  const [before, after] = rule?.split(' ') || []
  return {
    slot: soundSlot(vowel, 'long'), ...lesson, magic: true, vowel, shown: `${vowel}_e`, rule: rule && { before, after },
    tile: lesson.hear[0], words, listen: words[0].text, make: words[1].text,
  }
}))

/**
 * Stage 6: vowel teams. From here a lesson is one SOUND with every spelling that
 * makes it: ee in tree, ea in sea and ie in chief. The first page shows each
 * spelling with a word (`spellings`), and the words then come one at a time,
 * easiest first, whatever their spelling. The same letters can make another
 * sound in another lesson (ow in cow and in snow), so a team plays the
 * recording of the lesson it is read in. The long and short vowels here are the
 * alphabet's own sounds, so they share its recordings. The first three lessons
 * are a vowel by itself saying its long sound: he, go, find. `make` is a word of three
 * parts where the sound has one that is easy.
 */
const VOWEL_TEAMS = [
  { sound: 'e-he', slot: soundSlot('e', 'long'), spellings: 'e:he', list: 'he me we she', make: 'she' },
  { sound: 'o-go', slot: soundSlot('o', 'long'), spellings: 'o:go', list: 'go no so old cold', make: 'cold' },
  { sound: 'i-find', slot: soundSlot('i', 'long'), spellings: 'i:find', list: 'hi find kind child', make: 'kind' },
  { sound: 'ee', slot: soundSlot('e', 'long'), spellings: 'ee:tree ea:sea ie:chief', list: 'see bee tree feet sea chief', make: 'feet' },
  { sound: 'ay', slot: soundSlot('a', 'long'), spellings: 'ay:day ai:rain', list: 'day say play rain tail', make: 'rain' },
  { sound: 'ie', slot: soundSlot('i', 'long'), spellings: 'ie:pie', list: 'pie tie lie', make: 'tie' },
  { sound: 'oa', slot: soundSlot('o', 'long'), spellings: 'oa:boat ow:snow oe:toe', list: 'boat goat toe snow grow', make: 'goat' },
  { sound: 'oo', slot: soundSlot('oo'), spellings: 'oo:moon ue:blue ew:flew', list: 'zoo moon food blue flew', make: 'moon' },
  { sound: 'oo-short', slot: soundSlot('oo', 'short'), spellings: 'oo:book', list: 'book look foot good', make: 'look' },
  { sound: 'ow', spellings: 'ow:cow ou:cloud', list: 'cow now down out cloud', make: 'down' },
  { sound: 'oi', spellings: 'oi:coin oy:boy', list: 'boy toy joy oil coin', make: 'coin' },
  { sound: 'aw', spellings: 'aw:saw au:launch', list: 'saw paw jaw draw launch', make: 'paw' },
  { sound: 'ea-short', slot: soundSlot('e', 'short'), spellings: 'ea:bread', list: 'head bread thread', make: 'bread' },
  { sound: 'u-put', slot: soundSlot('oo', 'short'), spellings: 'u:put', list: 'put pull push full', make: 'push' },
  { sound: 'ew-new', slot: soundSlot('u', 'long'), spellings: 'ew:new', list: 'new few stew', make: 'few' },
  { sound: 'ui-fruit', slot: soundSlot('oo'), spellings: 'ui:fruit ou:soup', list: 'suit soup fruit group', make: 'soup' },
  { sound: 'ey-they', slot: soundSlot('a', 'long'), spellings: 'ey:they ea:great eigh:eight', list: 'they grey great break eight weight', make: 'great' },
]

/**
 * Stage 7: a vowel and r make one sound together, taught the same way. er at the
 * end of a word is weaker than in her, so it has a lesson of its own, and its
 * words are the first with two beats.
 */
const R_SOUNDS = [
  { sound: 'ar', spellings: 'ar:car', list: 'car jar farm star', make: 'farm' },
  { sound: 'or', spellings: 'or:fork', list: 'for corn fork sport', make: 'corn' },
  { sound: 'oor', slot: soundSlot('or'), spellings: 'oor:door our:four oar:board', list: 'door floor four pour board', make: 'floor' },
  { sound: 'er', spellings: 'er:her ur:turn ir:bird', list: 'her turn bird girl', make: 'bird' },
  { sound: 'er-end', spellings: 'er:sister', list: 'under river never sister', make: 'river' },
  { sound: 'ear-learn', slot: soundSlot('er'), spellings: 'ear:learn', list: 'learn earth heard', make: 'heard' },
  { sound: 'or-doctor', slot: soundSlot('er-end'), spellings: 'or:doctor ar:dollar', list: 'actor doctor tractor dollar', make: 'doctor' },
]

/**
 * Stage 8: three letters, one sound, taught the same way. ear is one sound in
 * hear and another in bear. igh, ore, dge and tch are new spellings of sounds
 * the child knows (long i, or, j and ch), so they share their recordings. ure
 * has only two short words.
 */
const TRIGRAPHS = [
  { sound: 'air', spellings: 'air:chair are:share ear:bear', list: 'hair chair share bear', make: 'bear' },
  { sound: 'ear', spellings: 'ear:hear eer:deer', list: 'hear near deer', make: 'deer' },
  { sound: 'igh', slot: soundSlot('i', 'long'), spellings: 'igh:light', list: 'high night light right', make: 'light' },
  { sound: 'ore', slot: soundSlot('or'), spellings: 'ore:score', list: 'more store score', make: 'store' },
  { sound: 'ure', spellings: 'ure:pure', list: 'pure cure', make: 'cure' },
  { sound: 'dge', slot: soundSlot('j'), spellings: 'dge:bridge', list: 'edge badge bridge', make: 'badge' },
  { sound: 'tch', slot: soundSlot('ch'), spellings: 'tch:match', list: 'match catch pitch', make: 'catch' },
  { sound: 'ere-there', slot: soundSlot('air'), spellings: 'ere:there eir:their', list: 'there where their', make: 'where' },
]

/**
 * Stage 9: other spellings, taught the same way. Most are new ways to write a
 * sound the child knows, so they share its recording; tion, the le of apple and
 * the s of treasure are new. The same letters mean other things in other words
 * (the kn of knot, the g of gem), so here each word says its own parts, and SAID
 * below says which other letters in it do not make their usual sound.
 */
const OTHERS = [
  { sound: 'kn', slot: soundSlot('n'), spellings: 'kn:knee gn:gnat', list: 'kn-o-t kn-ee kn-o-ck gn-a-t', make: 'knot' },
  { sound: 'wr', slot: soundSlot('r'), spellings: 'wr:wrist', list: 'wr-a-p wr-e-ck wr-i-st', make: 'wrap' },
  { sound: 'mb', slot: soundSlot('m'), spellings: 'mb:lamb', list: 'l-a-mb l-i-mb th-u-mb cr-u-mb', make: 'lamb' },
  { sound: 'gh', slot: soundSlot('g'), spellings: 'gh:ghost gu:guess', list: 'gu-e-ss gu-e-st gh-o-st', make: 'ghost' },
  { sound: 've', slot: soundSlot('v'), spellings: 've:give', list: 'g-i-ve h-a-ve s-l-ee-ve tw-e-l-ve', make: 'give' },
  { sound: 'ph', slot: soundSlot('f'), spellings: 'ph:phone', list: 'gr-a-ph ph-o-ne d-o-l-ph-i-n e-l-e-ph-a-nt', make: 'graph' },
  { sound: 'y-end', slot: soundSlot('e', 'long'), spellings: 'y:happy ey:key', list: 'k-ey f-u-nn-y h-a-pp-y p-u-pp-y', make: 'funny' },
  { sound: 'y-fly', slot: soundSlot('i', 'long'), spellings: 'y:fly', list: 'm-y fl-y sk-y dr-y', make: 'fly' },
  { sound: 'c-soft', slot: soundSlot('s'), rule: { before: 'cat', after: 'city', letter: 'c', says: 's', often: '' }, spellings: 'c:city ce:face', list: 'i-ce f-a-ce c-e-nt c-i-t-y', make: 'face' },
  { sound: 'g-soft', slot: soundSlot('j'), rule: { before: 'got', after: 'gem', letter: 'g', says: 'j', often: 'often ' }, spellings: 'g:gem ge:cage', list: 'g-e-m p-a-ge c-a-ge m-a-g-i-c', make: 'cage' },
  { sound: 'tion', spellings: 'tion:station', list: 'st-a-tion n-a-tion l-o-tion p-o-tion', make: 'nation' },
  { sound: 'le', spellings: 'le:apple', list: 'a-pp-le b-o-tt-le l-i-tt-le p-u-zz-le', make: 'apple' },
  { sound: 'le-more', slot: soundSlot('le'), spellings: 'el:camel al:pedal il:pencil', list: 'c-a-m-el t-u-nn-el p-e-d-al p-e-n-c-il', make: 'camel' },
  { sound: 'ough', slot: soundSlot('o', 'long'), spellings: 'ough:dough', list: 'd-ough th-ough d-ough-n-u-t', make: 'dough' },
  { sound: 'a-ball', slot: soundSlot('aw'), spellings: 'a:ball ar:warm', list: 'b-a-ll t-a-ll w-a-ll w-ar-m', make: 'wall' },
  { sound: 'a-want', slot: soundSlot('o', 'short'), spellings: 'a:want', list: 'w-a-nt w-a-sh sw-a-n w-a-tch squ-a-sh', make: 'swan' },
  { sound: 'o-mother', slot: soundSlot('u', 'short'), spellings: 'o:mother', list: 's-o-n l-o-ve m-o-n-k-ey m-o-th-er br-o-th-er', make: 'mother' },
  { sound: 'or-worm', slot: soundSlot('er'), spellings: 'or:worm', list: 'w-or-d w-or-k w-or-m w-or-ld', make: 'worm' },
  { sound: 's-treasure', slot: soundSlot('zh'), spellings: 's:treasure', list: 'm-ea-s-ure pl-ea-s-ure tr-ea-s-ure', make: 'measure' },
  { sound: 'a-baby', slot: soundSlot('a', 'long'), spellings: 'a:baby', list: 'b-a-b-y l-a-d-y p-a-p-er t-a-b-le', make: 'paper' },
  { sound: 'u-music', slot: soundSlot('u', 'long'), spellings: 'u:music', list: 'u-n-i-t m-u-s-i-c h-u-m-a-n p-u-p-il', make: 'music' },
  { sound: 's-nose', slot: soundSlot('z'), spellings: 's:has se:nose ze:freeze', list: 'h-a-s n-o-se r-o-se ch-ee-se fr-ee-ze', make: 'rose' },
  { sound: 'se-horse', slot: soundSlot('s'), spellings: 'se:horse', list: 'h-or-se h-ou-se m-ou-se', make: 'house' },
  { sound: 'ch-school', slot: soundSlot('k'), spellings: 'ch:school', list: 'e-ch-o s-ch-oo-l ch-e-m-i-st', make: 'school' },
  { sound: 'ch-chef', slot: soundSlot('sh'), spellings: 'ch:chef', list: 'ch-e-f ch-u-te m-a-ch-i-ne', make: 'chute' },
  // One part that says two sounds, as qu does.
  { sound: 'gu-penguin', slot: soundSlot('gu'), spellings: 'gu:penguin', list: 'p-e-n-gu-i-n l-a-n-gu-a-ge', make: 'penguin' },
  { sound: 'al-walk', slot: soundSlot('aw'), spellings: 'al:walk augh:caught ough:bought', list: 'w-al-k t-al-k c-augh-t b-ough-t th-ough-t', make: 'talk' },
  { sound: 'ou-young', slot: soundSlot('u', 'short'), spellings: 'ou:young', list: 't-ou-ch y-ou-ng d-ou-b-le c-ou-s-i-n', make: 'young' },
  { sound: 'y-gym', slot: soundSlot('i', 'short'), spellings: 'y:gym', list: 'g-y-m m-y-th cr-y-st-al', make: 'gym' },
  { sound: 'gh-laugh', slot: soundSlot('f'), spellings: 'gh:laugh', list: 'c-ou-gh r-ou-gh l-au-gh e-n-ou-gh', make: 'rough' },
  { sound: 'wh-who', slot: soundSlot('h'), spellings: 'wh:who', list: 'wh-o wh-o-se wh-o-le', make: 'whose' },
  { sound: 'st-listen', slot: soundSlot('s'), spellings: 'st:listen sc:scissors', list: 'l-i-st-e-n c-a-st-le wh-i-st-le sc-i-ss-or-s', make: 'listen' },
  { sound: 'ture', spellings: 'ture:picture', list: 'n-a-ture p-i-c-ture f-u-ture', make: 'nature' },
  { sound: 'ti-ci', slot: soundSlot('sh'), spellings: 'ti:patient ci:special', list: 's-o-ci-al sp-e-ci-al p-a-ti-e-nt', make: 'special' },
  { sound: 'sion', spellings: 'sion:vision', list: 'v-i-sion d-i-v-i-sion d-e-c-i-sion', make: 'vision' },
  { sound: 'ssion', slot: soundSlot('tion'), spellings: 'ssion:mission sion:mansion', list: 'm-i-ssion m-a-n-sion p-e-n-sion d-i-sc-u-ssion', make: 'mission' },
]

const spelledLessons = (sounds) => Object.freeze(sounds.map(({ list, ...lesson }) => {
  const words = wordsFrom(list, lesson.sound)
  const spellings = lesson.spellings.split(' ').map((pair) => { const [text, word] = pair.split(':'); return { text, word } })
  return { slot: soundSlot(lesson.sound), ...lesson, vowels: true, shown: spellings[0].text, like: spellings[0].word, spellings, words, listen: words[0].text }
}))

export const VOWEL_LESSONS = spelledLessons(VOWEL_TEAMS)
export const R_LESSONS = spelledLessons(R_SOUNDS)
export const TRIGRAPH_LESSONS = spelledLessons(TRIGRAPHS)
export const OTHER_LESSONS = spelledLessons(OTHERS)

/**
 * Stage 10: word parts. The child knows the word by now, so it stays whole and
 * only the part that is put on it is new: jump, ing. A rule page comes first,
 * with the word before and after and what the part does to it (`mark` is what
 * changed). `list` is the word and its part, `hopp=hop` a word written another
 * way before the part. `slots` says which sound an ending makes when it is not
 * the one of the lesson. `front` parts go before the word. A `plain` lesson is
 * about how words join, so it has no sound of its own to say.
 */
const PARTS_ADDED = [
  { sound: 's-cats', shown: 's', slot: soundSlot('s'), rule: { before: 'cat', after: 'cats', note: 's at the end means more than one.' }, list: 'cat+s sock+s duck+s grape+s', make: 'ducks' },
  { sound: 's-dogs', shown: 's', slot: soundSlot('z'), rule: { before: 'dog', after: 'dogs', note: 'In many words the s at the end says z.' }, list: 'dog+s pen+s hill+s star+s', make: 'pens' },
  { sound: 'es', rule: { before: 'fox', after: 'foxes', note: 'After ss, sh, ch and x, write es for more than one.' }, list: 'fox+es box+es dish+es lunch+es', make: 'boxes' },
  { sound: 'ing', rule: { before: 'jump', after: 'jumping', note: 'ing at the end means it is happening.' }, list: 'jump+ing sing+ing play+ing read+ing', make: 'playing' },
  { sound: 'ed-t', shown: 'ed', slot: soundSlot('t'), rule: { before: 'jump', after: 'jumped', note: 'ed at the end means it has happened. Here it says t.' }, list: 'jump+ed help+ed wash+ed cook+ed', make: 'helped' },
  { sound: 'ed-d', shown: 'ed', slot: soundSlot('d'), rule: { before: 'play', after: 'played', note: 'The same ending. Here it says d.' }, list: 'play+ed rain+ed call+ed clean+ed', make: 'rained' },
  { sound: 'ed-id', shown: 'ed', rule: { before: 'want', after: 'wanted', note: 'After t or d you can hear the e: it says id.' }, list: 'want+ed need+ed plant+ed land+ed', make: 'needed' },
  { sound: 'er-quick', shown: 'er', slot: soundSlot('er-end'), rule: { before: 'quick', after: 'quicker', note: 'er at the end means more.' }, list: 'quick+er tall+er fast+er kind+er', make: 'taller' },
  { sound: 'est', rule: { before: 'quick', after: 'quickest', note: 'est at the end means the most.' }, list: 'quick+est tall+est fast+est kind+est', make: 'fastest' },
  { sound: 'un-happy', shown: 'un', slot: soundSlot('un'), front: true, rule: { before: 'happy', after: 'unhappy', note: 'un at the front makes the word say the opposite.' }, list: 'un+happy un+zip un+lock un+kind', make: 'unlock' },
  { sound: 'two-words', shown: 'sunset', called: 'Two words in one', plain: true, pair: true, rule: { before: 'sun', after: 'sunset', mark: 'set', note: 'Sun and set make one new word.' }, list: 'sun+set bed+room foot+ball rain+bow', make: 'football' },
  { sound: 'double', shown: 'hopping', called: 'Write the last letter twice', plain: true, slots: { ing: soundSlot('ing') }, rule: { before: 'hop', after: 'hopping', mark: 'pp', note: 'After a short vowel, write the last letter twice, then ing.' }, list: 'hopp=hop+ing runn=run+ing sitt=sit+ing swimm=swim+ing', make: 'running' },
  { sound: 'drop-e', shown: 'hoping', called: 'The quiet e goes away', plain: true, slots: { ing: soundSlot('ing') }, rule: { before: 'hope', after: 'hoping', mark: 'ing', note: 'The quiet e goes away when ing comes.' }, list: 'hop=hope+ing mak=make+ing rid=ride+ing smil=smile+ing', make: 'making' },
  { sound: 'y-to-i', shown: 'babies', called: 'y changes to i', plain: true, slots: { es: soundSlot('z'), ed: soundSlot('d') }, rule: { before: 'baby', after: 'babies', mark: 'ies', note: 'Change y to i, then write es or ed.' }, list: 'babi=baby+es puppi=puppy+es fli=fly+es cri=cry+ed', make: 'puppies' },
  { sound: 'ly', rule: { before: 'slow', after: 'slowly', note: 'ly at the end says how you do it.' }, list: 'slow+ly quick+ly sad+ly kind+ly', make: 'quickly' },
  { sound: 'ful', rule: { before: 'help', after: 'helpful', note: 'ful at the end means full of it.' }, list: 'help+ful use+ful care+ful play+ful', make: 'careful' },
  { sound: 'less', rule: { before: 'use', after: 'useless', note: 'less at the end means without it.' }, list: 'use+less care+less end+less help+less', make: 'careless' },
  { sound: 'ness', rule: { before: 'sad', after: 'sadness', note: 'ness makes a word for how you are.' }, list: 'sad+ness kind+ness dark+ness ill+ness', make: 'darkness' },
  { sound: 'ment', rule: { before: 'pay', after: 'payment', note: 'ment makes a word for what you do.' }, list: 'pay+ment treat+ment state+ment', make: 'treatment' },
  { sound: 'y-rainy', shown: 'y', slot: soundSlot('e', 'long'), rule: { before: 'rain', after: 'rainy', note: 'y at the end means there is a lot of it.' }, list: 'rain+y wind+y sand+y luck+y', make: 'windy' },
  { sound: 're', front: true, rule: { before: 'fill', after: 'refill', note: 're at the front means do it again.' }, list: 're+fill re+tell re+play re+use', make: 'replay' },
  { sound: 'dis', front: true, rule: { before: 'like', after: 'dislike', note: 'dis at the front means not.' }, list: 'dis+like dis+trust dis+please', make: 'distrust' },
  { sound: 'mis', front: true, rule: { before: 'spell', after: 'misspell', note: 'mis at the front means you got it wrong.' }, list: 'mis+spell mis+read mis+use mis+place', make: 'misread' },
  { sound: 'short-is', shown: 'it’s', called: 'Two words made short', plain: true, slots: { '’s': soundSlot('s'), '’m': soundSlot('m') }, rule: { before: 'it is', after: 'it’s', mark: '’', note: 'This mark shows that a letter is left out.' }, list: 'it+’s that+’s what+’s I+’m', make: 'that’s' },
  { sound: 'short-not', shown: 'don’t', called: 'Short words with not', plain: true, slots: { 'n’t': soundSlot('nt') }, rule: { before: 'is not', after: 'isn’t', mark: '’', note: 'Not is made short. The mark is where the o was.' }, list: 'is+n’t did+n’t do+n’t ca=can+n’t', make: 'didn’t' },
]

/** "hopp=hop+ing" as a word of two parts: a word the child knows, which says itself, and the part put on it. */
function grownWord(item, { sound, front, pair, slot, slots }) {
  const halves = item.split('+')
  const text = halves.map((half) => half.split('=')[0]).join('')
  const joined = halves.map((half, i) => {
    const [written, said = written] = half.split('=')
    if (!pair && i === (front ? 0 : 1)) return { text: written, tint: 'yellow', slot: slots?.[written] || slot, added: true }
    return { text: written, tint: i ? 'peach' : 'blue', slot: wordSlot(said) }
  })
  const pic = WORD_PICTURES[text] || (PICTURES[text] ? text : '')
  return { text, sound, joined, ...(pic && { pic }) }
}

export const PART_LESSONS = Object.freeze(PARTS_ADDED.map(({ list, ...own }) => {
  const { sound, shown = sound, plain, front, rule } = own
  const lesson = { slot: soundSlot(sound), ...own, shown, grows: true, rule: { mark: shown, front, ...rule } }
  const words = list.split(' ').map((item) => grownWord(item, lesson))
  const word = words[0].text
  return { ...lesson, words, listen: word, ...(!plain && { like: word, spellings: [{ text: shown, word, at: front ? 0 : word.length - shown.length }] }) }
}))

const EVERY_LESSON = [...LESSONS, ...WORD_LESSONS, ...TEAM_LESSONS, ...BLEND_LESSONS, ...MAGIC_LESSONS, ...VOWEL_LESSONS, ...R_LESSONS, ...TRIGRAPH_LESSONS, ...OTHER_LESSONS, ...PART_LESSONS]

export const lessonFor = (sound) => EVERY_LESSON.find((l) => l.sound === sound) || null

/** What a lesson is called: "The sound s", "Words with at", "The blend st, as in nest", "The ending ing, as in jumping". */
export const lessonName = ({ sound, shown = sound, family, blend, like, grows, front, called }) =>
  called || (family ? `Words with ${sound}` : `The ${blend ? 'blend' : grows ? (front ? 'beginning' : 'ending') : 'sound'} ${shown}${like ? `, as in ${like}` : ''}`)

/** The recording a lesson's sound plays. A blend sounds the same at either end of a word. */
export const lessonSlot = ({ sound, shown = sound, blend, kind, slot }) => slot || soundSlot(blend ? shown : sound, kind)

/** The lesson after this one in its stage, or null when it is the stage's last. */
export function soundAfter(sound) {
  const all = stageOf(sound)?.groups.flatMap((g) => g.sounds) || []
  return all[all.indexOf(sound) + 1] || null
}

/** The lessons of its stage up to this one, for a class that takes them in order. */
export function soundsUpTo(sound) {
  const all = stageOf(sound)?.groups.flatMap((g) => g.sounds) || []
  return all.slice(0, all.indexOf(sound) + 1)
}

// Letters that go together as one part of a word: qu, two letters with one
// sound, blends, vowel teams, a vowel with r, and three letters with one sound. The longest come first, so str is never read as st and r.
const TOGETHER = [
  'qu', ...[...TEAMS, ...BLENDS].map(({ sound, shown = sound }) => shown),
  ...[...VOWEL_LESSONS, ...R_LESSONS, ...TRIGRAPH_LESSONS].flatMap(({ spellings }) => spellings.map(({ text }) => text)),
]
const PARTS = new RegExp([...new Set(TOGETHER)].sort((a, b) => b.length - a.length).concat('.').join('|'), 'g')

// Letters that do not say their usual sound in a word: th as in this, s as in
// these, a long vowel. Each names the lesson whose sound it makes.
const VOICED = { th: 'th-voice' }
const LONG_A = { a: 'ay' }
const LONG_O = { o: 'oa' }
const SAID = {
  this: VOICED, that: VOICED, them: VOICED, then: VOICED, these: { ...VOICED, s: 'z' }, though: VOICED,
  mother: { ...VOICED, er: 'er-end' }, brother: { ...VOICED, er: 'er-end' },
  measure: { ea: 'ea-short', ure: 'er-end' }, pleasure: { ea: 'ea-short', ure: 'er-end' }, treasure: { ea: 'ea-short', ure: 'er-end' },
  face: LONG_A, page: LONG_A, cage: LONG_A, station: LONG_A, nation: LONG_A,
  ghost: LONG_O, phone: LONG_O, lotion: LONG_O, potion: LONG_O,
  baby: { y: 'y-end' }, lady: { y: 'y-end' }, paper: { er: 'er-end' }, music: { s: 'z' }, pupil: { il: 'le' },
  nose: LONG_O, rose: LONG_O, echo: LONG_O, house: { ou: 'ow' }, mouse: { ou: 'ow' }, machine: { i: 'ee' }, parachute: { u: 'oo' }, language: { ge: 'g-soft' },
  they: VOICED, there: VOICED, their: VOICED, double: { le: 'le' }, cousin: { s: 'z' }, gym: { g: 'g-soft' }, crystal: { al: 'le' },
  cough: { ou: 'a-want' }, rough: { ou: 'o-mother' }, enough: { ou: 'o-mother' }, laugh: { au: 'ar' },
  who: { o: 'oo' }, whose: { o: 'oo', se: 'z' }, whole: { o: 'oa', le: 'l' }, scissors: { ss: 'z', s: 'z', or: 'er-end' },
  nature: LONG_A, future: { u: 'u_e' }, patient: LONG_A, special: { al: 'le' }, social: { o: 'oa', al: 'le' }, decision: { c: 'c-soft' },
  ice: { i: 'ie' }, city: { y: 'y-end' }, monkey: { ey: 'y-end' }, pencil: { c: 'c-soft' },
}

const partSlot = (part, word) => {
  // A double letter, and one with a quiet e, say the letter: nn in funny, ne in phone.
  const own = lessonFor(SAID[word]?.[part] || (part === 'qu' ? 'q' : part)) || (/^([^aeiou])(\1|e)$/.test(part) && lessonFor(part[0]))
  return own ? lessonSlot(own) : soundSlot(part)
}

/**
 * A word as the parts a finger slides under, one line each: its letters, with
 * sh, qu, st and their like as one. A word of stage 9 brings its own `parts`.
 * With magic e the last part keeps its `quiet` e: cake is c, a, ke. A vowel team
 * says the sound of its own lesson: ow is one sound in cow and another in snow.
 * It is the part in the vowel's colour, also in a word with two beats: sister.
 * The colour says where the sound sits: before the vowel, the vowel, after it.
 * A word of stage 10 is two parts, a word the child knows and the part put on it.
 */
export function wordParts(word) {
  const text = String(word?.text ?? word ?? '')
  const lesson = lessonFor(word?.sound)
  const joined = lesson?.grows && lesson.words.find((w) => w.text === text)?.joined
  if (joined) return joined
  const [, head, vowel, end] = (lesson?.magic && /^(.*)([aeiou])([^aeiou]+)e$/.exec(text)) || []
  if (vowel) {
    return [
      ...(head.match(PARTS) || []).map((part) => ({ text: part, tint: 'blue', slot: partSlot(part, text) })),
      { text: vowel, tint: 'yellow', slot: lessonSlot(lesson) },
      { text: `${end}e`, tint: 'peach', slot: partSlot(end, text), quiet: true },
    ]
  }
  const parts = Array.isArray(word?.parts) ? word.parts : text.match(PARTS) || []
  const spelled = (p) => lesson?.spellings?.some((s) => s.text === p)
  const taught = parts.findIndex((p) => spelled(p) && /^[aeiouy]/.test(p))
  const vowelAt = taught < 0 ? parts.findIndex((p) => !/[qg]u$/.test(p) && [...p].some((c) => VOWELS.has(c))) : taught
  return parts.map((part, i) => ({
    text: part,
    tint: i === vowelAt ? 'yellow' : i < vowelAt ? 'blue' : 'peach',
    slot: spelled(part) ? lessonSlot(lesson) : partSlot(part, text),
    ...(word?.parts && /^[cgnstvz]e$/.test(part) && { quiet: true }),
  }))
}

/**
 * A sentence as its words. In a word of the lesson, `from` and `to` are the
 * letters it teaches. `pic` is the picture shown once the sentence is read.
 */
export function sentenceWords(text, lesson) {
  const spelled = (lesson.spellings?.map((s) => s.text) || [lesson.shown || lesson.sound]).sort((a, b) => b.length - a.length)
  const own = text.split(' ').map((word) => lesson.words?.find((w) => plainWord(w.text) === plainWord(word)))
  const words = text.split(' ').map((word, i) => {
    const part = own[i]?.joined?.findIndex((p) => p.added)
    if (part >= 0) { const from = part ? own[i].joined[0].text.length : 0; return { text: word, from, to: from + own[i].joined[part].text.length } }
    const mark = own[i] && spelled.find((s) => plainWord(word).includes(s))
    if (!mark) return { text: word }
    const from = plainWord(word).indexOf(mark)
    return { text: word, from, to: from + mark.length }
  })
  const plain = text.split(' ').map(plainWord)
  return { words, pic: own.find((w) => w?.pic)?.pic || plain.find((w) => PICTURES[w]) || '' }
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
  const together = lesson.team || lesson.blend || lesson.magic || lesson.vowels || lesson.grows
  const sound = together ? lesson.sound : undefined
  const wordOf = (text) => { const parts = lesson.words.find((w) => w.text === text)?.parts; return parts ? { text, sound, parts } : { text, sound } }
  const steps = lesson.rule ? [{ kind: 'rule' }] : []
  // A few words with one ending, and how words join, have no new sound to hear and say.
  if (!lesson.family && !lesson.plain) steps.push({ kind: 'hear' }, ...(together ? [{ kind: 'say' }] : [{ kind: 'trace' }, { kind: 'find' }]))
  if (lesson.listen) steps.push({ kind: 'listen', word: wordOf(lesson.listen) })
  for (const [i, word] of (lesson.words || []).entries()) {
    const which = { word, nth: i + 1, of: lesson.words.length }
    steps.push({ kind: 'slow', ...which }, { kind: 'fast', ...which })
  }
  if (lesson.make) steps.push({ kind: 'make', word: wordOf(lesson.make) })
  if (lesson.family || together) steps.push({ kind: 'all' })
  const sentences = SENTENCES[lesson.sound] || []
  sentences.forEach((text, i) => steps.push({ kind: 'read', text, nth: i + 1, of: sentences.length }))
  steps.push({ kind: 'done' })
  let bar = -1
  return steps.map((s) => {
    if (s.kind !== 'fast') bar += 1
    return { ...s, bar }
  })
}

/**
 * The next lesson to do: the first one not finished in the stage after the last
 * one passed. Null when that stage is finished and its quick check is due. With
 * every stage passed it is any lesson left, or the first of all.
 */
export function nextSound(done, passed = 0) {
  const left = (sounds) => sounds.find((s) => !done.includes(s))
  if (passed < STAGES.length) return left(STAGES[passed].groups.flatMap((g) => g.sounds)) || null
  return left(EVERY_LESSON.map((l) => l.sound)) || EVERY_LESSON[0].sound
}

/** The stage a lesson belongs to. */
export const stageOf = (sound) => STAGES.find((s) => s.groups?.some((g) => g.sounds.includes(sound)))
