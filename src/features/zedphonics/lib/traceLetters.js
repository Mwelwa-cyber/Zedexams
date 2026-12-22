/**
 * The tracing shapes: each letter as the strokes a pencil makes, in order.
 *
 * `strokes` are drawn in the letter's own units, where 0 is the top of a tall
 * letter, 50 the top of a small one and 100 the line it stands on; `scale` and
 * `at` place them in `view`. Widths are given in `view` units.
 *
 * The finger follows them in this order (traceCore.js), so in a, d, g, q and u
 * the first stroke goes around and up to the second one's number: around, up
 * and down again without lifting.
 */
const XHEIGHT = 50
const BASELINE = 100

const letter = (over) => ({ view: [0, 0, 360, 340], scale: 4, at: [80, -110], guide: 46, ink: 36, ...over })
// A letter that goes above or below the lines is drawn a little smaller.
const TALL = { scale: 2.6, guide: 38, ink: 30 }

export const TRACE_LETTERS = Object.freeze({
  s: letter({ scale: 4.4, at: [96, -160], guide: 40, ink: 32, strokes: ['M36 57C30 47 3 47 3 62C3 78 38 72 38 88C38 104 8 104 0 92'] }),
  a: letter({ at: [84, -122], strokes: ['M49 64A25 25 0 1 0 49 86L50 80V50', 'M50 50V100'] }),
  // The mockup's own t, drawn larger, with a curl at the foot.
  t: letter({
    view: [0, 18, 354, 372], scale: 1, at: [0, 0], guide: 58, ink: 44, lines: [156, 360],
    strokes: ['M166 66V308C166 346 190 362 232 354', 'M98 156H248'],
  }),
  p: letter({ ...TALL, at: [116, -80], strokes: ['M0 50V148', 'M0 66A25 25 0 1 1 0 84'] }),
  i: letter({ scale: 3.5, at: [166, -52], strokes: ['M4 50V100', 'M4 30H4.01'] }),
  n: letter({ at: [92, -122], strokes: ['M0 50V100', 'M0 70Q5 50 23 50T44 70V100'] }),
  c: letter({ at: [80, -122], strokes: ['M46 60A25 25 0 1 0 46 90'] }),
  m: letter({ scale: 3.9, at: [38, -115], strokes: ['M0 50V100', 'M0 68Q4 50 19 50T37 68V100', 'M37 68Q41 50 56 50T74 68V100'] }),
  // Letter group 2.
  o: letter({ at: [80, -122], strokes: ['M25 50A25 25 0 0 0 25 100A25 25 0 0 0 25 50'] }),
  d: letter({ ...TALL, at: [115, 40], strokes: ['M49 64A25 25 0 1 0 49 86L50 80V0', 'M50 0V100'] }),
  g: letter({ ...TALL, at: [115, -86], strokes: ['M49 64A25 25 0 1 0 49 86L50 80V50', 'M50 50V126C50 152 14 154 5 138'] }),
  k: letter({ ...TALL, at: [130, 40], strokes: ['M0 0V100', 'M37 50L3 77L39 100'] }),
  e: letter({ at: [80, -122], strokes: ['M0 75H50A25 25 0 1 0 43 92'] }),
  r: letter({ at: [112, -122], strokes: ['M0 50V100', 'M0 70Q5 50 23 50Q30 50 35 54'] }),
  // Letter group 3.
  h: letter({ ...TALL, at: [123, 40], strokes: ['M0 0V100', 'M0 70Q5 50 23 50T44 70V100'] }),
  b: letter({ ...TALL, at: [116, 40], strokes: ['M0 0V100', 'M0 66A25 25 0 1 1 0 84'] }),
  u: letter({ at: [92, -122], strokes: ['M0 50V78Q0 100 21 100Q39 100 44 80V50', 'M44 50V100'] }),
  f: letter({ ...TALL, at: [133, 40], strokes: ['M36 10C32 -3 14 -3 14 18V100', 'M0 50H32'] }),
  l: letter({ ...TALL, at: [180, 40], strokes: ['M0 0V100'] }),
  // Smaller still: it has a dot above and a tail below.
  j: letter({ ...TALL, scale: 2.4, at: [149, -48], strokes: ['M26 50V126C26 149 6 151 0 139', 'M26 30H26.01'] }),
  // Letter group 4.
  v: letter({ at: [92, -122], strokes: ['M0 50L22 100L44 50'] }),
  w: letter({ scale: 3.9, at: [47, -115], strokes: ['M0 50L17 100L34 58L51 100L68 50'] }),
  x: letter({ at: [92, -122], strokes: ['M2 50L42 100', 'M42 50L2 100'] }),
  y: letter({ ...TALL, at: [120, -86], strokes: ['M0 50L23 98', 'M46 50L0 146'] }),
  z: letter({ at: [92, -122], strokes: ['M2 50H42L2 100H42'] }),
  q: letter({ ...TALL, at: [115, -86], strokes: ['M49 64A25 25 0 1 0 49 86L50 80V50', 'M50 50V146'] }),
})

/** Where a stroke starts, in `view` units: the numbered dot sits there. */
export function strokeStart(shape, stroke) {
  const [, x, y] = /^M(-?[\d.]+) (-?[\d.]+)/.exec(stroke)
  return [Number(x) * shape.scale + shape.at[0], Number(y) * shape.scale + shape.at[1]]
}

/** The two dotted writing lines, in `view` units: small-letter height and base. */
export function writingLines(shape) {
  return shape.lines || [XHEIGHT, BASELINE].map((y) => y * shape.scale + shape.at[1])
}
