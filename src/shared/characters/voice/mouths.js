/**
 * The shapes a mouth makes, for a line that is not a recording. A sentence is
 * cut into sounds ("sh", "ee", "m"), each with a shape and a time.
 */
// How wide and how open: 1 is a wide smile, and as open as it goes.
export const SHAPES = {
  rest: [0.96, 0], shut: [0.84, 0], a: [0.94, 1], e: [1, 0.66], i: [1.14, 0.4], o: [0.62, 0.92], u: [0.44, 0.5],
  f: [0.9, 0.14], l: [0.88, 0.46], s: [1.06, 0.2], r: [0.64, 0.36], k: [0.92, 0.34],
}
const SOUNDS = /sh|ch|th|ph|wh|ck|ng|qu|oo|ee|ea|ai|ay|oa|ou|ow|oi|oy|au|aw|ie|[a-z]/g
const MOUTHS = {
  a: 'a', ai: 'ei', ay: 'ei', au: 'o', aw: 'o', e: 'e', ee: 'i', ea: 'i', ie: 'i', i: 'i', y: 'i', o: 'o', oa: 'ou', oo: 'u', u: 'u',
  ou: 'au', ow: 'au', oi: 'oi', oy: 'oi', w: 'u', wh: 'u', qu: 'u', m: 'shut', b: 'shut', p: 'shut', f: 'f', v: 'f', ph: 'f',
  l: 'l', n: 'l', d: 'l', t: 'l', th: 'l', s: 's', z: 's', c: 'k', sh: 's', ch: 's', j: 's', x: 's', r: 'r', g: 'k', k: 'k', h: 'k', ck: 'k', ng: 'k', q: 'k',
}
const TWO = { ei: ['e', 'i'], ou: ['o', 'u'], au: ['a', 'u'], oi: ['o', 'i'] }
const VOWELS = 'aeiou'

const letter = (n) => String.fromCharCode(97 + Math.min(25, Math.max(0, Math.round(n * 25))))
/**
 * The mouth of a recording that was not measured: the shapes of its words,
 * stretched to its length. Written like a measured one, two letters (how wide,
 * how open) for each twenty-fifth of a second.
 */
export function trackOf(sentences, seconds) {
  const marks = []
  let t = 0
  for (const s of sentences) {
    const said = mouthsOf(s)
    marks.push(...said.marks.map(([at, ...shape]) => [at + t, ...shape]), [t + said.length, ...SHAPES.rest])
    t += said.length + 0.3
  }
  const long = t - 0.3
  let track = ''
  for (let k = 0, i = 0; marks.length && k < Math.floor(seconds * 25); k++) {
    while (i < marks.length - 1 && marks[i + 1][0] <= (k / 25) * (long / seconds)) i++
    track += letter((marks[i][1] - 0.4) / 0.8) + letter(marks[i][2])
  }
  return track
}

/** One sentence as mouth shapes: marks [seconds, wide, open], words [place in the text, seconds]. */
export function mouthsOf(sentence) {
  const marks = []
  const words = []
  let t = 0
  const add = (shape, lasts, size = 1) => { const [wide, open] = SHAPES[shape]; marks.push([t, wide, open * size]); t += lasts }
  for (const { 0: word, index } of sentence.toLowerCase().matchAll(/[a-z’']+|\d+|[,;:]/g)) {
    if (/[,;:]/.test(word)) { add('rest', 0.24); continue }
    words.push([index, t])
    if (/\d/.test(word)) { add('l', 0.08); add('i', 0.16); add('shut', 0.08); continue }
    // The e at the end of "take" is not said.
    const said = /[aeiouy].*[^aeiou]e$/.test(word) ? word.slice(0, -1) : word
    let first = true
    let before = ''
    for (const [sound] of said.matchAll(SOUNDS)) {
      if (sound === before) continue
      before = sound
      const shape = MOUTHS[sound]
      const size = first ? 1 : 0.74 // the first vowel of a word opens widest
      if (TWO[shape]) { add(TWO[shape][0], 0.1, size); add(TWO[shape][1], 0.08, size); first = false }
      else if (VOWELS.includes(shape)) { add(shape, 0.125, size); if (sound !== 'w' && sound !== 'wh') first = false }
      else add(shape, shape === 'shut' ? 0.085 : 0.06)
    }
    if (word.length > 3) add('rest', 0.03)
  }
  return { marks, words, length: t }
}
