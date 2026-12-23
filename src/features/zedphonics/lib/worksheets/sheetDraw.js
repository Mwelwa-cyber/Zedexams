/**
 * Draws a worksheet as one A4 page of SVG, 794 by 1123 (A4 at 96 to the inch).
 * Pure: a sheet's data in (sheets.js), a string out. The preview, the PDF and
 * the print all use the same string, so they always match. `files` holds the
 * outlines that are files, as `data:` addresses by word (sheetPictures.js).
 */
import { BOLD, REGULAR } from './glyphs.js'
import { SHEET_PICTURES } from './pictures.js'

export const PAGE = Object.freeze({ width: 794, height: 1123 })
const LEFT = 50
const RIGHT = 744
const SPACE = 550
const UNITS = 2048

const r = (n) => Math.round(n * 1000) / 1000
const glyph = (char, bold) => {
  const found = (bold ? BOLD : REGULAR)[char]
  if (!found) throw new Error(`No ${bold ? 'bold' : 'regular'} letter "${char}" for the worksheets`)
  return found
}

/* ── Marks on the page ─────────────────────────────────────────── */

const widthOf = (words, size, bold) => [...words].reduce((sum, c) => sum + (c === ' ' ? SPACE : glyph(c, bold)[0]), 0) * size / UNITS

const text = (words, x, y, size, bold = false) => {
  let at = 0
  let out = ''
  for (const c of words) {
    if (c === ' ') { at += SPACE; continue }
    const [width, path] = glyph(c, bold)
    out += `<path transform="translate(${at})" d="${path}"/>`
    at += width
  }
  const scale = r(size / UNITS * 1000) / 1000
  return `<g transform="translate(${r(x)} ${r(y)}) scale(${scale} -${scale})">${out}</g>`
}
const centred = (words, x, y, size, bold) => text(words, x - widthOf(words, size, bold) / 2, y, size, bold)

const line = (x1, y, x2, width, dash = '') => `<path d="M${r(x1)} ${r(y)}H${r(x2)}" stroke="#000" stroke-width="${width}" fill="none"${dash && ` stroke-dasharray="${dash}"`}/>`
const box = (x, y, w, h, round = 18, width = 2.4) => `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="${round}" fill="#fff" stroke="#000" stroke-width="${width}"/>`
/** The three lines a child writes on. */
const writing = (x1, x2, y, gap = 31) => line(x1, y, x2, 1.1) + line(x1, y + gap, x2, 1.1, '7 7') + line(x1, y + gap * 2, x2, 1.6)

// Set for the length of one drawSheet call, which never waits.
let filesNow = {}
let used = new Set()

const picture = (name, x, y, scale, width) => {
  const drawn = SHEET_PICTURES[name]
  if (!drawn) throw new Error(`No picture "${name}" for the worksheets`)
  used.add(name)
  const inside = filesNow[name] ? `<image href="${filesNow[name]}" width="100" height="100"/>` : drawn
  return `<g transform="translate(${r(x)} ${r(y)}) scale(${scale})" fill="#fff" stroke="#000" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inside}</g>`
}

/* ── Letters to trace: [width, strokes]. 0 is the top line, 50 the middle, 100 the line they stand on ── */

