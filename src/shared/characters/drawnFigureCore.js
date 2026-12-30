/**
 * Plays a set of hand-drawn poses as one flowing movement.
 *
 * Every pose is the same figure drawn again: the same outline points, the same
 * eyes, brows and mouth, and the colour patches under them. A plan says which
 * pose is reached when. Between two poses each outline point runs on a curve,
 * and the colour patches of the nearest pose are bent along with the outline
 * (a thin-plate spline through marks on the body and face), so nothing is ever
 * swapped or faded.
 *
 * Pure: numbers in, SVG path strings out. The DOM half is blop/blopPlayer.js.
 *
 * A drawing (see blop/blopDrawings.json; points are stored as steps from the
 * one before, whole numbers, to keep the file small):
 *   X   the outline: the body, a feeler (36 points), the top of the head
 *       (10 points), and the other feeler (36 points)
 *   sh  the shadow: left, right, ground line
 *   be  the belly line
 *   f   eL eR (o rim, w white, k pupil, s shine), bL bR brows, mo (o m t) mouth
 *       with teeth (e) on the figures that show them
 *   p   colour patches a d b h, as cubic curves
 *
 * A plan is a list of [pose, seconds, pull]. A pull of 0 means the figure
 * comes to rest there.
 */
const FEELER_TIP = 36
// From the start of one feeler to the start of the other.
const FEELER = 46
const PATCHES = ['a', 'd', 'b', 'h']
const EYES = ['eL', 'eR']
const PARTS = [
  ['bL', 'o'], ['bR', 'o'],
  ['eL', 'o'], ['eL', 'w'], ['eL', 'k'],
  ['eR', 'o'], ['eR', 'w'], ['eR', 'k'],
  ['mo', 'o'], ['mo', 'm'], ['mo', 't'],
]
const TEETH = ['mo', 'e']
const MOUTH = ['o', 'm', 't', 'e']
// Spline distances are taken in units of this many drawing units, to keep the
// matrix well conditioned.
const UNIT = 300

const lerp = (a, b, u) => a + (b - a) * u
const ease = (v) => { const u = Math.min(1, Math.max(0, v)); return u * u * (3 - 2 * u) }
const round = (v) => Math.round(v * 10) / 10

export function mean(points) {
  let x = 0
  let y = 0
  for (const p of points) { x += p[0]; y += p[1] }
  return [x / points.length, y / points.length]
}

/** A value over time: [[seconds, value], …], eased between the entries. */
export function track(entries, t) {
  if (!entries) return 0
  if (t <= entries[0][0]) return entries[0][1]
  for (let i = 1; i < entries.length; i++) {
    if (t < entries[i][0]) {
      const [t0, v0] = entries[i - 1]
      return lerp(v0, entries[i][1], ease((t - t0) / (entries[i][0] - t0)))
    }
  }
  return entries[entries.length - 1][1]
}

/** Turns the outline points from..to about the place where they join the body. */
export function turnLimb(outline, from, to, angle, soft = 6) {
  const px = (outline[from][0] + outline[to][0]) / 2
  const py = (outline[from][1] + outline[to][1]) / 2
  for (let j = from; j <= to; j++) {
    const a = angle * Math.min(1, Math.min(j - from, to - j) / soft)
    const x = outline[j][0] - px
    const y = outline[j][1] - py
    outline[j] = [px + x * Math.cos(a) - y * Math.sin(a), py + x * Math.sin(a) + y * Math.cos(a)]
  }
}

function unpack(steps) {
  const points = []
  let x = 0
  let y = 0
  for (let i = 0; i < steps.length; i += 2) points.push([x += steps[i], y += steps[i + 1]])
  return points
}

/** A closed eye or mouth: the open shape pressed down to a line. */
function closedLine(shape) {
  const n = shape.length
  return shape.map((p, j) => { const q = shape[(n - j) % n]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] })
}

function readDrawing(raw) {
  const f = {}
  for (const [name, part] of Object.entries(raw.f)) {
    f[name] = {}
    for (const [layer, v] of Object.entries(part)) f[name][layer] = layer === 's' ? v : unpack(v)
  }
  const p = {}
  for (const c of PATCHES) p[c] = raw.p[c].map((curve) => unpack(curve).flat())
  return { X: unpack(raw.X), sh: raw.sh, be: unpack(raw.be), f, p }
}

