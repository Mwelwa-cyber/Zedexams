/**
 * Zing, the orange friend: its moves in quizzes, past papers and games, and
 * what it holds. Pure (see drawnFigureCore.js). The poses are the owner's own
 * drawings.
 */
import { mean, track, turnLimb } from '../drawnFigureCore.js'

export const ZING_COLOURS = {
  a: '#ff8000', d: '#e96700', b: '#ffad24', h: '#ffc873', ink: '#33130a', brow: '#160703',
  mouth: '#5b1318', tongue: '#d9485a', teeth: '#fff', white: '#fff', pupil: '#050805',
}

// Each arm on the outline: from, to, and the point furthest out.
const LEFT = [161, 196, 178]
const RIGHT = [42, 73, 57]
// The same arm in the pose where it is held up.
const RAISED = [33, 71, 50]
// The pose whose shut eyes it cheers with, and the one whose smile it borrows.
const SHUT_EYES = 4
const SMILE = 0

const move = ({ look, brow, smile, shut, sway, hop, squash, arm, ...rest }) => ({
  ...rest,
  sway: (t) => track(sway, t),
  hop: (t) => track(hop, t),
  squash: (t) => track(squash, t),
  brow: (t) => track(brow, t),
  ...(look && { look: (t) => [track(look[0], t) * 15, track(look[1], t) * 17] }),
  ...(smile && { mouth: { pose: SMILE, at: (t) => track(smile, t) } }),
  ...(arm && { limbs: (outline, t) => turnLimb(outline, RIGHT[0], RIGHT[1], track(arm, t)) }),
  ...(shut && { shut: { pose: SHUT_EYES, at: (t) => track(shut, t) > 0.5 } }),
})

/**
 * Every move starts in the same standing pose. `holds` lists what is in the
 * picture with it, back to front:
 *   [part, where, right, down, turn, seconds it appears, size]
 */