const TRACED = Object.freeze({
  S: [60, ['M56 16C46 -4 3 -4 3 25C3 55 60 45 60 74C60 105 10 105 0 82']],
  s: [38, ['M36 57C30 47 3 47 3 62C3 78 38 72 38 88C38 104 8 104 0 92']],
  A: [74, ['M0 100L37 0L74 100', 'M14 64H60']],
  a: [50, ['M49 64A25 25 0 1 0 49 86', 'M50 50V100']],
  T: [70, ['M0 9H70', 'M35 9V100']],
  t: [30, ['M12 12V84Q12 100 30 98', 'M-2 36H28']],
  P: [56, ['M0 0V100', 'M0 0H28A27 27 0 0 1 28 55H0']],
  p: [50, ['M0 50V148', 'M0 66A25 25 0 1 1 0 84']],
  I: [8, ['M4 0V100']],
  i: [8, ['M4 50V100'], [4, 30]],
  N: [60, ['M0 100V0L60 100V0']],
  n: [44, ['M0 50V100', 'M0 70Q5 50 23 50T44 70V100']],
  C: [72, ['M70 20A44 50 0 1 0 70 80']],
  c: [46, ['M46 60A25 25 0 1 0 46 90']],
  M: [78, ['M0 100V0L39 100L78 0V100']],
  m: [74, ['M0 50V100', 'M0 68Q4 50 19 50T37 68V100', 'M37 68Q41 50 56 50T74 68V100']],
  O: [84, ['M42 0A42 50 0 0 0 42 100A42 50 0 0 0 42 0']],
  o: [50, ['M25 50A25 25 0 0 0 25 100A25 25 0 0 0 25 50']],
  D: [66, ['M0 0V100', 'M0 0H20A46 50 0 0 1 20 100H0']],
  d: [50, ['M49 64A25 25 0 1 0 49 86', 'M50 0V100']],
  G: [76, ['M70 20A44 50 0 1 0 74 76V56H46']],
  g: [50, ['M49 64A25 25 0 1 0 49 86', 'M50 50V126C50 152 14 154 5 138']],
  K: [62, ['M0 0V100', 'M58 0L2 56', 'M20 40L62 100']],
  k: [39, ['M0 0V100', 'M37 50L3 77L39 100']],
  E: [54, ['M0 0V100', 'M0 0H54', 'M0 48H44', 'M0 100H54']],
  e: [50, ['M0 75H50A25 25 0 1 0 43 92']],
  R: [58, ['M0 0V100', 'M0 0H28A27 27 0 0 1 28 55H0', 'M28 55L58 100']],
  r: [35, ['M0 50V100', 'M0 70Q5 50 23 50Q30 50 35 54']],
  H: [62, ['M0 0V100', 'M62 0V100', 'M0 48H62']],
  h: [44, ['M0 0V100', 'M0 70Q5 50 23 50T44 70V100']],
  B: [58, ['M0 0V100', 'M0 0H26A23 23 0 0 1 26 47H0', 'M26 47A26 26 0 0 1 28 100H0']],
  b: [50, ['M0 0V100', 'M0 66A25 25 0 1 1 0 84']],
  U: [62, ['M0 0V68A31 32 0 0 0 62 68V0']],
  u: [44, ['M0 50V78Q0 100 21 100Q39 100 44 80', 'M44 50V100']],
  F: [54, ['M0 0V100', 'M0 0H54', 'M0 48H44']],
  f: [36, ['M36 10C32 -3 14 -3 14 18V100', 'M0 50H32']],
  L: [52, ['M0 0V100H52']],
  l: [8, ['M4 0V100']],
  J: [46, ['M46 0V72C46 106 6 110 0 80']],
  j: [28, ['M26 50V126C26 149 6 151 0 139'], [26, 30]],
  V: [72, ['M0 0L36 100L72 0']],
  v: [44, ['M0 50L22 100L44 50']],
  W: [104, ['M0 0L27 100L52 20L77 100L104 0']],
  w: [68, ['M0 50L17 100L34 58L51 100L68 50']],
  X: [66, ['M0 0L66 100', 'M66 0L0 100']],
  x: [44, ['M2 50L42 100', 'M42 50L2 100']],
  Y: [70, ['M0 0L35 50', 'M70 0L35 50V100']],
  y: [46, ['M0 50L23 98', 'M46 50L0 146']],
  Z: [66, ['M0 0H66L0 100H66']],
  z: [44, ['M2 50H42L2 100H42']],
  Q: [84, ['M42 0A42 50 0 0 0 42 100A42 50 0 0 0 42 0', 'M54 72L84 104']],
  q: [50, ['M49 64A25 25 0 1 0 49 86', 'M50 50V146']],
})
export const TRACEABLE = Object.freeze(Object.keys(TRACED))
const SMALL = 0.62

