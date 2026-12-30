/**
 * Puff acts verbs out with its whole body: jump, run, dance, write, cry.
 * Same parts, colours and lines as its other acts (puffFigureCore.js). Each verb
 * is a rhythm worked out from the time, so it can go on for as long as it is needed.
 * Numbers only, no DOM.
 */
import { PUFF_ACTS, PLACES } from './puffActsCore.js'
import { PUFF_COLOURS as C, puffLayers, puffShapes, PROPS } from './puffFigureCore.js'

const TURN = Math.PI * 2
const { sin, cos, max, min, abs, round, PI } = Math
const mix = (a, b, u) => a + (b - a) * u
const hold = (u) => max(0, min(1, u))
const ease = (u) => { const v = hold(u); return v * v * (3 - 2 * v) }
const n = (v) => round(v * 10) / 10
const at = (x, y) => `${n(x)} ${n(y)}`
const line = (points) => (points.length ? `M${points.map(([x, y]) => at(x, y)).join('L')}` : '')
const ball = (x, y, r, ry = r) => (r > 1 ? `M${at(x - r, y)}A${n(r)} ${n(ry)} 0 1 0 ${at(x + r, y)}A${n(r)} ${n(ry)} 0 1 0 ${at(x - r, y)}Z` : '')

const rest = PUFF_ACTS.done.keys[0][2]
const glad = { mx: 492, my: 520, mw: 62, mu: 16, ml: 96, op: 1 }
/** The face turned and moved: x to the side, y down, and the eyes further that way. */
const face = (x, y, lookX = 0, lookY = 0) => ({
  elx: rest.elx + x, erx: rest.erx + x, plx: rest.plx + x + lookX, prx: rest.prx + x + lookX,
  ely: rest.ely + y, ery: rest.ery + y, ply: rest.ply + y + lookY, pry: rest.pry + y + lookY,
})

/** A leg from its hip to a foot that can be anywhere, turned by `turn`. */
const HIPS = { L: [340, 750], R: [547, 750] }
const FEET = { L: [340, 884], R: [547, 884] }
function leg(out, side, foot, turn) {
  const [hx, hy] = HIPS[side]
  const f = (x, y) => [foot[0] + x * cos(turn) - y * sin(turn), foot[1] + x * sin(turn) + y * cos(turn)]
  const p = (x, y) => at(...f(x, y))
  const between = (x, u) => at(mix(hx + x, f(x, -40)[0], u), mix(hy, f(x, -40)[1], u))
  out[`leg${side}`] = `M${at(hx - 85, hy)}L${p(-84, -60)}Q${p(-82, 0)} ${p(-8, 0)}Q${p(82, 0)} ${p(84, -60)}L${at(hx + 85, hy)}Z`
  out[`leg${side}Shade`] = `M${between(-76, 0.24)}L${between(76, 0.24)}L${between(76, 0.72)}Q${between(0, 0.95)} ${between(-76, 0.6)}Z`
}

const drop = (x, y, r, turn) => {
  const p = (a, b) => at(x + a * cos(turn) - b * sin(turn), y + a * sin(turn) + b * cos(turn))
  return `M${p(0, -r * 1.7)}C${p(r * 0.5, -r * 0.8)} ${p(r, -r * 0.3)} ${p(r, r * 0.2)}C${p(r, r * 1.3)} ${p(-r, r * 1.3)} ${p(-r, r * 0.2)}C${p(-r, -r * 0.3)} ${p(-r * 0.5, -r * 0.8)} ${p(0, -r * 1.7)}Z`
}

