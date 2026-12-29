/**
 * Blop's walk to its place, for when a tablet is turned and that place moves.
 * Pure: a time in, the outline of every part out. The drawings have no pose
 * with a leg in the air, so it walks in the parts Puff is drawn with
 * (puff/puffFigureCore.js), in Blop's own proportions and colours.
 *
 * The steps are planned along the table first: a foot stays where it lands
 * until it is lifted again, and the body, arms, feelers and bag follow the
 * feet. Distances are in the units of the 940 wide picture. It always walks to
 * the left, which is where Blop's place on the table is.
 */
import { puffLayers, puffShapes } from '../puff/puffFigureCore.js'

const STEP = 128
const FIRST_STEP_AT = 0.26
const STEP_TIME = 0.255
const STEP_EVERY = 0.245
// How long it stands and smiles once both feet are down.
const STAND = 0.62
const WAY = -1

const BUILD = {
  eyes: 0.9, tips: 0.8, arms: [288, 640], stalkR: 552, belly: [478, 690, 118, 64], bellyFollows: 0.3,
  trunk: (x, y) => [456 + (x - 456) * 0.915, y > 600 ? y - (y - 600) * 0.15 : y],
}
const STANDING = {
  top: 205, lean: 0, rot: 0, lx: 352, ly: 160, rx: 588, ry: 166, elx: 356, ely: 412, erx: 578, ery: 414,
  plx: 384, ply: 418, prx: 548, pry: 418, br: 0, nar: 0, mx: 466, my: 532, mw: 52, mu: 44, ml: 46, op: 0,
  ax: 214, ay: 690, bxx: 716, byy: 692,
  hx: 0, hy: 0, U0: 0, fin: 0, fa: 0, bx: 0, by: 0, cr: 0, tx: 0, ty0: 0, an: 0, hop: 0,
}
const LEGS = [['legL', 372], ['legR', 550]]
const GROUND = 872
const HIP = 710
const BAG_AT = [368, 678]
const STRAP = [[752, 505], [690, 600], [520, 690], BAG_AT]

const between = (u) => Math.max(0, Math.min(1, u))
const ease = (v) => { const u = between(v); return u * u * (3 - 2 * u) }
const mix = (a, b, u) => a + (b - a) * u
const round = (v) => Math.round(v * 10) / 10
const arch = (u) => (u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0)

/** Which foot moves when, and from where to where. The leading foot goes first and both end at `far`. */
export function planSteps(far) {
  const count = Math.max(2, Math.round(far / STEP))
  const at = [0, 0]
  const steps = []
  for (let i = 0; i <= count; i++) {
    const foot = i % 2
    if (at[foot] >= far) break
    const to = Math.min(far, ((i + 1) * far) / count)
    steps.push({ foot, start: FIRST_STEP_AT + i * STEP_EVERY, from: at[foot], to })
    at[foot] = to
  }
  return steps
}