const traced = (letter, x, y, { scale = SMALL, dotted = true } = {}) => {
  const [, strokes, dot] = TRACED[letter]
  const paths = strokes.map((d) => `<path d="${d}"/>`).join('')
  const over = dot ? `<circle cx="${dot[0]}" cy="${dot[1]}" r="3.5" fill="#000" stroke-width="2" stroke-dasharray="none"/>` : ''
  return `<g transform="translate(${r(x)} ${r(y)}) scale(${scale})" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round" stroke-width="${dotted ? 5.2 : 6.5}" stroke-dasharray="${dotted ? '0.1 11' : 'none'}">${paths}${over}</g>`
}
const tracedWidth = (letter, scale = SMALL) => TRACED[letter][0] * scale
const tracedWord = (word, x, y) => {
  let at = x
  return [...word].map((c) => { const out = traced(c, at, y); at += tracedWidth(c) + 18 * SMALL; return out }).join('')
}

/* ── Shared parts ──────────────────────────────────────────────── */

/** A word with its sound in bold: `sound` is found inside `word`. */
const soundWord = (word, sound, x, y, size) => {
  const at = word.indexOf(sound)
  let left = x
  return [[word.slice(0, at), false], [sound, true], [word.slice(at + sound.length), false]].map(([part, bold]) => {
    if (!part) return ''
    const out = text(part, left, y, size, bold)
    left += widthOf(part, size, bold)
    return out
  }).join('')
}

/** Eight boxes, two in a row, or any number from the top down. */
const inPairs = (list, top, pitch, draw) => list.map((item, i) => draw(item, i % 2 ? 404 : LEFT, top + Math.floor(i / 2) * pitch)).join('')

/** The picture box at the foot of the words sheets: each picture over its own lines. */
const nameThePictures = (names, top) => {
  const room = 970 - top - 60 - 46
  const scale = Math.min(2.5, room / 100)
  return box(LEFT, top, 694, 1054 - top) + text('Colour the pictures. Write the word under each one.', 74, top + 40, 22)
    + names.map((name, i) => {
      const middle = 223.5 + i * 347
      return picture(name, middle - 50 * scale, top + 60, scale, 2.4) + writing(middle - 140, middle + 140, 974, 23)
    }).join('')
}

/* ── One layout for each kind of sheet ─────────────────────────── */