export const ZING_ACTS = {
  /** A right answer: a crouch, a big jump and a wobble. */
  right: move({
    plan: [
      [0, 0, 0], [1, 0.1], [2, 0.22, 0.8], [3, 0.34, 0.5], [4, 0.45, 0.8], [5, 0.56, 0], [5, 0.6, 0], [6, 0.67, 1],
      [7, 0.78, 0.5], [8, 0.92, 0.6], [9, 1.01, 1], [10, 1.1, 0], [10, 1.14, 0], [11, 1.23, 0.8], [12, 1.37, 0.6],
      [13, 1.52, 0.6], [14, 1.68], [15, 1.84, 0], [15, 1.9, 0],
    ],
  }),
  /** Not this time: a kind face, and a "go again" card. */
  again: move({
    plan: [[0, 0, 0], [1, 0.24, 0.4], [1, 0.55, 0], [0, 0.85, 0], [0, 1.5, 0]],
    brow: [[0.05, 0], [0.25, 1.15], [0.7, 1.1], [1.1, 0.5], [1.5, 0.4]],
    look: [undefined, [[0.1, 0], [0.3, 0.4], [0.6, 0], [0.86, 0.9], [1, 0], [1.12, 0.8], [1.26, 0]]],
    squash: [[0, 0], [0.25, -0.02], [0.72, 0], [0.86, -0.05], [1, 0.015], [1.12, -0.045], [1.28, 0]],
    smile: [[0.4, 0], [0.7, 1], [1.5, 1]],
    holds: [['card', 'left', 104, -42, 6, 0.2, 0.98], ['fist', 'left', 4, 0, 0, 0.2, 1]],
  }),
  /** Three in a row: a hop with both eyes shut. */
  three: move({
    plan: [[0, 0, 0], [4, 0.16, 0.6], [3, 0.34, 0.3], [3, 0.5, 0.3], [4, 0.66, 0.5], [3, 0.86, 0.3], [3, 1.05, 0], [15, 1.35, 0], [15, 1.4, 0]],
    hop: [[0.2, 0], [0.4, 56], [0.6, 0]],
    squash: [[0, 0], [0.16, -0.03], [0.36, 0.05], [0.64, -0.03], [0.86, 0.03], [1.4, 0]],
    shut: [[0, 0], [0.24, 1], [0.76, 0]],
  }),
  /** Six in a row: its biggest jump. */
  six: move({
    plan: [
      [0, 0, 0], [4, 0.14, 0.9], [5, 0.28, 0], [6, 0.38, 1], [7, 0.52, 0.4], [8, 0.72, 0.5], [9, 0.84, 1], [10, 0.95, 0],
      [11, 1.1, 0.4], [11, 1.32, 0], [14, 1.52, 0], [15, 1.65, 0], [15, 1.7, 0],
    ],
    hop: [[0.34, 0], [0.6, 70], [0.88, 0]],
    squash: [[0.2, 0], [0.28, -0.06], [0.42, 0.07], [0.8, 0.02], [0.96, -0.06], [1.1, 0.02], [1.7, 0]],
  }),
  /** Ready, go: a jump, then a look down at what comes next. */
  go: move({
    plan: [
      [0, 0, 0], [4, 0.14, 0.8], [5, 0.24, 0], [6, 0.33, 1], [7, 0.45, 0.4], [8, 0.58, 0.6], [9, 0.68, 1], [10, 0.78, 0],
      [3, 1.0, 0.3], [3, 1.22, 0], [15, 1.45, 0], [15, 1.5, 0],
    ],
    look: [undefined, [[0.95, 0], [1.05, 1], [1.25, 1], [1.4, 0]]],
    squash: [[0.72, 0], [0.8, -0.05], [1, 0.03], [1.5, 0]],
  }),
  /** Stands up tall, ready to think. */
  ready: move({
    plan: [[0, 0, 0], [14, 0.3, 0.3], [15, 0.6, 0], [15, 1.5, 0]],
    squash: [[0, 0], [0.18, -0.045], [0.46, 0.085], [0.7, 0.06], [0.92, 0.035], [1.08, 0.065], [1.5, 0.055]],
    brow: [[0.1, 0], [0.4, -0.2], [1.5, -0.2]],
    look: [undefined, [[0.8, 0], [0.94, 0.8], [1.08, 0]]],
  }),
  /** Says hello: a small crouch, one arm goes up and swings, and the body goes along with it. */
  wave: {
    ...move({
      plan: [[0, 0, 0], [10, 0.2, 0.2], [11, 0.42, 0], [11, 1.75, 0], [12, 1.9, 0.6], [13, 2.05, 0.6], [14, 2.21], [15, 2.37, 0], [15, 2.42, 0]],
      sway: [[0.42, 0], [0.62, 0.035], [0.84, -0.03], [1.06, 0.035], [1.28, -0.03], [1.5, 0.03], [1.75, 0]],
      hop: [[0.24, 0], [0.42, 44], [0.6, 0]],
      squash: [[0.5, 0], [0.62, -0.035], [0.78, 0.015], [1.0, -0.015], [1.22, 0.015], [1.75, 0]],
    }),
    swing: (t) => { const u = (t - 0.42) / 1.33; return u > 0 && u < 1 ? Math.sin(u * Math.PI * 6) * 0.42 * Math.sin(Math.PI * u) ** 0.4 : 0 },
  },
  /** Hello: an arm up, waving. */
  hello: move({
    plan: [[0, 0, 0], [11, 0.3, 0], [11, 1.45, 0], [15, 1.8, 0], [15, 1.9, 0]],
    squash: [[0, 0], [0.12, -0.05], [0.32, 0.03], [1.45, 0.02], [1.9, 0]],
    arm: [[0.3, 0], [0.42, -0.28], [0.57, 0.28], [0.72, -0.28], [0.87, 0.28], [1.02, -0.28], [1.17, 0.28], [1.32, -0.1], [1.45, 0]],
  }),
  /** An exam against the clock: it shows a stopwatch and glances at it. */
  timed: move({
    plan: [[0, 0, 0], [2, 0.26, 0.5], [2, 0.95, 0], [3, 1.2, 0.3], [3, 1.4, 0], [3, 1.5, 0]],
    smile: [[0, 0], [0.2, 1], [1.0, 1], [1.25, 0.2], [1.5, 0.2]],
    look: [[[0.15, 0], [0.36, 1], [0.95, 1], [1.12, 0]], [[0.15, 0], [0.36, 0.4], [0.95, 0.4], [1.12, 0]]],
    brow: [[0.1, 0], [0.35, -0.25], [1, -0.25], [1.3, -0.1]],
    sway: [[0.2, 0], [0.45, 0.03], [0.95, 0.03], [1.2, 0]],
    holds: [['watch', 'body', 250, 0.5, 8, 0.2, 1.05]],
  }),
  /**
   * Someone is about to leave: a shiver, then a sad little face. From
   * `loopFrom` it goes round again, looking down and up, until they choose.
   */
  sad: move({
    plan: [[0, 0, 0], [0, 6, 0]],
    loopFrom: 1.2,
    sway: [[0, 0], [0.05, 0.035], [0.11, -0.035], [0.17, 0.03], [0.23, -0.026], [0.3, 0.018], [0.38, -0.01], [0.5, 0], [6, 0]],
    squash: [[0.3, 0], [0.75, -0.075], [1.2, -0.06], [2.2, -0.045], [3.2, -0.06], [4.2, -0.045], [5, -0.08], [6, -0.06]],
    brow: [[0.05, 0], [0.45, 1.5], [6, 1.5]],
    mouth: downturned([[0.1, 0], [0.45, 1], [6, 1]]),
    limbs: drooping([[0.2, 0], [0.8, 0.62], [1.2, 0.55], [2.4, 0.5], [3.6, 0.58], [5, 0.62], [6, 0.55]]),
    look: [
      [[0, 0], [1.2, -0.5], [2.1, -0.5], [2.4, 0], [3.9, 0], [4.3, 0.5], [5.4, 0.5], [6, -0.5]],
      [[0.3, 0], [0.7, 1.3], [2.1, 1.3], [2.4, -0.35], [3.9, -0.35], [4.3, 1.3], [6, 1.3]],
    ],
    shut: [[0, 0], [2.18, 0], [2.24, 1], [2.32, 1], [2.38, 0], [4.0, 0], [4.06, 1], [4.14, 1], [4.2, 0]],
  }),
  /** They stay: straight from the sad face into its happiest jump. */
  glad: move({
    plan: [[0, 0, 0], [4, 0.2, 0.9], [5, 0.34, 0], [6, 0.44, 1], [7, 0.56, 0.4], [8, 0.74, 0.5], [9, 0.86, 1], [10, 0.96, 0], [3, 1.16, 0.3], [3, 1.6, 0], [15, 1.85, 0], [15, 1.9, 0]],
    hop: [[0.4, 0], [0.63, 60], [0.9, 0]],
    squash: [[0, -0.06], [0.2, 0], [0.34, -0.06], [0.48, 0.07], [0.8, 0.02], [0.97, -0.06], [1.1, 0.02], [1.9, 0]],
    brow: [[0, 1.5], [0.2, 0]],
    mouth: downturned([[0, 1], [0.14, 0]]),
    limbs: drooping([[0, 0.55], [0.3, 0]]),
  }),
  /** They go: a friendly wave, and no sad face after them. */
  bye: move({
    plan: [[0, 0, 0], [11, 0.3, 0], [11, 1.15, 0], [15, 1.5, 0], [15, 1.6, 0]],
    squash: [[0, -0.06], [0.3, 0.02], [1.6, 0]],
    brow: [[0, 1.5], [0.25, 0]],
    mouth: downturned([[0, 1], [0.2, 0]]),
    limbs: drooping([[0, 0.55], [0.35, 0]], [[0.3, 0], [0.42, -0.28], [0.57, 0.28], [0.72, -0.28], [0.87, 0.28], [1.02, -0.1], [1.15, 0]]),
  }),
}