/* What each verb adds to Puff: painted on the ground behind it, and in the air in front of it. */
const CLOUD = [{ shape: 'dust', fill: '#ffffff', stroke: '#b9a3d6', width: 9 }]
const NOTE = (shape, colour) => ({ shape, fill: colour, stroke: C.ink, width: 9 })
const PAPER = `<g stroke="${C.ink}" stroke-width="14" stroke-linejoin="round"><path d="M444 604H796Q812 604 812 620V836Q812 852 796 852H444Q428 852 428 836V620Q428 604 444 604Z" fill="#fff"/></g><g stroke="#bcd6f2" stroke-width="6" stroke-linecap="round"><path d="M456 688H784M456 750H784M456 812H784"/></g><path d="M482 612V844" stroke="#f3a3b4" stroke-width="5"/>`
const FAR_HAND = PROPS.card.slice(PROPS.card.indexOf('<g transform="rotate(-31 735 757)">'))

const LINES = [688, 750, 812]
const [FROM, TO] = [510, 744]
/** The writing on the paper: small loops, along three lines. */
const stroke = (i, u) => {
  const w = i === 2 ? u * 0.6 : u
  return [mix(FROM, TO, w) + 9 * sin(w * 46), LINES[i] - 15 + 19 * cos(w * 46) * (0.72 + 0.28 * sin(w * 17 + i * 2))]
}

/** Up and down once: how far it crouches (0 to 1), how high it is (0 to 1), and which way it is going. */
function bounce(u) {
  const a = (u - 0.24) / 0.5
  const air = a > 0 && a < 1
  return {
    crouch: u < 0.24 ? sin((u / 0.24) * PI) ** 1.2 : u > 0.74 ? sin(((u - 0.74) / 0.26) * PI) ** 0.9 * 0.8 : 0,
    up: air ? 4 * a * (1 - a) : 0,
    going: air ? 1 - 2 * a : 0,
    air,
    landed: u > 0.74 ? (u - 0.74) / 0.26 : 0,
  }
}