function invert(matrix) {
  const n = matrix.length
  const rows = matrix.map((r, i) => { const o = new Float64Array(2 * n); o.set(r); o[n + i] = 1; return o })
  for (let c = 0; c < n; c++) {
    let best = c
    for (let r = c + 1; r < n; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[best][c])) best = r
    const row = rows[best]
    rows[best] = rows[c]
    rows[c] = row
    const d = row[c]
    for (let j = c; j < 2 * n; j++) row[j] /= d
    for (let r = 0; r < n; r++) {
      const k = r === c ? 0 : rows[r][c]
      if (k) for (let j = c; j < 2 * n; j++) rows[r][j] -= k * row[j]
    }
  }
  return rows.map((r) => r.slice(n))
}

const bend = (dx, dy) => { const q = dx * dx + dy * dy; return q ? q * Math.log(q) : 0 }

const polygon = (points) => `${points.map((p, j) => `${j ? 'L' : 'M'}${round(p[0])} ${round(p[1])}`).join('')}z`

const oval = (x, y, rx, ry) => (rx > 1
  ? `M${round(x - rx)} ${round(y)}a${round(rx)} ${round(ry)} 0 1 0 ${round(2 * rx)} 0a${round(rx)} ${round(ry)} 0 1 0 ${round(-2 * rx)} 0z`
  : '')

/**
 * A figure's drawings, read once and shared by its moves. The bending weights
 * are worked out per pose the first time one is needed; prepare() lets a caller
 * do that ahead of time, a pose at a time, so no single frame pays for it.
 */
export class FigureDrawings {
  constructor(raw) {
    this.keys = raw.map(readDrawing)
    this.parts = this.keys.some(({ f }) => f.mo.e) ? [...PARTS, TEETH] : PARTS
    this.#closeEyesAndMouths()
    this.bodySize = this.keys[0].X.length - FEELER - FEELER_TIP
    this.marks = this.#pickMarks()
    this.blinkPose = this.keys.findIndex(({ f }) => f.eL.shut && f.eR.shut)
    this.weights = []
  }