/** The smile's own mouth, upside down. */
function downturned(keys) {
  return { pose: SMILE, down: true, at: (t) => track(keys, t) }
}

/** The two feelers hang, by an angle; with `wave`, the right arm waves too. */
function drooping(hang, wave) {
  // They are the last 36 + 10 + 36 points of the outline.
  const FEELERS = 82
  return (outline, t) => {
    const from = outline.length - FEELERS
    const by = track(hang, t)
    turnLimb(outline, from, from + 35, -by)
    turnLimb(outline, from + 46, from + 81, by)
    if (wave) turnLimb(outline, RIGHT[0], RIGHT[1], track(wave, t))
  }
}

const round = (v) => Math.round(v * 10) / 10
// From its eyes down to its middle.
const BODY = 285
const DEGREES = 180 / Math.PI

/** Where each thing it holds is at time t, as SVG transforms, in the order of `holds`. */
export function heldAt(act, pose, t) {
  const { outline, features } = pose
  const l = mean(features.eL.o)
  const r = mean(features.eR.o)
  const turn = Math.atan2(r[1] - l[1], r[0] - l[0]) + 0.04
  const face = mean([l, r])
  const spot = {
    body: (x, y) => {
      const down = (1 - y) * BODY
      return [face[0] + Math.cos(turn) * x - Math.sin(turn) * down, face[1] + Math.sin(turn) * x + Math.cos(turn) * down]
    },
    hand: ([from, to, tip]) => {
      const shoulder = mean([outline[from], outline[to]])
      return [0, 1].map((z) => shoulder[z] + (outline[tip][z] - shoulder[z]) * 0.74)
    },
  }
  return (act.holds ?? []).map(([, where, x, y, angle, from, size]) => {
    let at
    if (where === 'body') at = spot.body(x, y)
    else { const hand = spot.hand(where === 'left' ? LEFT : RIGHT); at = [hand[0] + x, hand[1] + y] }
    const by = angle + turn * DEGREES * (where === 'body' ? 1 : 0.5)
    const grown = track([[from, 0], [from + 0.12, 1.14], [from + 0.2, 1]], t) * size
    return `translate(${round(at[0])} ${round(at[1])}) rotate(${round(by)}) scale(${Math.round(grown * 1000) / 1000})`
  })
}