const VERBS = {
  jump: {
    has: ['arms'], ground: CLOUD, air: [],
    at(t, out) {
      const u = (t / 1.12) % 1
      const { crouch, up, going, air, landed } = bounce(u)
      const reach = ease(up * 1.8)
      out.hop = 235 * up
      out.dip = 58 * crouch
      out.turn = 3 * sin((t / 1.12) * PI) * up
      const tuck = 34 * up
      leg(out, 'L', [322 - 26 * reach, 884 - out.dip - tuck], 0.3 * reach)
      leg(out, 'R', [565 + 26 * reach, 884 - out.dip - tuck], -0.3 * reach)
      if (landed) for (const way of [-1, 1]) for (const [far, size] of [[1, 34], [0.72, 24]]) out.dust += ball(450 + way * (190 + 190 * landed * far), 872 - 46 * landed * size / 34, size * sin(landed * PI))
      return {
        ...rest, ...face(0, 20 * crouch - 26 * reach, 0, -16 * reach + 10 * crouch), ...glad,
        my: 520 + 22 * crouch - 26 * reach, ml: mix(58, 116, reach), op: mix(0.75, 1, reach), mw: mix(56, 66, reach),
        top: 205 + 34 * crouch - 30 * reach + (air ? 8 * abs(going) : 0), br: 26 * reach,
        ax: mix(186, 104, reach) - 30 * crouch, ay: mix(672, 356, reach) + 50 * crouch,
        bxx: mix(752, 834, reach) + 30 * crouch, byy: mix(676, 360, reach) + 50 * crouch,
        lx: 339 - 26 * going + 14 * crouch, ly: 114 + 58 * going + 34 * crouch - 10 * reach,
        rx: 641 + 26 * going - 14 * crouch, ry: 133 + 58 * going + 34 * crouch - 10 * reach,
      }
    },
  },

  run: {
    has: ['arms'],
    ground: [{ shape: 'ways', fill: 'none', stroke: '#b9a3d6', width: 15 }, ...CLOUD], air: [{ shape: 'wind', fill: 'none', stroke: '#b9a3d6', width: 13 }],
    at(t, out) {
      const f = (t * 2.35 * TURN) % TURN
      const step = (g) => [cos(g), sin(g)]
      const [la, lu] = step(f)
      const [ra, ru] = step(f + PI)
      out.hop = 44 + 30 * abs(sin(f + 0.5))
      out.turn = 9 + 1.5 * sin(2 * f)
      out.shift = 40 + 46 * sin(t * 1.9)
      const floor = 872 + out.hop
      leg(out, 'L', [392 + 205 * la, floor - 128 * max(0, -lu) ** 0.8 - 26 * abs(la)], -0.62 * la + 0.5 * max(0, -lu))
      leg(out, 'R', [500 + 205 * ra, floor - 128 * max(0, -ru) ** 0.8 - 26 * abs(ra)], -0.62 * ra + 0.5 * max(0, -ru))
      // The ground goes by.
      const by = (t * 1150) % 330
      for (let x = -640; x < 1500; x += 330) out.ways += `M${at(x - by + 330, 908)}H${n(x - by + 330 + 130)}`
      for (let i = 0; i < 3; i++) {
        const u = (t * 2.35 * 2 + i) % 3 / 3
        out.dust += ball(280 - 430 * u, 866 - 60 * u, 44 * sin(u * PI) ** 0.7)
        const w = (t * 1.7 + i / 3) % 1
        const long = 150 * sin(w * PI)
        if (long > 12) out.wind += `M${at(150 - 330 * w - long / 2, 300 + i * 150)}H${n(150 - 330 * w + long / 2)}`
      }
      return {
        ...rest, ...face(46, 6 + 8 * sin(2 * f), 22, 0), ...glad, mx: 546, my: 526 + 8 * sin(2 * f), mw: 56, ml: 84, lean: 46, nar: 0.35,
        top: 200 + 12 * sin(2 * f + 0.8),
        ax: 176 + 104 * la, ay: 640 + 30 * lu - 60 * max(0, -la),
        bxx: 790 - 74 * la, byy: 590 + 118 * la - 24 * lu,
        lx: 236 + 14 * sin(2 * f), ly: 150 + 26 * sin(2 * f + 1), rx: 532 + 14 * sin(2 * f + 0.5), ry: 118 + 26 * sin(2 * f + 1.5),
      }
    },
  },

  dance: {
    has: ['arms'], ground: [],
    air: [NOTE('noteA', '#ff9f43'), NOTE('noteB', '#2aa5b8'), NOTE('noteC', '#ff6f9c')],
    at(t, out) {
      const beat = t / 0.96
      const s = sin(beat * TURN)
      const side = s * (1.35 - 0.35 * s * s) // stays a moment on each side
      const dip = 0.5 - 0.5 * cos(beat * 2 * TURN)
      const both = ease(sin(beat * TURN / 4) * 3 - 1.9) // now and then both hands go up
      out.hop = 26 * (1 - dip) + 34 * both * (1 - dip)
      out.dip = 22 * dip
      out.turn = 8.5 * side
      out.shift = 46 * side
      const lift = (v) => 70 * max(0, v) ** 1.3
      leg(out, 'L', [330 - 54 * max(0, side), 884 - out.dip - lift(side)], 0.5 * max(0, side))
      leg(out, 'R', [557 + 54 * max(0, -side), 884 - out.dip - lift(-side)], -0.5 * max(0, -side))
      out.shut = beat % 4 > 1 && beat % 4 < 3
      ;[['noteA', 60, 0, 1], ['noteB', 900, 0.36, -1], ['noteC', 30, 0.7, 1]].forEach(([name, x0, from, way]) => {
        const u = (t * 0.62 + from) % 1
        const size = 1.15 * ease(u * 6) * ease((1 - u) * 5)
        const x = x0 + way * 34 * sin(u * 9)
        const y = 520 - 520 * u
        if (size > 0.05) out[name] = `${ball(x, y, 34 * size, 26 * size)}M${at(x + 24 * size, y - 6 * size)}L${at(x + 24 * size, y - 122 * size)}L${at(x + 78 * size, y - 98 * size)}L${at(x + 76 * size, y - 64 * size)}L${at(x + 40 * size, y - 84 * size)}L${at(x + 40 * size, y)}Z`
      })
      const armUp = (v) => ease(0.5 + 0.62 * v)
      const l = max(armUp(side), both)
      const r = max(armUp(-side), both)
      return {
        ...rest, ...face(12 * side, 10 * dip, 16 * side, 0), ...glad, mx: 492 + 12 * side, my: 518 + 10 * dip, ml: 100, br: 14,
        lean: 16 * side, top: 200 + 22 * dip,
        ax: mix(120, 92, l) + 40 * sin(l * PI), ay: mix(700, 372, l), bxx: mix(816, 848, r) - 40 * sin(r * PI), byy: mix(704, 376, r),
        lx: 339 - 62 * sin(beat * TURN - 0.9), ly: 112 + 26 * dip, rx: 641 - 62 * sin(beat * TURN - 0.9), ry: 130 + 26 * dip,
      }
    },
  },

  write: {
    has: ['book', 'pencil'], ground: [], air: [],
    at(t, out) {
      const u = t % 3.6
      const each = 0.92
      const i = min(2, Math.floor(u / each))
      const done = u >= 3 * each
      const v = done ? 1 : hold(((u - i * each) / each) * 1.16)
      // Back to the start of the next line, or up from the paper when it has finished.
      const back = !done && i < 2 ? ease((u - i * each) / each * 7.2 - 6.2) : 0
      const [x0, y0] = stroke(i, v)
      const [x1, y1] = i < 2 ? stroke(i + 1, 0) : [x0, y0]
      const proud = done ? sin(hold((u - 3 * each) / (3.6 - 3 * each)) * PI) ** 0.6 : 0
      const x = mix(x0, x1, back) - 120 * proud
      const y = mix(y0, y1, back) - 30 * sin(back * PI) - 10 * proud
      const page = []
      const fade = done && u > 3.45 ? 0 : 1
      for (let k = 0; k <= (fade ? i : -1); k++) {
        const to = k < i ? 1 : v
        const row = []
        for (let q = 0; q <= to * 60; q++) row.push(stroke(k, q / 60))
        page.push(line(row))
      }
      out.ink = page.join('')
      const along = (x - 600) / 100
      out.turn = 2.2 * along * (1 - proud)
      out.hop = 16 * proud
      leg(out, 'L', FEET.L.map((c, k) => c + k * out.hop * 0.4), 0)
      leg(out, 'R', FEET.R.map((c, k) => c + k * out.hop * 0.4), 0)
      const down = 1 - proud
      const f = face(20 + 14 * along, 26 * down - 8, (22 + 16 * along) * down, 52 * down)
      return {
        ...rest, ...f, mx: 506 + 12 * along, my: mix(524, 548, down), mw: mix(60, 34, down), mu: mix(16, 26, down), ml: mix(92, 30, down), op: proud,
        br: mix(20, 4, down), nar: 0.5 * down, top: 208 + 8 * down + 4 * sin(t * 9) * down, lean: 6 + 8 * along,
        tx: x, ty0: y, an: 52 - 6 * along, hx: x - 122, hy: y - 44, U0: 1, bx: 52, by: 16,
        lx: 339 + 14 * along + 7 * sin(t * 9), rx: 645 + 14 * along + 7 * sin(t * 9 + 1), ly: 114 + 10 * down + 6 * sin(t * 18), ry: 134 + 10 * down + 6 * sin(t * 18 + 1),
      }
    },
  },

  cry: {
    has: [], wails: true,
    ground: [{ shape: 'pool', fill: '#8fd3ff', stroke: '#2f7fc1', width: 9 }],
    air: [{ shape: 'tears', fill: '#6cc6ff', stroke: '#1f6fb0', width: 9 }],
    at(t, out, come) {
      const sob = sin(t * 2.1 * TURN)
      const heave = max(0, sin(t * 0.72 * TURN)) // a deep breath between the sobs
      out.turn = 4 * sin(t * 0.72 * TURN) + 1.2 * sob
      out.dip = 16 + 10 * sob
      leg(out, 'L', [350, 884 - out.dip], 0.1)
      leg(out, 'R', [537, 884 - out.dip], -0.1)
      const wet = ease(t / 3)
      out.pool = ball(450, 890, 330 * wet, 30 * wet)
      for (const way of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const u = (t * 1.25 + i / 4 + (way > 0 ? 0.12 : 0)) % 1
          const x = 492 + way * (205 + 330 * u + 20 * i)
          const y = 400 - 250 * u + 760 * u * u + 14 * i
          if (y < 880) out.tears += drop(x, y, (27 + 6 * (i % 2)) * come * min(1, u * 8), way * mix(1.1, -0.1, u) * -1)
        }
      }
      const rub = t * 2.1 * TURN
      out.fists = [[300 + 16 * cos(rub), 494 + 22 * sin(rub) - 14 * heave], [694 - 16 * cos(rub + 0.7), 498 + 22 * sin(rub + 0.7) - 14 * heave]]
      return {
        ...rest, ...face(0, 6 + 8 * sob, 0, 0), mx: 496, my: 546 + 8 * sob, mw: 74, mu: 16, ml: 70, op: 1,
        top: 222 + 15 * sob - 30 * heave, lean: 4 * sob,
        lx: 212 + 9 * sob, ly: 214 + 18 * sob - 20 * heave, rx: 742 - 9 * sob, ry: 226 + 18 * sob - 20 * heave,
      }
    },
  },
}