  /** Give every pose the same layers, so any two can be mixed. */
  #closeEyesAndMouths() {
    for (const { f } of this.keys) {
      for (const e of EYES) if (!f[e].w) { f[e].shut = true; f[e].w = closedLine(f[e].o) }
      const mouth = f.mo
      const shut = !mouth.m
      if (shut) mouth.m = closedLine(mouth.o)
      if (!mouth.t) {
        const line = closedLine(mouth.m)
        const lip = shut ? line : mouth.m
        const centre = mean(line)
        mouth.t = Array.from({ length: 32 }, (_, j) => mean([lip[Math.round(24 + 18 * Math.sin((j / 32) * 6.283)) % 48], centre]))
      }
      if (this.parts !== PARTS && !mouth.e) {
        // Teeth not showing: a sliver behind the upper lip.
        const centre = mean(mouth.m)
        mouth.e = Array.from({ length: 32 }, (_, j) => {
          const p = mouth.m[4 + (j < 16 ? j : 31 - j)]
          return [lerp(p[0], centre[0], 0.1), lerp(p[1], centre[1], 0.1)]
        })
      }
    }
    // A shut eye has no pupil of its own: it keeps the nearest open one's.
    this.keys.forEach(({ f }, i) => {
      for (const e of EYES) {
        if (f[e].k) continue
        let j = i
        while (j > 0 && this.keys[j].f[e].shut) j--
        if (this.keys[j].f[e].shut) { j = i; while (this.keys[j].f[e].shut) j++ }
        const open = this.keys[j].f[e]
        const from = mean(open.o)
        const to = mean(f[e].o)
        f[e].k = open.k.map((p) => [p[0] - from[0] + to[0], p[1] - from[1] + to[1]])
        f[e].s = open.s.map((s) => [s[0] - from[0] + to[0], s[1] - from[1] + to[1], s[2], s[3]])
      }
    })
  }

  #pickMarks() {
    const n = this.bodySize
    const marks = []
    for (let j = 0; j < n; j += 4) marks.push(j)
    marks.push(n - 1)
    for (const feeler of [n, n + FEELER]) for (let j = 2; j < FEELER_TIP; j += 3) marks.push(feeler + j)
    marks.push(n + 38, n + 41, n + 44)
    return marks
  }

  marksOf(outline, features, belly) {
    return [
      ...this.marks.map((j) => outline[j]),
      mean(features.eL.o), mean(features.eR.o), mean(features.mo.o),
      ...belly,
    ]
  }

  prepare(i) {
    if (this.weights[i]) return this.weights[i]
    const key = this.keys[i]
    const at = this.marksOf(key.X, key.f, key.be)
    const m = at.length
    const matrix = at.map((p, a) => {
      const r = new Float64Array(m + 3)
      for (let b = 0; b < m; b++) r[b] = bend((p[0] - at[b][0]) / UNIT, (p[1] - at[b][1]) / UNIT)
      r[a] += 2e-4
      r[m] = 1
      r[m + 1] = p[0] / UNIT
      r[m + 2] = p[1] / UNIT
      return r
    })
    for (let q = 0; q < 3; q++) {
      const r = new Float64Array(m + 3)
      for (let b = 0; b < m; b++) r[b] = q ? at[b][q - 1] / UNIT : 1
      matrix.push(r)
    }
    const inverse = invert(matrix).map((r) => r.slice(0, m))
    const patches = {}
    for (const c of PATCHES) {
      patches[c] = key.p[c].map((curve) => {
        const values = new Float64Array((curve.length / 2) * (m + 3))
        let q = 0
        for (let p = 0; p < curve.length; p += 2) {
          const x = curve[p] / UNIT
          const y = curve[p + 1] / UNIT
          for (let b = 0; b < m; b++) values[q++] = bend(x - at[b][0] / UNIT, y - at[b][1] / UNIT)
          values[q++] = 1
          values[q++] = x
          values[q++] = y
        }
        return values
      })
    }
    return (this.weights[i] = { inverse, patches })
  }

  /** The colour patches of pose i, bent so its marks land on `marks`. */
  bendPatches(i, marks) {
    const { inverse, patches } = this.prepare(i)
    const size = inverse.length
    const wx = new Float64Array(size)
    const wy = new Float64Array(size)
    inverse.forEach((row, a) => { for (let j = 0; j < marks.length; j++) { wx[a] += row[j] * marks[j][0]; wy[a] += row[j] * marks[j][1] } })
    const out = {}
    for (const c of PATCHES) {
      let d = ''
      for (const values of patches[c]) {
        for (let p = 0; p * size < values.length; p++) {
          let x = 0
          let y = 0
          for (let j = 0, q = p * size; j < size; j++, q++) { x += values[q] * wx[j]; y += values[q] * wy[j] }
          d += `${p === 0 ? 'M' : p % 3 === 1 ? 'C' : ' '}${round(x)} ${round(y)}`
        }
        d += 'z'
      }
      out[c] = d
    }
    return out
  }
}

/**
 * One move of a figure.
 *
 * move.plan      [[pose, seconds, pull], …]
 * move.feelers   how long the feelers are, 1 = as drawn
 * move.lag       seconds the feelers trail behind the body
 * move.limbs     (outline, t) => void, turns arms on top of the poses
 * move.sway      t => lean from the feet up
 * move.hop       t => height off the ground
 * move.squash    t => how much taller (+) or flatter (-) it is, from the ground up
 * move.shut      { pose, at: t => true while the eyes are shut }, with that pose's shut eyes
 * move.look      t => [right, down] the pupils have moved, across the face
 * move.mouth     { pose, at: t => how much, down }: the mouth becomes that pose's mouth, turned down if `down`
 * move.brow      t => how far the brows are raised and softened
 */
export class FigureMove {
  constructor(drawings, move) {
    this.drawings = drawings
    this.move = move
    this.length = move.plan[move.plan.length - 1][1]
    this.poses = [...new Set(move.plan.map(([pose]) => pose))]
  }