const KINDS = {
  trace: ({ letter, word, card }) => {
    const big = letter.toUpperCase()
    const y = 'pgjyq'.includes(letter) ? 202 : 226
    const [start, gap] = card || [LEFT + (330 - 46 - TRACED[big][0] - TRACED[letter][0]) / 2, 46]
    const row = (c, top, solid) => {
      const many = 'MW'.includes(c) ? 7 : 8
      const step = (734 - 60 - tracedWidth(c)) / (many - 1)
      return writing(LEFT, RIGHT, top) + Array.from({ length: many }, (_, i) => traced(c, 60 + i * step, top, { dotted: !solid || i > 0 })).join('')
    }
    return box(LEFT, 184, 330, 190)
      + traced(big, start, y, { scale: 1, dotted: false })
      + traced(letter, start + TRACED[big][0] + gap, y, { scale: 1, dotted: false })
      + box(404, 184, 340, 190) + picture(word, 418, 204, 1.5, 3) + centred(word, 654, 292, 36, true)
      + row(letter, 412, true) + row(letter, 520) + row(letter, 628) + row(big, 736, true) + row(big, 844)
      + text('Now write it on your own.', LEFT, 948, 20.5) + writing(LEFT, RIGHT, 970)
  },

  copy: ({ letter, word }) => {
    const big = letter.toUpperCase()
    return [letter, letter, big, letter].map((c, i) => writing(LEFT, RIGHT, 192 + i * 106) + traced(c, 60, 192 + i * 106)).join('')
      + traced(big, 60 + tracedWidth(letter) + 30, 510)
      + box(LEFT, 612, 694, 444) + text(`Colour the ${word}.`, 74, 652, 24) + picture(word, 225, 680, 3.44, 2.2)
  },

  words: ({ words, pictures }) => {
    const pitch = words.length > 4 ? 106 : 112
    return words.map((word, i) => {
      const y = 196 + i * pitch
      return writing(LEFT, 330, y) + writing(360, RIGHT, y) + tracedWord(word, 64, y)
    }).join('') + nameThePictures(pictures, 190 + words.length * pitch)
  },

  match: ({ pictures, sounds }) => pictures.map((name, i) => {
    const y = 186 + i * 220
    return box(LEFT, y, 210, 202) + picture(name, 80, y + 26, 1.5, 2.8)
      + `<circle cx="292" cy="${y + 101}" r="6" fill="#000"/><circle cx="502" cy="${y + 101}" r="6" fill="#000"/>`
      + box(534, y, 210, 202) + centred(sounds[i], 639, y + 135, 110, true)
  }).join(''),

  circle: ({ rows }) => rows.map(([sound, ...pictures], i) => {
    const y = 186 + i * 220
    return box(LEFT, y, 694, 202) + centred(sound, 112, y + 130, 96, true)
      + `<path d="M176 ${y + 16}V${y + 186}" stroke="#000" stroke-width="1.6"/>`
      + pictures.map((name, n) => picture(name, 192 + n * 138, y + 40, 1.22, 2.6)).join('')
  }).join(''),

  box: ({ items }) => inPairs(items, 178, 224, ([name, ...sounds], x, y) => box(x, y, 340, 210) + picture(name, x + 16, y + 35, 1.4, 2.8)
    + sounds.map((sound, i) => box(x + 178, y + 14 + i * 62, 130, 54, 12, 2.2) + centred(sound, x + 243, y + 54 + i * 62, 42, true)).join('')),

  missing: ({ words }) => inPairs(words, 178, 224, (word, x, y) => {
    const rest = word.slice(1)
    const left = x + 234 - (58 + widthOf(rest, 58, true)) / 2
    return box(x, y, 340, 210) + picture(word, x + 16, y + 12, 1.18, 2.6)
      + line(left, y + 98, left + 50, 3) + text(rest, left + 58, y + 92, 58, true) + writing(x + 18, x + 322, y + 154, 21)
  }),

  draw: ({ words }) => inPairs(words, 178, 298.667, (word, x, y) => box(x, y, 340, 284.667)
    + `<path d="M${x} ${r(y + 74)}H${x + 340}" stroke="#000" stroke-width="1.6"/>` + centred(word, x + 170, y + 54, 46, true)),

  finish: ({ sounds, words }) => sounds.map((sound, i) => box(247 + i * 106, 174, 92, 58, 14) + centred(sound, 293 + i * 106, 217, 42, true)).join('')
    + inPairs(words, 246, 207, (word, x, y) => {
      const sound = sounds.find((s) => word.includes(s))
      const first = word.startsWith(sound)
      const shown = word.replace(sound, '')
      const gap = 74.138
      const wide = widthOf(shown, 50, true)
      const left = x + 224 - (gap + 8 + wide + (first ? 0 : 8)) / 2
      const blank = first ? left : left + wide + 8
      return box(x, y, 340, 193) + picture(word, x + 16, y + 12, 0.98, 2.6)
        + text(shown, first ? left + gap + 8 : left, y + 82, 50, true) + line(blank, y + 88, blank + gap, 3)
        + writing(x + 18, x + 322, y + 137, 21)
    }),

  make: ({ sound, words }) => words.map(([name, ...parts], i) => {
    const y = 184 + i * 147
    let left = 66
    const joined = parts.map((part, n) => {
      const wide = widthOf(part, 44, true)
      const room = Math.max(58, wide + 22)
      const plus = n ? text('+', left + (30 - widthOf('+', 30, true)) / 2, y + 79, 30, true) : ''
      if (n) left += 30
      const out = plus + box(left, y + 32, room, 68, 12, part === sound ? 3 : 1.8) + text(part, left + (room - wide) / 2, y + 82, 44, true)
      left += room
      return out
    }).join('')
    return box(LEFT, y, 694, 132) + joined + writing(392, 606, y + 38, 28) + picture(name, 624, y + 13, 1.06, 2.5)
  }).join(''),

  story: ({ lines, picture: name, finish }) => box(LEFT, 178, 694, 268)
    + lines.map((words, i) => text(words, 78, 248 + i * 76, 40)).join('') + picture(name, 540, 214, 1.9, 2.8)
    + text('Finish the sentences. Circle the word, then write it.', LEFT, 492, 22, true)
    + finish.map(([start, ...words], i) => {
      const y = 512 + i * 184
      const left = 72 + widthOf(start, 38) + 12
      return box(LEFT, y, 694, 170) + text(start, 72, y + 66, 38) + line(left, y + 72, left + 190, 2.6) + text('.', left + 194, y + 66, 38)
        + words.map((word, n) => box(72 + n * 170, y + 94, 150, 58, 16, 2.2) + centred(word, 147 + n * 170, y + 135, 36)).join('')
    }).join(''),

  read: ({ sound, as, picture: name, words, tricky = [], sentences = [] }) => {
    const top = box(LEFT, 178, 694, 128) + text(sound, 96, 266, 78, true)
      + (as ? text(`as in ${as}`, 96 + widthOf(sound, 78, true) + 26, 262, 26) : '') + picture(name, 600, 186, 1.12, 3)
    if (!sentences.length) {
      return top + words.map((word, i) => soundWord(word, sound, 56 + i * 694 / 3, 380, 44)).join('')
        + box(LEFT, 460, 694, 598) + text(`Colour the ${name}.`, 74, 498, 24) + picture(name, 157, 530, 4.8, 2.2)
    }
    const under = 364 + Math.ceil(words.length / 5) * 48
    let left = LEFT
    return top + words.map((word, i) => soundWord(word, sound, 56 + (i % 5) * 138.8, 358 + Math.floor(i / 5) * 48, 28)).join('')
      + text('Tricky words', LEFT, under, 18, true)
      + tricky.map((word) => {
        const wide = widthOf(word, 22) + 26
        const out = box(left, under + 16, wide, 40, 10, 1.8) + text(word, left + 13, under + 44, 22)
        left += wide + 8
        return out
      }).join('')
      + text('Practice sentences', LEFT, under + 96, 18, true)
      + sentences.map((words_, i) => text(`${i + 1}.`, LEFT, under + 151.5 + i * 58, 20) + text(words_, 82, under + 151.5 + i * 58, 26)).join('')
  },

  copywords: ({ sound, words, sentence }) => words.map((word, i) => {
    const y = 196 + i * 204
    return soundWord(word, sound, 56, y + 52, 44) + writing(270, RIGHT, y, 28) + writing(270, RIGHT, y + 86, 28)
  }).join('') + (sentence
    ? text('Copy the sentence.', LEFT, 812, 20.5) + text(sentence, LEFT, 856, 32) + writing(LEFT, RIGHT, 886, 28) + writing(LEFT, RIGHT, 974, 28)
    : text('Write one of the words again. Draw a picture for it.', LEFT, 812, 20.5) + writing(LEFT, RIGHT, 834, 28) + box(LEFT, 924, 694, 134)),
}