/** Points down at one of the words under the stage: at its left, its middle, or (seen in a mirror) its right. */
const points = (angle, far, mirror) => ({
  has: ['arms', 'pointer'], ground: [], air: [], mirror,
  at(t, out) {
    const tap = max(0, sin(t * 1.5 * TURN)) ** 2
    out.turn = -7 - 3 * tap
    out.dip = 8 * tap
    leg(out, 'L', [340, 884 - out.dip], 0)
    leg(out, 'R', [547, 884 - out.dip], 0)
    const down = sin(t * 0.75 * TURN) > -0.3 ? 1 : 0.2 // now at the word, now at the child
    return {
      ...rest, ...face(-22 * down, 20 * down, -20 * down, 34 * down), mw: 52, mu: 30, ml: 60, op: 0.7, lean: -14, br: 10,
      ax: far - 10 * tap, ay: 700 + 26 * tap, fin: 1.15, fa: angle, lx: 318 - 8 * tap, rx: 620 - 8 * tap, ly: 118 + 12 * tap, ry: 137 + 12 * tap,
    }
  },
})
/** Stands and breathes. */
VERBS.stand = { has: ['arms'], ground: [], air: [], at(t, out) {
  leg(out, 'L', FEET.L, 0)
  leg(out, 'R', FEET.R, 0)
  const b = sin(t * 0.42 * TURN)
  return { ...rest, top: 205 + 4 * b, ly: 114 + 6 * b, ry: 133 + 6 * b, ay: 690 + 5 * b, byy: 694 + 5 * b }
} }
/** Says hello with all of itself: a crouch, a hop, then it rocks from foot to foot while its arm swings from the elbow. */
VERBS.wave = { has: ['arms'], ground: [], air: [], at(t, out) {
  const crouch = sin(hold(t / 0.24) * PI)
  const jump = sin(hold((t - 0.2) / 0.42) * PI)
  const land = sin(hold((t - 0.6) / 0.24) * PI)
  const up = ease((t - 0.16) * 4) * ease((2.7 - t) * 3)
  const beat = (t - 0.62) * 1.75 * TURN
  const on = ease((t - 0.55) * 4) * ease((2.6 - t) * 3)
  const swing = sin(beat) * on
  const late = sin(beat - 0.9) * on
  const bob = 0.5 - 0.5 * cos(beat * 2)
  out.hop = 96 * jump
  out.dip = 46 * crouch + 36 * land + 16 * bob * on
  out.turn = 6.5 * sin(beat / 2 + 0.4) * on - 3 * jump
  out.shift = 26 * sin(beat / 2 + 0.4) * on
  const side = sin(beat / 2 + 0.4) * on
  leg(out, 'L', [340 - 22 * max(0, side), 884 - out.dip - 40 * max(0, side) - 16 * jump], 0.35 * max(0, side) + 0.2 * jump)
  leg(out, 'R', [547 + 22 * max(0, -side), 884 - out.dip - 40 * max(0, -side) - 16 * jump], -0.35 * max(0, -side) - 0.2 * jump)
  const hand = [mix(764, 846 + 92 * swing, up), mix(694, 372 + 26 * abs(swing), up)]
  out.elbow = [mix(730, 842 + 18 * swing, up), mix(646, 590, up)]
  return {
    ...rest, ...face(10 * side, 14 * crouch - 14 * jump + 6 * bob * on, 12 * swing, -6 * up), ...glad, my: 520 + 14 * crouch - 14 * jump + 6 * bob * on, br: 18 * up,
    lean: 26 * side + 8 * swing, top: 205 + 26 * crouch - 26 * jump + 20 * land + 9 * bob * on,
    bxx: hand[0], byy: hand[1], ax: 156 - 34 * jump + 26 * late, ay: 690 - 150 * jump - 26 * abs(late),
    lx: 339 - 46 * late, rx: 641 - 46 * late, ly: 112 + 40 * crouch + 26 * jump + 18 * abs(late), ry: 131 + 40 * crouch + 26 * jump + 18 * abs(late),
  }
} }
VERBS.pointLeft = points(128, 96, false)
VERBS.pointDown = points(98, 150, false)
VERBS.pointRight = points(128, 96, true)