  /** Which poses are in the picture at time t, and how much of each. */
  #mixAt(time) {
    const { plan } = this.move
    const t = Math.max(plan[0][1], Math.min(this.length, time))
    let s = 0
    while (s < plan.length - 2 && t > plan[s + 1][1]) s++
    const from = plan[s]
    const to = plan[s + 1]
    const span = to[1] - from[1]
    const u = (t - from[1]) / span
    const u2 = u * u
    const u3 = u2 * u
    const shares = new Map()
    const add = (pose, v) => shares.set(pose, (shares.get(pose) || 0) + v)
    add(from[0], 2 * u3 - 3 * u2 + 1)
    add(to[0], -2 * u3 + 3 * u2)
    const carryOn = (j, amount) => {
      if (j === 0 || j === plan.length - 1 || plan[j][2] === 0) return
      const speed = (plan[j][2] ?? 0.8) / (plan[j + 1][1] - plan[j - 1][1])
      add(plan[j + 1][0], amount * span * speed)
      add(plan[j - 1][0], -amount * span * speed)
    }
    carryOn(s, u3 - 2 * u2 + u)
    carryOn(s + 1, u3 - u2)
    return { from: from[0], to: to[0], u, shares: [...shares] }
  }

  #blend(shares, pick) {
    const { keys } = this.drawings
    const out = pick(keys[shares[0][0]]).map((p) => p.map(() => 0))
    for (const [pose, share] of shares) {
      pick(keys[pose]).forEach((p, j) => p.forEach((v, z) => { out[j][z] += v * share }))
    }
    return out
  }

  /** The feelers trail behind the body a little, and can be made shorter. */
  #feelers(outline, t) {
    const { lag = 0.05, feelers = 1 } = this.move
    const late = this.#blend(this.#mixAt(t - lag).shares, (k) => k.X)
    const last = FEELER_TIP - 1
    for (let s = 0; s < 2; s++) {
      const o = this.drawings.bodySize + s * FEELER
      const root = mean([outline[o], outline[o + last]])
      const lateRoot = mean([late[o], late[o + last]])
      for (let j = 0; j <= last; j++) {
        const w = ease(Math.min(j, last - j) / 11)
        for (const z of [0, 1]) outline[o + j][z] += w * (late[o + j][z] - lateRoot[z] + root[z] - outline[o + j][z])
      }
      if (feelers === 1) continue
      const tip = mean(outline.slice(o + 10, o + 26))
      for (let j = 0; j <= last; j++) {
        const w = ease(Math.min(j, last - j) / 10) * (feelers - 1)
        for (const z of [0, 1]) outline[o + j][z] += (tip[z] - root[z]) * w
      }
    }
  }

  /** Eyes open and close quicker than the body moves. */
  #blink(features, mix) {
    const { keys } = this.drawings
    const a = keys[mix.from].f
    const b = keys[mix.to].f
    const open = {}
    for (const e of EYES) {
      open[e] = !(a[e].shut && b[e].shut)
      if (!a[e].shut === !b[e].shut) continue
      const v = a[e].shut ? (0.62 - mix.u) / 0.3 : (mix.u - 0.38) / 0.3
      const [wide, shut] = a[e].shut ? [b[e], a[e]] : [a[e], b[e]]
      const shape = v < 0.5 ? wide : shut
      const height = v < 0.5 ? 1 - Math.max(0, v) * 0.8 : 1
      const from = mean(shape.o)
      const to = mean(features[e].o)
      const l = mean(features.eL.o)
      const r = mean(features.eR.o)
      const width = Math.hypot(r[0] - l[0], r[1] - l[1]) || 1
      const cos = (r[0] - l[0]) / width
      const sin = (r[1] - l[1]) / width
      for (const layer of ['o', 'w']) {
        features[e][layer] = shape[layer].map((p) => {
          const x = p[0] - from[0]
          const y = p[1] - from[1]
          const along = x * cos + y * sin
          const across = (y * cos - x * sin) * height
          return [to[0] + along * cos - across * sin, to[1] + along * sin + across * cos]
        })
      }
      open[e] = v < 0.5
    }
    return open
  }

  /** Swaps both eyes for the shut ones of a pose, turned the way the face is. */
  #shutEyes(features, open, pose) {
    const { f } = this.drawings.keys[pose]
    const [l, r] = [mean(features.eL.k), mean(features.eR.k)]
    // 0.04: how far that pose's own eyes are from level.
    const turn = Math.atan2(r[1] - l[1], r[0] - l[0]) - 0.04
    for (const e of EYES) {
      const [cx, cy] = mean(features[e].o)
      const [sx, sy] = mean(f[e].o)
      features[e].o = f[e].o.map(([x, y]) => [
        cx + (x - sx) * Math.cos(turn) - (y - sy) * Math.sin(turn),
        cy + (x - sx) * Math.sin(turn) + (y - sy) * Math.cos(turn),
      ])
      open[e] = false
    }
  }

  /** Moves the pupils and trades the mouth, along the way the face is turned. */
  #look(features, t) {
    const { look, mouth } = this.move
    if (!look && !mouth) return
    const [l, r] = [mean(features.eL.k), mean(features.eR.k)]
    const turn = Math.atan2(r[1] - l[1], r[0] - l[0])
    if (look) {
      const [right, down] = look(t)
      const x = right * Math.cos(turn) - down * Math.sin(turn)
      const y = right * Math.sin(turn) + down * Math.cos(turn)
      for (const e of EYES) for (const layer of ['k', 's']) features[e][layer].forEach((p) => { p[0] += x; p[1] += y })
    }
    const share = mouth ? mouth.at(t) : 0
    if (!share) return
    const { f } = this.drawings.keys[mouth.pose]
    const [a, b] = [mean(f.eL.k), mean(f.eR.k)]
    const by = turn - Math.atan2(b[1] - a[1], b[0] - a[0])
    const to = mean(features.mo.o)
    const from = mean(f.mo.o)
    for (const layer of MOUTH) {
      features.mo[layer] = features.mo[layer]?.map((p, j) => {
        const x = f.mo[layer][j][0] - from[0]
        const y = (f.mo[layer][j][1] - from[1]) * (mouth.down ? -1 : 1)
        return [
          lerp(p[0], to[0] + x * Math.cos(by) - y * Math.sin(by), share),
          lerp(p[1], to[1] + x * Math.sin(by) + y * Math.cos(by), share),
        ]
      })
    }
  }

  #raiseBrows(features, by) {
    for (const [name, way] of [['bL', -0.3], ['bR', 0.3]]) {
      const [cx, cy] = mean(features[name].o)
      const cos = Math.cos(way * by)
      const sin = Math.sin(way * by)
      features[name].o = features[name].o.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos - 8 * by])
    }
  }

  /**
   * Trades the mouth for the one that is speaking (guidedLessons/player/talk.js), where this pose has
   * its mouth and turned the way its face is.
   */
  #speak(features, said) {
    const { share, wide, open } = said
    const [l, r] = [mean(features.eL.k), mean(features.eR.k)]
    const turn = Math.atan2(r[1] - l[1], r[0] - l[0])
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    const { mo } = features
    const cx = (mo.o[0][0] + mo.o[24][0]) / 2
    const cy = (mo.o[0][1] + mo.o[24][1]) / 2
    const half = 66 * wide
    const round = Math.min(1, Math.max(0, (0.86 - wide) / 0.3))
    const smile = 22 * (1 - 0.6 * open) * (1 - 0.85 * round * open)
    const top = lerp(smile, -44 * open, round) - 4 * open
    const drop = smile + (90 - 34 * round) * open
    const lip = (a) => Math.sin(a) ** 0.85
    // j runs from the left corner over the upper lip to the right one, and back under.
    const edge = (j, ink) => {
      const upper = j <= 24
      const a = ((upper ? j : 48 - j) / 24) * Math.PI
      const s = lip(Math.min(Math.PI, Math.max(0, a)) || 0) || 0
      const x = -Math.cos(a) * (half + ink)
      return [x, upper ? top * s - ink * (0.3 + 0.75 * s) : drop * s + ink * (0.3 + 0.8 * s)]
    }
    const band = Math.min(17, drop * 0.3)
    const shapes = {
      o: (j) => edge(j, 8),
      m: (j) => edge(j, 0),
      t: (j) => { const a = (j / 32) * 6.283; return [-Math.cos(a) * half * 0.62, drop * 0.9 - Math.sin(a) * drop * 0.36] },
      e: (j) => {
        const a = ((j < 16 ? j : 31 - j) / 15) * Math.PI
        return [-Math.cos(a) * half * 0.9, top * Math.sin(a) + (j < 16 ? -5 : band * Math.sin(a) ** 0.5)]
      },
    }
    for (const layer of MOUTH) {
      if (!mo[layer]) continue
      mo[layer] = mo[layer].map((p, j) => {
        const [x, y] = shapes[layer](j)
        return [lerp(p[0], cx + x * cos - y * sin, share), lerp(p[1], cy + x * sin + y * cos, share)]
      })
    }
  }

  /** Every point of the figure at time t. `said`: how it looks while it speaks (guidedLessons/player/talk.js). */
  pose(t, said = null) {
    const { move, drawings } = this
    const mix = this.#mixAt(t)
    const outline = this.#blend(mix.shares, (k) => k.X)
    this.#feelers(outline, t)
    move.limbs?.(outline, t)
    if (said) {
      const n = drawings.bodySize
      turnLimb(outline, n, n + FEELER_TIP - 1, 0.07 * said.feeler, 10)
      turnLimb(outline, n + FEELER, n + FEELER + FEELER_TIP - 1, 0.06 * said.feeler, 10)
    }

    const features = { bL: {}, bR: {}, eL: {}, eR: {}, mo: {} }
    for (const [name, layer] of drawings.parts) features[name][layer] = this.#blend(mix.shares, (k) => k.f[name][layer])
    const open = this.#blink(features, mix)
    for (const e of EYES) {
      features[e].s = [0, 1].map((j) => this.#blend(mix.shares, ({ f }) => [f[e].s[j] || [...mean(f[e].k), 0, 0]])[0])
    }
    const belly = this.#blend(mix.shares, (k) => k.be)
    const shadow = this.#blend(mix.shares, (k) => [k.sh])[0]

    const moveAll = (fn) => {
      outline.forEach(fn)
      belly.forEach(fn)
      for (const part of Object.values(features)) for (const layer of Object.values(part)) layer.forEach(fn)
    }
    const lean = (move.sway ? move.sway(t) : 0) + (said ? 0.012 * said.lean : 0)
    if (lean) {
      moveAll((p) => {
        const h = Math.max(0, shadow[2] - 30 - p[1])
        p[0] += lean * h
        p[1] += Math.abs(lean) * h * 0.06
      })
    }
    if (move.shut?.at(t)) this.#shutEyes(features, open, move.shut.pose)
    else if (said?.blink && open.eL && open.eR) this.#shutEyes(features, open, drawings.blinkPose)
    this.#look(features, t)
    if (said) this.#speak(features, said)
    const brow = (move.brow ? move.brow(t) : 0) + (said ? 0.9 * said.brow : 0)
    if (brow) this.#raiseBrows(features, brow)
    const up = move.hop ? move.hop(t) : 0
    const taller = (move.squash ? move.squash(t) : 0) + (said ? 0.028 * said.nod : 0)
    if (up || taller) {
      const x0 = (shadow[0] + shadow[1]) / 2
      const y0 = shadow[2] - 22
      moveAll((p) => {
        p[0] = x0 + (p[0] - x0) * (1 - taller * 0.55)
        p[1] = y0 + (p[1] - y0) * (1 + taller) - up
      })
    }
    return { mix, outline, features, open, belly, shadow, up, marks: drawings.marksOf(outline, features, belly) }
  }

  /** Every shape of one picture as an SVG path, by name; '' = not showing. */
  shapes(pose) {
    const { mix, features, open } = pose
    const nearest = mix.from !== mix.to && mix.u > 0.5 ? mix.to : mix.from
    const out = { ink: polygon(pose.outline), ...this.drawings.bendPatches(nearest, pose.marks) }
    for (const e of EYES) {
      const f = features[e]
      out[`${e}o`] = polygon(f.o)
      out[`${e}w`] = open[e] ? polygon(f.w) : ''
      out[`${e}k`] = open[e] ? polygon(f.k) : ''
      out[`${e}s`] = open[e] ? f.s.map((s) => oval(...s)).join('') : ''
    }
    out.bL = polygon(features.bL.o)
    out.bR = polygon(features.bR.o)
    out.mo = polygon(features.mo.o)
    out.mm = polygon(features.mo.m)
    out.mt = polygon(features.mo.t)
    if (features.mo.e) out.me = polygon(features.mo.e)
    return out
  }
}