/** Its shadow on the ground, smaller while it is in the air. */
export function shadowOf({ shadow: [left, right, ground], up }) {
  return { cx: round((left + right) / 2), cy: round(ground - 22), rx: round(Math.max(0, ((right - left) / 2) * (1 - up / 420))), ry: 22 }
}

/**
 * Swings the raised arm about its shoulder, in the finished picture: the outline and the
 * colours in it turn together, more and more from the shoulder to the hand.
 */
export function swingArm(shapes, { outline }, angle) {
  if (!angle) return shapes
  const [from, to, tip] = RAISED
  const root = mean([outline[from], outline[to]])
  const long = Math.hypot(outline[tip][0] - root[0], outline[tip][1] - root[1])
  const ux = (outline[tip][0] - root[0]) / long
  const uy = (outline[tip][1] - root[1]) / long
  const ease = (v) => { const u = Math.min(1, Math.max(0, v)); return u * u * (3 - 2 * u) }
  const turned = (_, a, b) => {
    const x = a - root[0]
    const y = b - root[1]
    const along = (x * ux + y * uy) / long
    const across = Math.abs(y * ux - x * uy) / long
    const by = angle * ease((along - 0.3) / 0.45) * (1 - ease((across - 1.1) / 0.25))
    return `${round(root[0] + x * Math.cos(by) - y * Math.sin(by))} ${round(root[1] + x * Math.sin(by) + y * Math.cos(by))}`
  }
  const out = { ...shapes }
  for (const part of ['ink', 'a', 'd', 'b', 'h']) out[part] = shapes[part].replace(/(-?[\d.]+) (-?[\d.]+)/g, turned)
  return out
}