export const canAct = (name) => Boolean(VERBS[name] ?? PUFF_ACTS[name])
/** Wide enough for its jump, its tears and the ground going by. */
export const STAGE = '-230 -190 1380 1130'
/** The size of its other acts. */
export const CLOSE = '-10 -10 940 940'

/** What to paint, back to front: on the ground, Puff itself, and in the air. */
export function verbLayers(name) {
  const verb = VERBS[name]
  if (!verb) return { ground: [], puff: puffLayers(PUFF_ACTS[name]), air: [] }
  let puff = puffLayers(verb)
  if (name === 'write') {
    // The paper is under the pencil and the hand, and faces us.
    puff = puff.filter((l) => l.prop !== 'book')
    const k = puff.findIndex((l) => l.prop === 'pencil')
    puff.push({ prop: 'farHand' })
    puff.splice(k, 0, { prop: 'paper' }, { shape: 'ink', fill: 'none', stroke: '#2456b8', width: 11 })
  }
  if (verb.wails) {
    const limb = (shape) => [{ shape, fill: 'none', stroke: C.ink, width: 112 }, { shape, fill: 'none', stroke: C.main, width: 82 }]
    puff.push(...limb('cryL'), ...limb('cryR'), { shape: 'cryLight', fill: 'none', stroke: C.light, width: 10 })
  }
  return { ground: verb.ground, puff, air: verb.air }
}
export const VERB_PROPS = { ...PROPS, paper: PAPER, farHand: FAR_HAND }

