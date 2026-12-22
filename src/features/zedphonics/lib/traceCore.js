/**
 * Tracing a letter with a guide, as pure state.
 *
 * The child's finger drags the mark along the letter's own strokes, in the order
 * of their numbers. The mark sits on the stroke, never where the finger is, so
 * it cannot leave the letter; and it moves only while a finger that is on the
 * letter moves on, so the letter never traces itself.
 *
 * `stroke` is the stroke being traced and `at` how far along it the mark is, in
 * `view` units. Lifting the finger keeps both.
 */
export const freshTrace = () => ({ stroke: 0, at: 0, begun: false, on: false, done: false })

// How far ahead of the mark a finger is looked for. Short, so nobody skips from
// one side of a round letter to the other.
const REACH = 40
const STEP = 6
const NEAR_END = 8

/** The points of an SVG path that uses M L H V Q T C A, all absolute. */
export function pathPoints(d) {
  const tokens = d.match(/[A-Z]|-?[\d.]+/g)
  const out = []
  let i = 0
  let cmd = ''
  let here = [0, 0]
  let bend = null
  const n = () => Number(tokens[i++])
  const pair = () => [n(), n()]
  const curve = (at, steps) => { for (let k = 1; k <= steps; k += 1) out.push(at(k / steps)) }
  while (i < tokens.length) {
    if (/[A-Z]/.test(tokens[i])) { cmd = tokens[i]; i += 1 }
    const from = here
    if (cmd === 'Q' || cmd === 'T') {
      bend = cmd === 'Q' ? pair() : bend ? [2 * from[0] - bend[0], 2 * from[1] - bend[1]] : from
      const c = bend
      here = pair()
      const to = here
      curve((t) => [0, 1].map((a) => (1 - t) ** 2 * from[a] + 2 * t * (1 - t) * c[a] + t * t * to[a]), 24)
      continue
    }
    bend = null
    if (cmd === 'C') {
      const [a, b, to] = [pair(), pair(), pair()]
      here = to
      curve((t) => [0, 1].map((x) => (1 - t) ** 3 * from[x] + 3 * t * (1 - t) ** 2 * a[x] + 3 * t * t * (1 - t) * b[x] + t ** 3 * to[x]), 32)
    } else if (cmd === 'A') {
      const r = n()
      i += 2 // the second radius and the turn: every arc here is part of a circle
      const [large, sweep] = pair()
      here = pair()
      const half = [(here[0] - from[0]) / 2, (here[1] - from[1]) / 2]
      const h = Math.hypot(...half)
      const off = Math.sqrt(Math.max(0, r * r - h * h)) / h * (large === sweep ? -1 : 1)
      const mid = [from[0] + half[0] - half[1] * off, from[1] + half[1] + half[0] * off]
      const a0 = Math.atan2(from[1] - mid[1], from[0] - mid[0])
      let turn = Math.atan2(here[1] - mid[1], here[0] - mid[0]) - a0
      if (sweep && turn < 0) turn += 2 * Math.PI
      if (!sweep && turn > 0) turn -= 2 * Math.PI
      const far = Math.hypot(from[0] - mid[0], from[1] - mid[1])
      curve((t) => [mid[0] + far * Math.cos(a0 + turn * t), mid[1] + far * Math.sin(a0 + turn * t)], 48)
    } else {
      here = cmd === 'H' ? [n(), from[1]] : cmd === 'V' ? [from[0], n()] : pair()
      out.push(here)
    }
  }
  return out
}

/** A letter's strokes as lines the mark can run along, in `view` units. */
export function traceStrokes(shape) {
  return shape.strokes.map((d) => {
    const points = pathPoints(d).map(([x, y]) => [x * shape.scale + shape.at[0], y * shape.scale + shape.at[1]])
    const marks = [0]
    for (let i = 1; i < points.length; i += 1) marks.push(marks[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
    return { points, marks, length: marks.at(-1) }
  })
}

/** Where the mark is `at` along a stroke, and the way it goes from there in degrees. */
export function spotAt({ points, marks, length }, at) {
  const to = Math.max(0, Math.min(length, at))
  let i = marks.findIndex((m, n) => n > 0 && m > to)
  if (i < 0) i = marks.length - 1
  const [a, b] = [points[i - 1], points[i]]
  const t = (to - marks[i - 1]) / (marks[i] - marks[i - 1] || 1)
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI }
}

/** How far a finger may be from the middle of a stroke and still be on the letter. */
export const roomOf = (shape) => shape.guide / 2 + 16

/** The finger is at `[x, y]`: the mark comes along if the finger is on its way. */
function touch(state, [x, y], strokes, room) {
  if (state.done) return state
  const stroke = strokes[state.stroke]
  const last = state.begun ? Math.min(stroke.length, state.at + REACH) : 0
  let best = state.at
  let gap = Infinity
  for (let at = state.at; ; at = Math.min(last, at + 2)) {
    const p = spotAt(stroke, at)
    const d = Math.hypot(p.x - x, p.y - y)
    if (d < gap) { gap = d; best = at }
    if (at >= last) break
  }
  // A stroke begins at its number: a finger nearer to a later one starts nothing.
  const elsewhere = !state.begun && strokes.slice(state.stroke + 1).some(({ points: [[a, b]] }) => Math.hypot(a - x, b - y) < gap)
  if (gap > room || elsewhere) return state.on ? { ...state, on: false } : state
  if (best < stroke.length - NEAR_END) return { ...state, at: best, begun: true, on: true }
  // The end of a stroke: on to the next number, with or without lifting.
  const over = state.stroke === strokes.length - 1
  return over
    ? { ...state, at: stroke.length, begun: true, on: false, done: true }
    : { stroke: state.stroke + 1, at: 0, begun: false, on: true, done: false }
}

/** The finger goes from `from` to `to`. A quick finger is followed all the way. */
export function traceTo(state, from, to, strokes, room) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP))
  let next = state
  for (let i = 1; i <= steps; i += 1) {
    next = touch(next, [from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps], strokes, room)
  }
  return next
}

/** One arrow-key press: a little further along. */
export function traceStep(state, strokes) {
  if (state.done) return state
  const { length } = strokes[state.stroke]
  const p = spotAt(strokes[state.stroke], state.begun ? Math.min(length, state.at + REACH - 4) : 0)
  return { ...touch(state, [p.x, p.y], strokes, 1), on: false }
}

/** How much of the letter is traced, 0 to 100. */
export function tracedOf(state, strokes) {
  if (state.done) return 100
  const all = strokes.reduce((sum, s) => sum + s.length, 0)
  const past = strokes.slice(0, state.stroke).reduce((sum, s) => sum + s.length, 0)
  return Math.min(99, Math.round((past + state.at) / all * 100))
}