/** The whole page: the lines for a name, the title, the sheet itself and its foot. */
export function drawSheet(sheet, files = {}) {
  filesNow = files
  used = new Set()
  const head = [['Name', LEFT, 400], ['Class', 418, 560], ['Date', 578, RIGHT]]
    .map(([label, x, end]) => text(label, x, 62, 20) + line(x + widthOf(label, 20) + 8, 65, end, 1.4)).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.width}" height="${PAGE.height}" viewBox="0 0 ${PAGE.width} ${PAGE.height}">`
    + `<rect width="${PAGE.width}" height="${PAGE.height}" fill="#fff"/>${head}`
    + text(sheet.title, LEFT, 122, 34, true) + text(sheet.ask, LEFT, 156, 20.5)
    + KINDS[sheet.kind](sheet)
    + text('Zedphonics', LEFT, 1092, 13) + text(sheet.foot, RIGHT - widthOf(sheet.foot, 13), 1092, 13)
    + '</svg>'
}

/** The pictures a sheet shows, by word. */
export function picturesOn(sheet) {
  drawSheet(sheet)
  return [...used]
}

/** The file pictures in a drawn sheet: what each one is, and the square it fits in. */
export const filesIn = (svg) => [...svg.matchAll(/translate\(([\d.-]+) ([\d.-]+)\) scale\(([\d.]+)\)"[^>]*><image href="([^"]+)"/g)]
  .map(([, x, y, scale, href]) => ({ href, x: Number(x), y: Number(y), side: scale * 100 }))