const COME = 0.3 // from standing still into the movement

/** Every outline at time t, as puffShapes gives it, with what the verb adds. */
export function verbShapes(name, t, said = null, stay = 1) {
  const verb = VERBS[name]
  if (!verb) return { ...puffShapes(PUFF_ACTS[name], min(t, PUFF_ACTS[name].keys.at(-1)[0]), said), shadow: ball(452, 874, 252, 26) }
  const out = { dust: '', ways: '', wind: '', noteA: '', noteB: '', noteC: '', tears: '', pool: '', ink: '', hop: 0, dip: 0, turn: 0, shift: 0, shut: false }
  const come = ease(t / COME) * ease(stay)
  const to = verb.at(t, out, come)
  const p = {}
  for (const part of PLACES) p[part] = mix(rest[part], to[part], come)
  if (name === 'write') for (const part of ['tx', 'ty0', 'an', 'hx', 'hy', 'U0', 'bx', 'by']) p[part] = to[part]
  p.rot = out.turn * come
  p.hop = 0
  const act = { has: verb.has, placeAt: () => p, blink: out.shut ? t - 0.09 : Math.floor(t / 2.3) * 2.3 + 1.7 }
  const shapes = puffShapes(act, t, said)
  Object.assign(shapes, Object.fromEntries(['legL', 'legR', 'legLShade', 'legRShade', 'ways', 'dust', 'wind', 'noteA', 'noteB', 'noteC', 'tears', 'pool', 'ink'].map((k) => [k, out[k]])))
  if (out.elbow) shapes.armR = `M${at(682 + p.lean * 0.4, 612 + (p.top - 205) * 0.4)}Q${at(...out.elbow)} ${at(p.bxx, p.byy)}`
  if (verb.wails) wail(shapes, p, out, come, said)
  shapes.props.paper = 'translate(0 0)'
  shapes.props.farHand = `translate(${n(p.bx)} ${n(p.by)})`
  shapes.whole = `translate(${n(out.shift * come)} ${n((out.dip - out.hop) * come)}) rotate(${n(p.rot)} 450 880)`
  if (verb.mirror) shapes.whole = `translate(900 0) scale(-1 1) ${shapes.whole}`
  const high = hold((out.hop * come) / 235)
  shapes.shadow = ball(452 + out.shift * come, 874, 252 * (1 - 0.42 * high), 26 * (1 - 0.42 * high))
  return shapes
}