/** @param {number} far  how far to the right of its place Blop sets off */
export function planWalk(far) {
  const steps = planSteps(far)
  const arrives = steps[steps.length - 1].start + STEP_TIME

  /** How far a foot has come, how high it is, and how far through its step (-1 on the ground). */
  const footAt = (foot, t) => {
    const out = { x: 0, lift: 0, u: -1 }
    for (const step of steps) {
      if (step.foot !== foot || t < step.start) continue
      const u = (t - step.start) / STEP_TIME
      if (u >= 1) { Object.assign(out, { x: step.to, lift: 0, u: -1 }); continue }
      Object.assign(out, { x: mix(step.from, step.to, ease(u)), lift: Math.sin(Math.PI * Math.min(1, u * 1.04)), u })
    }
    return out
  }
  /** The body glides between the feet. */
  const bodyAt = (t) => {
    let sum = 0
    for (let k = -4; k <= 4; k++) sum += (footAt(0, t + k * 0.04).x + footAt(1, t + k * 0.04).x) / 2
    return sum / 9
  }
  // Weight over the foot that stands (+ is right), and the rise in each step.
  const weight = (t) => steps.reduce((sum, s) => sum + (s.foot ? -1 : 1) * arch((t - s.start + 0.05) / (STEP_TIME + 0.1)), 0)
  const rise = (t) => steps.reduce((sum, s) => sum + arch((t - s.start) / STEP_EVERY), 0)
  const walking = (t) => ease((t - 0.06) / 0.22) * (1 - ease((t - arrives + 0.02) / 0.3))
  const late = (of, t, lag) => (of(t - lag) + of(t - lag - 0.04) + of(t - lag + 0.04)) / 3
  const settle = (t) => { const s = t - arrives; return s < 0 ? 0 : Math.exp(-s * 6) * Math.sin(s * 15) }

  const placeAt = (t) => {
    const g = walking(t)
    const side = weight(t)
    const lateSide = late(weight, t, 0.07)
    const lateRise = late(rise, t, 0.06)
    const crouch = Math.sin(Math.PI * between(t / FIRST_STEP_AT)) * 0.8
    const s = settle(t)
    // Looks where it is going, then at the child.
    const look = ease(t / 0.2) * (1 - ease((t - arrives - 0.1) / 0.26))
    const hello = ease((t - arrives - 0.16) / 0.3)
    const faceX = WAY * 28 * look
    const faceY = 4 * g + 10 * crouch + 8 * s
    const lookX = faceX + WAY * 26 * look
    const lookY = faceY + 6 * look
    const feelerX = WAY * -20 * g - lateSide * 15 + WAY * 16 * s
    const feelerY = 16 * crouch - 12 * lateRise * g + 8 * g + 14 * s
    const swing = lateSide * 44
    const armY = -26 * g - Math.abs(swing) * 0.5 + 10 * s
    const p = STANDING
    return {
      ...p,
      top: 205 + 16 * crouch - 10 * rise(t) * g + 7 * g + 12 * s,
      lean: WAY * (9 * g - 6 * crouch) + side * 5,
      rot: side * 5.2 + WAY * 2 * g,
      elx: p.elx + faceX, erx: p.erx + faceX, mx: p.mx + faceX,
      ely: p.ely + faceY, ery: p.ery + faceY, my: p.my + faceY,
      plx: p.plx + lookX, prx: p.prx + lookX, ply: p.ply + lookY, pry: p.pry + lookY,
      mw: mix(p.mw, 60, 0.6 * g + hello), mu: mix(p.mu, 16, Math.max(0.75 * g, hello)),
      ml: mix(p.ml, 90, Math.max(0.6 * g, hello)), op: Math.max(0.75 * g, hello),
      br: 6 * g + 32 * hello * (1 - hello) + 4 * hello,
      lx: p.lx + feelerX, rx: p.rx + feelerX, ly: p.ly + feelerY, ry: p.ry + feelerY,
      ax: p.ax - swing - 8 * g, bxx: p.bxx - swing + 8 * g, ay: p.ay + armY, byy: p.byy + armY,
    }
  }

  const act = { has: ['arms'], blink: arrives + 0.5, build: BUILD, placeAt }

  /** Every outline at time t: puffShapes, with feet that stay on the table, the strap and the bag. */
  const shapes = (t) => {
    const out = puffShapes(act, t)
    const p = placeAt(t)
    const moveX = weight(t) * 13
    const moveY = -7 * rise(t) * walking(t)
    const turn = (p.rot * Math.PI) / 180
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    // The whole figure is turned and moved below; a foot is placed as if it were not.
    const onTable = (x, y) => {
      const a = x - moveX - 450
      const b = y - moveY - 880
      return `${round(450 + a * cos + b * sin)} ${round(880 - a * sin + b * cos)}`
    }
    LEGS.forEach(([leg, hip], foot) => {
      const { x, lift, u } = footAt(foot, t)
      const footX = hip + WAY * (x - bodyAt(t))
      const footY = GROUND - 6 - lift * 46
      let tilt = 0
      if (u >= 0) tilt = -WAY * (u < 0.55 ? -Math.sin((u / 0.55) * Math.PI) * 0.3 : Math.sin(((u - 0.55) / 0.45) * Math.PI) * 0.24)
      const at = (fx, fy) => onTable(
        footX + WAY * 12 * walking(t) * (fy > -30 ? 1 : 0.3) + fx * Math.cos(tilt) - fy * Math.sin(tilt),
        footY + fx * Math.sin(tilt) + fy * Math.cos(tilt),
      )
      out[leg] = `M${hip - 66} ${HIP}C${hip - 66} 760 ${at(-66, -95)} ${at(-67, -52)}C${at(-68, -12)} ${at(-40, 4)} ${at(0, 5)}`
        + `C${at(42, 4)} ${at(70, -12)} ${at(69, -52)}C${at(68, -95)} ${hip + 66} 760 ${hip + 66} ${HIP}Z`
      out[`${leg}Shade`] = `M${hip - 64} 735Q${hip} 779 ${hip + 64} 749Q${at(66, -90)} ${at(62, -44)}Q${at(0, -30)} ${at(-60, -54)}Q${at(-66, -90)} ${hip - 64} 735Z`
    })
    const onBody = ([x0, y0]) => {
      const [x, y] = BUILD.trunk(x0, y0)
      const h = Math.max(0, (820 - y0) / 607)
      return [x + p.lean * h, y + (p.top - 205) * Math.min(1, h)]
    }
    const point = (q) => onBody(q).map(round).join(' ')
    const [bagX, bagY] = onBody(BAG_AT)
    out.strap = `M${point(STRAP[0])}C${STRAP.slice(1).map(point).join(' ')}`
    out.bag = `translate(${round(bagX)} ${round(bagY - 6)}) rotate(${round(4 - p.rot * 1.1 - p.lean * 0.5)})`
    out.whole = `translate(${round(moveX)} ${round(moveY)}) rotate(${Math.round(p.rot * 100) / 100} 450 880)`
    return out
  }

  return { steps, arrives, length: arrives + STAND, footAt, shapes, leftToGo: (t) => 1 - bodyAt(t) / far }
}

const widths = (layer) => {
  if (/^stalk/.test(layer.shape)) return Math.round(layer.width * 0.82)
  if (/^arm[LR]$/.test(layer.shape)) return Math.round(layer.width * 1.16)
  return layer.width
}
/** What to paint, back to front. The strap goes under the eyes; the bag goes on top. */
export function walkLayers({ a, d, b, h, ...rest }) {
  const layers = puffLayers({ has: ['arms'] }, { ...rest, main: a, deep: d, belly: b, light: h })
    .filter(({ shape }) => shape !== 'knuckles')
    .map((layer) => ({ ...layer, width: widths(layer) }))
  const eyes = layers.findIndex(({ shape }) => shape === 'eyeL')
  return [layers.slice(0, eyes), layers.slice(eyes)]
}
