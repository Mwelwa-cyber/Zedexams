/**
 * colourCore: the colour rules behind the live colour card (ColourLab), with
 * no React and no DOM.
 *
 * The twelve colours stand in wheel order, red at the top and then clockwise,
 * and use the same codes as the still pictures of Grade 7 Expressive Arts
 * notes 1.1 to 1.5, so a card and the picture beside it always match.
 */

export const COLOURS = [
  { name: 'red', hex: '#e02b20' },
  { name: 'red-orange', hex: '#ee5a24' },
  { name: 'orange', hex: '#f78b1f' },
  { name: 'yellow-orange', hex: '#fdb41e' },
  { name: 'yellow', hex: '#ffe21f' },
  { name: 'yellow-green', hex: '#a9d03a' },
  { name: 'green', hex: '#2f9e44' },
  { name: 'blue-green', hex: '#1b9a97' },
  { name: 'blue', hex: '#1f62c4' },
  { name: 'blue-purple', hex: '#4b46b2' },
  { name: 'purple', hex: '#7d3aac' },
  { name: 'red-purple', hex: '#b72c72' },
]
export const COLOUR_NAMES = COLOURS.map((c) => c.name)
/** The six paint pots: the three primaries first, then the three secondaries. */
export const POTS = ['red', 'yellow', 'blue', 'orange', 'green', 'purple']
export const BROWN = '#6b4a35'

const at = (name) => COLOUR_NAMES.indexOf(name)
export const hexOf = (name) => COLOURS[at(name)]?.hex || '#ffffff'
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '')

/** primary, secondary or tertiary. */
export function kindOf(name) {
  const i = at(name)
  if (i < 0) return ''
  return i % 4 === 0 ? 'primary' : i % 2 === 0 ? 'secondary' : 'tertiary'
}

/** The complementary colour: straight across the wheel. */
export const oppositeOf = (name) => COLOUR_NAMES[(at(name) + 6) % 12]

/** What the card says when a part of the wheel is tapped. */
export function wheelWords(name) {
  const violet = name === 'purple' ? ' Violet is another name for purple.' : ''
  return `${cap(name)} is a ${kindOf(name)} colour.${violet} Its opposite is ${oppositeOf(name)}.`
}

/** Colour `a` moved towards colour `b` by `t` (0 to 1). */
export function mixHex(a, b, t) {
  const part = (h, i) => parseInt(h.slice(i, i + 2), 16)
  return `#${[1, 3, 5].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t).toString(16).padStart(2, '0')).join('')}`
}

// Two secondary paints hold all three primaries, one of them twice, so the
// mixture is dull and leans to that one. The older art books (and the ECZ
// 2024 paper) call these tertiary colours as well.
const MUTED = {
  'green+orange': { words: 'a dull, brownish green', hex: '#7d7430' },
  'orange+purple': { words: 'a dull, brownish red', hex: '#8a4a3c' },
  'green+purple': { words: 'a dull, greyish blue', hex: '#4c5f73' },
}

/**
 * Two different pots mixed together.
 * @returns {{ result: string, hex: string, kind: string, words: string } | null}
 *   `result` is what an instruction can ask for: a colour name, `brown`, or
 *   `muted` for two secondary colours.
 */
export function mixPots(a, b) {
  const i = at(a)
  const j = at(b)
  if (i < 0 || j < 0 || i === j) return null
  const sum = `${cap(a)} + ${b}`
  const gap = Math.min((i - j + 12) % 12, (j - i + 12) % 12)
  if (gap === 6) {
    return { result: 'brown', hex: BROWN, kind: 'brown', words: `${sum} = a dull brown. They are opposite colours, so they dull each other.` }
  }
  if (kindOf(a) === 'secondary' && kindOf(b) === 'secondary') {
    const m = MUTED[[a, b].sort().join('+')]
    return { result: 'muted', hex: m.hex, kind: 'muted', words: `${sum} = ${m.words}. You mixed two secondary colours. Some exam papers call this a tertiary colour too.` }
  }
  // The two are neighbours, or both are primaries: the mixture is halfway between them.
  const mid = COLOUR_NAMES[((i - j + 12) % 12 === gap ? j + gap / 2 : i + gap / 2) % 12]
  return { result: mid, hex: hexOf(mid), kind: kindOf(mid), words: `${sum} = ${mid}, a ${kindOf(mid)} colour.` }
}

/* ── one colour, lighter and darker ── */

const TINT = [0.22, 0.42, 0.6, 0.78]
const SHADE = [0.24, 0.44, 0.62, 0.8]
export const TONE_STEPS = TINT.length

/** The paint at `level`: 0 the pure colour, up to +4 lighter, down to -4 darker. */
export function toneHex(base, level) {
  const hex = hexOf(base)
  if (level > 0) return mixHex(hex, '#ffffff', TINT[Math.min(level, TONE_STEPS) - 1])
  if (level < 0) return mixHex(hex, '#0b0d14', SHADE[Math.min(-level, TONE_STEPS) - 1])
  return hex
}

/** The nine squares, lightest first. */
export const toneStrip = (base) => [4, 3, 2, 1, 0, -1, -2, -3, -4].map((level) => ({ level, hex: toneHex(base, level) }))

export const toneKind = (level) => (level > 0 ? 'tint' : level < 0 ? 'shade' : 'pure')

/** What the card says after `added` ('white', 'black' or null) brought the paint to `level`. */
export function toneWords(base, level, added, stuck) {
  if (stuck) return added === 'white' ? `This is as light as the strip goes. It is still a tint of ${base}.` : `This is as dark as the strip goes. It is still a shade of ${base}.`
  if (!added) return `This is pure ${base}. Nothing is added yet.`
  if (level === 0) return `You are back at ${base}. With real paint you wash the brush and start again with clean ${base}.`
  const still = (added === 'white') !== (level > 0)
  return `You added ${added}: ${still ? 'still ' : ''}a ${toneKind(level)} of ${base}.`
}