/** Eyes squeezed shut, brows up in the middle, the mouth wide open, and both fists at the eyes. */
function wail(shapes, p, out, come, said) {
  for (const [side, x, y] of [['L', p.elx, p.ely], ['R', p.erx, p.ery]]) {
    const way = side === 'L' ? 1 : -1
    shapes[`eye${side}`] = `M${at(x - 62, y - 8 + 12 * way)}Q${at(x, y + 48)} ${at(x + 62, y - 8 - 12 * way)}Q${at(x, y + 42)} ${at(x - 62, y - 8 + 12 * way)}Z`
    shapes[`pupil${side}`] = ''
    shapes[`glint${side}`] = ''
    shapes[`brow${side}`] = `M${at(x - way * 54, y - 78)}Q${at(x - way * 6, y - 104)} ${at(x + way * 42, y - 138)}`
  }
  // The feelers hang down to the sides.
  for (const [side, root, x, y] of [['L', 405, p.lx, p.ly], ['R', 562, p.rx, p.ry]]) {
    const way = side === 'L' ? -1 : 1
    const from = 240 + (p.top - 205)
    const bow = (off) => `M${at(root - way * off, from)}Q${at(mix(root, x, 0.62), mix(110, 84, come))} ${at(x - way * (20 + off), y - 22)}`
    shapes[`stalk${side}`] = bow(0)
    shapes[`stalk${side}Shade`] = bow(8)
  }
  const open = said ? 0.55 + 0.6 * said.open : 1
  const { mx, my, mw } = p
  const h = 74 * open
  shapes.mouth = `M${at(mx - mw, my + h * 0.72)}C${at(mx - mw * 0.9, my - h)} ${at(mx + mw * 0.9, my - h)} ${at(mx + mw, my + h * 0.72)}Q${at(mx, my + h * 1.12)} ${at(mx - mw, my + h * 0.72)}Z`
  shapes.tongue = ball(mx, my + h * 0.92, mw * 0.6, h * 0.36)
  const arms = [[262, 172, 690, -1], [682, 764, 694, 1]]
  shapes.cryLight = ''
  out.fists.forEach(([x, y], i) => {
    const [from, sx, sy, way] = arms[i]
    const hx = mix(sx, x, come)
    const hy = mix(sy, y, come)
    shapes[i ? 'cryR' : 'cryL'] = `M${at(from, 640)}Q${at(from + way * 104, 640)} ${at(hx, hy)}`
    shapes.cryLight += `M${at(hx - 16, hy - 24)}Q${at(hx + 4, hy - 32)} ${at(hx + 20, hy - 18)}`
  })
}
