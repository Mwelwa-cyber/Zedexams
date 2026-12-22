/**
 * solidViewsCore — the geometry behind the drawing explorer block
 * (`viewslab`, rendered by ViewsLab.jsx) for Grade 7 Technology Studies
 * 7.1 Drawing: isometric drawings, the three views (front, end, plan),
 * hidden detail, first and third angle projection, and simple houses.
 *
 * Every picture is WORKED OUT from one description of the solid, never
 * drawn by hand: the edges are projected, each edge is cut wherever another
 * edge crosses it, and every piece is tested against the faces in front of
 * it. A piece with a face in front is hidden detail (dashed), the rest is
 * outline. So the isometric picture, the three views and the finished sheet
 * cannot disagree with each other, which is the mistake these drawings are
 * usually marked down for.
 *
 * Axes: x runs along the front (left to right), y runs from the front
 * towards the back, z is up. One unit is one millimetre on the learner's
 * paper. The front view looks from −y, the end view from the RIGHT (+x),
 * the plan from above.
 *
 * Pure: no DOM, no React. `solidViewsCore.test.js` runs under plain node.
 */

const EPS = 1e-6
const NEAR = 1e-3
const round = (v, d = 100) => { const r = Math.round(v * d) / d; return r === 0 ? 0 : r }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/* ─────────────────────────── building solids ─────────────────────────── */

/** A closed profile in x–z (anticlockwise seen from the front) pushed back from y0 to y1. */
function extrudeY(profile, y0, y1) {
  const n = profile.length
  const faces = [
    { p: profile.map(([x, z]) => [x, y0, z]), n: [0, -1, 0] },
    { p: profile.map(([x, z]) => [x, y1, z]), n: [0, 1, 0] },
  ]
  for (let i = 0; i < n; i++) {
    const [ax, az] = profile[i]
    const [bx, bz] = profile[(i + 1) % n]
    const len = Math.hypot(bx - ax, bz - az)
    faces.push({ p: [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], n: [(bz - az) / len, 0, -(bx - ax) / len] })
  }
  return faces
}

/** A closed profile in y–z (anticlockwise seen from the right) pushed along x from x0 to x1. */
function extrudeX(profile, x0, x1) {
  const n = profile.length
  const faces = [
    { p: profile.map(([y, z]) => [x1, y, z]), n: [1, 0, 0] },
    { p: profile.map(([y, z]) => [x0, y, z]), n: [-1, 0, 0] },
  ]
  for (let i = 0; i < n; i++) {
    const [ay, az] = profile[i]
    const [by, bz] = profile[(i + 1) % n]
    const len = Math.hypot(by - ay, bz - az)
    faces.push({ p: [[x0, ay, az], [x0, by, bz], [x1, by, bz], [x1, ay, az]], n: [0, (bz - az) / len, -(by - ay) / len] })
  }
  return faces
}

const ROUND_SIDES = 32
function ring(cx, cy, r, z, sides = ROUND_SIDES) {
  return Array.from({ length: sides }, (_, i) => {
    const a = (2 * Math.PI * i) / sides
    return [round(cx + r * Math.cos(a), 1e4), round(cy + r * Math.sin(a), 1e4), z]
  })
}

/** The curved wall between two level rings; `inward` for the inside of a hole. */
function tube(lower, upper, cx, cy, { inward = false, lift = 0 } = {}) {
  return lower.map((a, i) => {
    const j = (i + 1) % lower.length
    const mx = (a[0] + lower[j][0]) / 2 - cx
    const my = (a[1] + lower[j][1]) / 2 - cy
    const len = Math.hypot(mx, my, lift)
    const s = inward ? -1 : 1
    return { p: [a, lower[j], upper[j], upper[i]], n: [(s * mx) / len, (s * my) / len, lift / len], smooth: true, tone: 'side' }
  })
}

/** Drill a round hole straight down, from the face at `top` to the face at `bottom`. */
function drill(faces, cx, cy, r, top, bottom) {
  const up = ring(cx, cy, r, top)
  const low = ring(cx, cy, r, bottom)
  const holds = (f, z, nz) => Math.abs(f.n[2] - nz) < EPS && Math.abs(f.p[0][2] - z) < EPS
  for (const f of faces) {
    if (holds(f, top, 1)) f.h = [up]
    if (holds(f, bottom, -1)) f.h = [low]
  }
  return [...faces, ...tube(low, up, cx, cy, { inward: true })]
}

const box = (w, d, h) => extrudeY([[0, 0], [w, 0], [w, h], [0, h]], 0, d)

/** A flat rectangle drawn on a wall (door, window): `on` is 'front' or 'end'. */
function panel(on, a0, z0, a1, z1, at, { fill = 'glass', bars = 0, knob = false } = {}) {
  const P = on === 'front' ? (a, z) => [a, at, z] : (a, z) => [at, a, z]
  const m = { n: on === 'front' ? [0, -1, 0] : [1, 0, 0], fill, p: [P(a0, z0), P(a1, z0), P(a1, z1), P(a0, z1)], lines: [] }
  for (let i = 1; i <= bars; i++) {
    const a = a0 + ((a1 - a0) * i) / (bars + 1)
    m.lines.push([P(a, z0), P(a, z1)])
  }
  if (bars) m.lines.push([P(a0, (z0 + z1) / 2), P(a1, (z0 + z1) / 2)])
  if (knob) m.lines.push([P(a1 - 2.6, (z0 + z1) / 2), P(a1 - 1.2, (z0 + z1) / 2)])
  return m
}

const ROOF = 1.2 // roof sheet thickness on paper

/** A ridge-roof house, drawn at 1 : 100, so 1 m is 10 units. */
function gableHouse({ w, d, wall, top, over = 5, door, windows, endWindows, sheets = 20 }) {
  const mid = d / 2
  const apex = top - ROOF
  const slope = (apex - wall) / mid
  const eave = top - slope * (mid + over)
  const walls = extrudeX([[0, 0], [d, 0], [d, wall], [mid, apex], [0, wall]], 0, w)
  const roof = extrudeX([
    [-over, eave - ROOF], [mid, apex], [d + over, eave - ROOF], [d + over, eave], [mid, top], [-over, eave],
  ], -over, w + over).map((f) => ({ ...f, tone: 'roof' }))
  const roofFront = roof.find((f) => f.n[1] < -0.1 && f.n[2] > 0.1)
  const roofBack = roof.find((f) => f.n[1] > 0.1 && f.n[2] > 0.1)
  const sheetLines = (y) => Array.from({ length: sheets - 1 }, (_, i) => {
    const x = -over + ((w + 2 * over) * (i + 1)) / sheets
    return [[x, y, eave], [x, mid, top]]
  })
  return {
    faces: [...walls, ...roof],
    marks: [
      panel('front', ...door, 0, { fill: 'door', knob: true }),
      ...windows.map((r) => panel('front', ...r, 0, { bars: 2 })),
      ...endWindows.map((r) => panel('end', ...r, w, { bars: 1 })),
      { n: roofFront.n, lines: sheetLines(-over), thin: true },
      { n: roofBack.n, lines: sheetLines(d + over), thin: true },
    ],
    hiddenIn: ['plan'],
  }
}

/** A lean-to (one-slope) house: the roof falls from the left end to the right end. */
function leanToHouse({ w, d, high, low, over = 5, door, windows, endWindows }) {
  const slope = (high - low) / w
  const zAt = (x) => high - slope * x
  const walls = extrudeY([[0, 0], [w, 0], [w, low], [0, high]], 0, d)
  const l = -over
  const r = w + over
  const roof = extrudeY([[l, zAt(l)], [r, zAt(r)], [r, zAt(r) + ROOF], [l, zAt(l) + ROOF]], -over, d + over)
    .map((f) => ({ ...f, tone: 'roof' }))
  const roofTop = roof.find((f) => f.n[2] > 0.5)
  const lines = []
  for (let i = 1; i < 12; i++) {
    const y = -over + ((d + 2 * over) * i) / 12
    lines.push([[l, y, zAt(l) + ROOF], [r, y, zAt(r) + ROOF]])
  }
  return {
    faces: [...walls, ...roof],
    marks: [
      panel('front', ...door, 0, { fill: 'door', knob: true }),
      ...windows.map((q) => panel('front', ...q, 0, { bars: 2 })),
      ...endWindows.map((q) => panel('end', ...q, w, { bars: 2 })),
      { n: roofTop.n, lines, thin: true },
    ],
    hiddenIn: ['plan'],
  }
}

/** A round village hut: a wall and a cone of thatch that hangs over it. */
function hut() {
  const c = 26
  const wallLow = ring(c, c, 20, 0)
  const wallUp = ring(c, c, 20, 24)
  const eave = ring(c, c, 26, 21)
  const apex = [c, c, 44]
  const k = Math.hypot(26, 23)
  const cone = eave.map((a, i) => {
    const b = eave[(i + 1) % eave.length]
    const mx = (a[0] + b[0]) / 2 - c
    const my = (a[1] + b[1]) / 2 - c
    const m = Math.hypot(mx, my)
    return { p: [a, b, apex], n: [((mx / m) * 23) / k, ((my / m) * 23) / k, 26 / k], smooth: true, tone: 'roof' }
  })
  return {
    faces: [
      ...tube(wallLow, wallUp, c, c),
      { p: wallLow, n: [0, 0, -1] },
      ...cone,
      { p: eave, n: [0, 0, -1], tone: 'roof' },
    ],
    marks: [],
    hiddenIn: ['plan'],
  }
}

/* Dimensions on the isometric picture: from a to b, pushed out by `off`. */
const isoDims = (w, d, h, unit = (v) => `${v} mm`) => [
  { a: [0, 0, 0], b: [w, 0, 0], off: [0, -1, 0], text: unit(w) },
  { a: [w, 0, 0], b: [w, d, 0], off: [1, 0, 0], text: unit(d) },
  { a: [w, d, 0], b: [w, d, h], off: [1, 0, 0], text: unit(h) },
]
const metres = (v) => `${round(v / 10)} m`

/**
 * The solids a note can name. `w`, `d`, `h` are the overall sizes printed on
 * the finished sheet; `vd` adds the smaller sizes a learner needs to draw it.
 */
const SOLID_BUILDERS = {
  box: () => ({ name: 'Box', w: 60, d: 30, h: 40, faces: box(60, 30, 40), dims: isoDims(60, 30, 40) }),
  brick: () => ({ name: 'Brick', w: 69, d: 33, h: 22.5, faces: box(69, 33, 22.5) }),
  lblock: () => ({
    name: 'L-shaped block', w: 60, d: 30, h: 40,
    faces: extrudeY([[0, 0], [60, 0], [60, 15], [20, 15], [20, 40], [0, 40]], 0, 30),
    dims: [
      { a: [0, 0, 0], b: [60, 0, 0], off: [0, -1, 0], text: '60 mm' },
      { a: [60, 0, 0], b: [60, 30, 0], off: [1, 0, 0], text: '30 mm' },
      { a: [60, 30, 0], b: [60, 30, 15], off: [1, 0, 0], text: '15 mm' },
      { a: [0, 0, 0], b: [0, 0, 40], off: [-1, 0, 0], text: '40 mm' },
      { a: [0, 30, 40], b: [20, 30, 40], off: [0, 1, 0], text: '20 mm' },
    ],
    spots: { F: [10, 22], E: [15, 7.5], P: [40, 15] },
    aim: { F: [34, 5], P: [10, 15] },
    vd: [
      { view: 'front', axis: 'x', from: 0, to: 20, text: '20' },
      { view: 'end', axis: 'z', from: 0, to: 15, text: '15' },
    ],
  }),
  steps: () => ({
    name: 'Steps', w: 60, d: 60, h: 45,
    faces: extrudeX([[0, 0], [60, 0], [60, 45], [40, 45], [40, 30], [20, 30], [20, 15], [0, 15]], 0, 60),
    spots: { F: [30, 7.5], E: [42, 14], P: [30, 50] },
    dims: [
      { a: [0, 0, 0], b: [60, 0, 0], off: [0, -1, 0], text: '60 mm' },
      { a: [60, 0, 0], b: [60, 60, 0], off: [1, 0, 0], text: '60 mm' },
      { a: [60, 60, 0], b: [60, 60, 45], off: [1, 0, 0], text: '45 mm' },
      { a: [0, 0, 0], b: [0, 0, 15], off: [-1, 0, 0], text: '15 mm' },
      { a: [0, 40, 45], b: [0, 60, 45], off: [-1, 0, 0], text: '20 mm' },
    ],
  }),
  bridge: () => ({
    name: 'Bridge block', w: 70, d: 40, h: 40,
    faces: drill(extrudeY([[0, 0], [20, 0], [20, 20], [50, 20], [50, 0], [70, 0], [70, 40], [0, 40]], 0, 40), 35, 20, 8, 40, 20),
    spots: { F: [10, 24], E: [20, 20], P: [12, 20] },
    dims: [
      { a: [0, 0, 0], b: [70, 0, 0], off: [0, -1, 0], text: '70 mm' },
      { a: [70, 0, 0], b: [70, 40, 0], off: [1, 0, 0], text: '40 mm' },
      { a: [70, 40, 0], b: [70, 40, 40], off: [1, 0, 0], text: '40 mm' },
    ],
    vd: [
      { view: 'front', axis: 'x', from: 0, to: 20, text: '20' },
      { view: 'front', axis: 'x', from: 20, to: 50, text: '30' },
      { view: 'end', axis: 'z', from: 0, to: 20, text: '20' },
    ],
  }),
  slope: () => ({
    name: 'Block with a sloping cut', w: 36, d: 30, h: 22,
    faces: drill(extrudeY([[0, 0], [10, 12], [26, 12], [36, 0], [36, 22], [0, 22]], 0, 30), 18, 15, 4, 22, 12),
    spots: { F: [18, 17], E: [15, 11], P: [7, 15] },
    dims: [
      { a: [0, 0, 0], b: [36, 0, 0], off: [0, -1, 0], text: '36 mm' },
      { a: [36, 0, 0], b: [36, 30, 0], off: [1, 0, 0], text: '30 mm' },
      { a: [36, 30, 0], b: [36, 30, 22], off: [1, 0, 0], text: '22 mm' },
    ],
    vd: [
      { view: 'front', axis: 'x', from: 0, to: 10, text: '10' },
      { view: 'front', axis: 'x', from: 26, to: 36, text: '10' },
      { view: 'end', axis: 'z', from: 0, to: 12, text: '12' },
    ],
  }),
  fblock: () => ({
    name: 'F-shaped block', w: 42, d: 12, h: 50,
    faces: extrudeY([[0, 0], [12, 0], [12, 14], [42, 14], [42, 26], [12, 26], [12, 38], [42, 38], [42, 50], [0, 50]], 0, 12),
    spots: { F: [6, 30], E: [6, 44], P: [21, 6] },
    dims: [
      { a: [0, 0, 0], b: [0, 0, 50], off: [-1, 0, 0], text: '50 mm' },
      { a: [0, 12, 50], b: [42, 12, 50], off: [0, 1, 0], text: '42 mm' },
      { a: [0, 0, 0], b: [12, 0, 0], off: [0, -1, 0], text: '12 mm' },
      { a: [12, 0, 0], b: [12, 12, 0], off: [1, 0, 0], text: '12 mm' },
    ],
    vd: [
      { view: 'end', axis: 'z', from: 0, to: 14, text: '14' },
      { view: 'end', axis: 'z', from: 14, to: 26, text: '12' },
      { view: 'end', axis: 'z', from: 26, to: 38, text: '12' },
      { view: 'end', axis: 'z', from: 38, to: 50, text: '12' },
    ],
  }),
  tblock: () => ({
    name: 'T-shaped block', w: 60, d: 30, h: 40,
    faces: extrudeY([[20, 0], [40, 0], [40, 25], [60, 25], [60, 40], [0, 40], [0, 25], [20, 25]], 0, 30),
  }),
  wedge: () => ({ name: 'Ramp', w: 60, d: 30, h: 30, faces: extrudeY([[0, 0], [60, 0], [0, 30]], 0, 30) }),
  tin: () => {
    const low = ring(20, 20, 20, 0)
    const up = ring(20, 20, 20, 45)
    return {
      name: 'Tin', w: 40, d: 40, h: 45,
      faces: [...tube(low, up, 20, 20), { p: low, n: [0, 0, -1] }, { p: up, n: [0, 0, 1] }],
    }
  },
  hut: () => ({ name: 'Round hut', w: 52, d: 52, h: 44, ...hut() }),
  house: () => ({
    name: 'House with a ridge roof', w: 90, d: 50, h: 45, unit: metres,
    ...gableHouse({ w: 90, d: 50, wall: 30, top: 45, door: [14, 0, 23, 20], windows: [[56, 9, 74, 21]], endWindows: [[7, 10, 17, 20], [33, 10, 43, 20]] }),
    dims: [
      { a: [0, 0, 0], b: [90, 0, 0], off: [0, -1, 0], text: '9 m' },
      { a: [90, 0, 0], b: [90, 50, 0], off: [1, 0, 0], text: '5 m' },
      { a: [95, 55, 0], b: [95, 55, 45], off: [1, 0, 0], text: '4.5 m' },
    ],
    spots: { F: [39, 12], E: [25, 34], P: [45, 12] },
    vd: [{ view: 'end', axis: 'z', from: 0, to: 30, text: '3 m' }],
  }),
  leanto: () => ({
    name: 'House with a one-slope roof', w: 80, d: 50, h: 35, unit: metres,
    ...leanToHouse({ w: 80, d: 50, high: 35, low: 25, door: [10, 0, 19, 20], windows: [[44, 9, 60, 20]], endWindows: [[17, 9, 33, 19]] }),
    dims: [
      { a: [0, 0, 0], b: [80, 0, 0], off: [0, -1, 0], text: '8 m' },
      { a: [80, 0, 0], b: [80, 50, 0], off: [1, 0, 0], text: '5 m' },
      { a: [0, 0, 0], b: [0, 0, 35], off: [-1, 0, 0], text: '3.5 m' },
      { a: [85, 55, 0], b: [85, 55, 25], off: [1, 0, 0], text: '2.5 m' },
    ],
    spots: { F: [32, 12], E: [8, 12], P: [40, 25] },
    vd: [{ view: 'end', axis: 'z', from: 0, to: 25, text: '2.5 m' }],
  }),
  house2: () => ({
    name: 'House for practice', w: 70, d: 65, h: 40, unit: metres, noHidden: true,
    ...gableHouse({ w: 70, d: 65, wall: 26, top: 40, door: [10, 0, 19, 20], windows: [[42, 8, 60, 19]], endWindows: [[10, 9, 22, 19], [43, 9, 55, 19]], sheets: 16 }),
    dims: [
      { a: [0, 0, 0], b: [70, 0, 0], off: [0, -1, 0], text: '7 m' },
      { a: [70, 0, 0], b: [70, 65, 0], off: [1, 0, 0], text: '6.5 m' },
      { a: [75, 70, 0], b: [75, 70, 40], off: [1, 0, 0], text: '4 m' },
    ],
    spots: { F: [30, 12], E: [32.5, 28], P: [35, 14] },
    vd: [{ view: 'end', axis: 'z', from: 0, to: 26, text: '2.6 m' }],
  }),
}

export const SOLID_KEYS = Object.keys(SOLID_BUILDERS)
const cache = new Map()

/** The solid named `key` with its edges found, or null for an unknown name. */
export function getSolid(key) {
  if (!Object.prototype.hasOwnProperty.call(SOLID_BUILDERS, key)) return null
  if (!cache.has(key)) cache.set(key, finishSolid(key, SOLID_BUILDERS[key]()))
  return cache.get(key)
}

function finishSolid(key, s) {
  const edges = new Map()
  const id = (p) => p.map((v) => round(v, 1e3)).join(',')
  s.faces.forEach((f) => {
    for (const loop of [f.p, ...(f.h || [])]) {
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length]
        const k = [id(a), id(b)].sort().join('|')
        if (!edges.has(k)) edges.set(k, { a, b, faces: [] })
        edges.get(k).faces.push(f)
      })
    }
  })
  const all = s.faces.flatMap((f) => f.p)
  const lim = [0, 1, 2].map((i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))])
  return {
    key, marks: [], dims: [], vd: [], hiddenIn: ['front', 'end', 'plan'],
    unit: (v) => `${round(v)} mm`, ...s, edges: [...edges.values()], lim,
  }
}

/* ─────────────────────────── looking at a solid ─────────────────────────── */

export const ISO_EL = 35.264389682754654
/** Where you stand for each view: the turn from the front, and the height of the eye. */
export const VIEW_ANGLES = Object.freeze({
  front: { az: 0, el: 0, scale: 1 },
  end: { az: 90, el: 0, scale: 1 },
  plan: { az: 0, el: 90, scale: 1 },
  // An isometric DRAWING uses the true lengths along the 30° lines, so the
  // projection is enlarged by √(3/2) to undo its foreshortening.
  iso: { az: 45, el: ISO_EL, scale: Math.sqrt(1.5) },
})

export function viewBasis({ az, el, scale = 1 }) {
  const a = (az * Math.PI) / 180
  const e = (el * Math.PI) / 180
  const [sa, ca, se, ce] = [Math.sin(a), Math.cos(a), Math.sin(e), Math.cos(e)].map((v) => (Math.abs(v) < 1e-12 ? 0 : v))
  return { r: [ca, sa, 0], u: [-sa * se, ca * se, ce], v: [sa * ce, -ca * ce, se], scale }
}

/** A 3-D point on the drawing: x to the right, y UP the page. */
export function projectPoint(p, basis) {
  return [dot(p, basis.r) * basis.scale, dot(p, basis.u) * basis.scale]
}

/** Strictly inside one loop, and at least NEAR away from its outline. */
function insideLoop(q, loop) {
  let odd = false
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = loop[i]
    const [xj, yj] = loop[j]
    const dx = xj - xi
    const dy = yj - yi
    const len2 = dx * dx + dy * dy
    if (len2 > 0) {
      const t = Math.max(0, Math.min(1, ((q[0] - xi) * dx + (q[1] - yi) * dy) / len2))
      if (Math.hypot(q[0] - xi - t * dx, q[1] - yi - t * dy) < NEAR) return 'edge'
    }
    if ((yi > q[1]) !== (yj > q[1]) && q[0] < (dx * (q[1] - yi)) / dy + xi) odd = !odd
  }
  return odd
}
function insideFace(q, pf) {
  if (insideLoop(q, pf.p) !== true) return false
  return pf.h.every((h) => insideLoop(q, h) === false)
}

/** Where the segment a→b is crossed by the outline pieces of the projected faces. */
function cutsAlong(a, b, segs) {
  const ts = [0, 1]
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  for (const [c, d] of segs) {
    const ex = d[0] - c[0]
    const ey = d[1] - c[1]
    const den = dx * ey - dy * ex
    if (Math.abs(den) > 1e-9) {
      const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den
      const s = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den
      if (t > 0 && t < 1 && s > -1e-6 && s < 1 + 1e-6) ts.push(t)
    } else {
      for (const p of [c, d]) {
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2
        if (t > 0 && t < 1) ts.push(t)
      }
    }
  }
  return ts.sort((x, y) => x - y)
}

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/**
 * One view of a solid: filled faces (back to front), outline, hidden detail
 * and the doors, windows and roof sheets drawn on it.
 * `{ fills, solid, dashed, marks, box }`, every line a list of [x, y] points.
 */
export function viewOf(solid, angle, { hidden = true } = {}) {
  const basis = viewBasis(typeof angle === 'string' ? VIEW_ANGLES[angle] : angle)
  const P = (p) => projectPoint(p, basis)
  const faces = solid.faces.map((f) => ({ f, facing: dot(f.n, basis.v), p: f.p.map(P), h: (f.h || []).map((l) => l.map(P)) }))
  // Only faces that point at the eye can hide anything in a closed solid.
  const front = faces.filter((x) => x.facing > 1e-6)
  const segs = front.flatMap((x) => [x.p, ...x.h].flatMap((loop) => loop.map((a, i) => [a, loop[(i + 1) % loop.length]])))
  const covered = (p3) => {
    const q = P(p3)
    return front.some((x) => {
      const t = dot(x.f.n, [x.f.p[0][0] - p3[0], x.f.p[0][1] - p3[1], x.f.p[0][2] - p3[2]]) / x.facing
      return t > 0.02 && insideFace(q, x)
    })
  }

  const seen = []
  const behind = []
  const split = (a3, b3, onSeen, onHidden) => {
    const a = P(a3)
    const b = P(b3)
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < NEAR) return
    const ts = cutsAlong(a, b, segs)
    for (let i = 0; i + 1 < ts.length; i++) {
      if (ts[i + 1] - ts[i] < 1e-5) continue
      const mid = lerp3(a3, b3, (ts[i] + ts[i + 1]) / 2)
      const piece = [P(lerp3(a3, b3, ts[i])), P(lerp3(a3, b3, ts[i + 1]))]
      if (covered(mid)) onHidden?.(piece)
      else onSeen(piece)
    }
  }

  for (const e of solid.edges) {
    const [f1, f2] = e.faces
    if (f2 && f1.smooth && f2.smooth) {
      // A curved wall shows a line only where it turns away from the eye.
      const s1 = dot(f1.n, basis.v) > 1e-6
      const s2 = dot(f2.n, basis.v) > 1e-6
      if (s1 === s2) continue
    } else if (f2 && dot(f1.n, f2.n) > 1 - 1e-6) continue
    split(e.a, e.b, (s) => seen.push(s), (s) => behind.push(s))
  }

  const marks = []
  for (const m of solid.marks) {
    if (dot(m.n, basis.v) < 1e-3) continue
    const lines = []
    const out = m.p ? m.p.map((a, i) => [a, m.p[(i + 1) % m.p.length]]) : []
    for (const [a, b] of [...out, ...m.lines]) split(a, b, (s) => lines.push(s))
    marks.push({ thin: !!m.thin, lines: joinPieces(lines), fill: m.p ? { tone: m.fill, p: m.p.map(P), n: m.n } : null, at: m.p?.[0] })
  }

  const lines = tidyLines(seen, hidden ? behind : [])
  const pts = faces.flatMap((x) => x.p)
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return {
    fills: paintOrder(front, basis).map((x) => ({ tone: faceTone(x.f), p: x.p, h: x.h, face: x.f })),
    marks,
    solid: chain(lines.solid),
    dashed: chain(lines.dashed),
    box: { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) },
  }
}

/** Front faces are always blue, end faces orange, top faces green. */
function faceTone(f) {
  if (f.tone) return f.tone
  const [nx, ny, nz] = f.n.map(Math.abs)
  if (nz >= nx && nz >= ny) return 'plan'
  return ny >= nx ? 'front' : 'end'
}

/** Back-to-front order, decided pair by pair where two faces overlap. */
function paintOrder(front, basis) {
  const n = front.length
  if (n < 2) return front
  const depthAt = (x, q) => {
    // Height above the page of face x at drawing point q.
    const base = [0, 1, 2].map((i) => (basis.r[i] * q[0] + basis.u[i] * q[1]) / basis.scale)
    return dot(x.f.n, [x.f.p[0][0] - base[0], x.f.p[0][1] - base[1], x.f.p[0][2] - base[2]]) / x.facing
  }
  const inner = front.map((x) => {
    const xs = x.p.map((p) => p[0])
    const ys = x.p.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const pts = []
    for (let i = 1; i < 9; i++) for (let j = 1; j < 9; j++) {
      const q = [x0 + ((x1 - x0) * i) / 9.1, y0 + ((y1 - y0) * j) / 9.1]
      if (insideFace(q, x)) pts.push(q)
    }
    return pts
  })
  const over = front.map(() => new Set())
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const q = inner[i].find((p) => insideFace(p, front[j])) || inner[j].find((p) => insideFace(p, front[i]))
    if (!q) continue
    const di = depthAt(front[i], q)
    const dj = depthAt(front[j], q)
    if (Math.abs(di - dj) < 1e-6) continue
    if (di > dj) over[i].add(j); else over[j].add(i)
  }
  const out = []
  const done = new Set()
  const visit = (i, trail) => {
    if (done.has(i) || trail.has(i)) return
    trail.add(i)
    for (const j of over[i]) visit(j, trail)
    done.add(i)
    out.push(front[i])
  }
  for (let i = 0; i < n; i++) visit(i, new Set())
  return out
}

/** Lines that lie on top of each other become one; outline always wins over hidden detail. */
function tidyLines(seen, behind) {
  const rows = new Map()
  const put = (s, kind) => {
    let [a, b] = s
    if (b[0] < a[0] - NEAR || (Math.abs(b[0] - a[0]) <= NEAR && b[1] < a[1])) [a, b] = [b, a]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < NEAR) return
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    const off = a[0] * d[1] - a[1] * d[0]
    const key = `${round(d[0], 1e3)},${round(Math.abs(d[0]) < 1e-3 ? Math.abs(d[1]) : d[1], 1e3)},${round(off, 20)}`
    if (!rows.has(key)) rows.set(key, { d, o: [off * d[1], -off * d[0]], seen: [], behind: [] })
    const t0 = a[0] * d[0] + a[1] * d[1]
    rows.get(key)[kind].push([t0, t0 + len])
  }
  seen.forEach((s) => put(s, 'seen'))
  behind.forEach((s) => put(s, 'behind'))
  const join = (list) => {
    const out = []
    for (const [a, b] of list.slice().sort((x, y) => x[0] - y[0])) {
      const last = out[out.length - 1]
      if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], b)
      else out.push([a, b])
    }
    return out
  }
  const solid = []
  const dashed = []
  for (const r of rows.values()) {
    const at = (t) => [round(r.o[0] + r.d[0] * t), round(r.o[1] + r.d[1] * t)]
    const s = join(r.seen).filter(([a, b]) => b - a > 0.05)
    s.forEach(([a, b]) => solid.push([at(a), at(b)]))
    for (const [a, b] of join(r.behind)) {
      let from = a
      for (const [c, d] of s) {
        if (d <= from || c >= b) continue
        if (c > from + 0.05) dashed.push([at(from), at(c)])
        from = Math.max(from, d)
      }
      if (b > from + 0.05) dashed.push([at(from), at(b)])
    }
  }
  return { solid, dashed }
}

const joinPieces = (pieces) => tidyLines(pieces, []).solid

/** End-to-end pieces of a curve joined into one path, so its dashes stay even. */
function chain(segs) {
  const left = segs.map((s) => s.slice())
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05
  const short = (s) => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) < 6
  const out = []
  while (left.length) {
    const path = left.shift()
    if (short(path)) {
      for (let again = true; again;) {
        again = false
        for (let i = 0; i < left.length; i++) {
          const s = left[i]
          if (!short(s)) continue
          const [head, tail] = [path[0], path[path.length - 1]]
          if (same(tail, s[0])) path.push(s[1])
          else if (same(tail, s[1])) path.push(s[0])
          else if (same(head, s[1])) path.unshift(s[0])
          else if (same(head, s[0])) path.unshift(s[1])
          else continue
          left.splice(i, 1)
          again = true
          break
        }
      }
    }
    out.push(path)
  }
  return out
}

/* ─────────────────────────── drawing on the page ───────────────────────────
   Everything below returns simple shapes in PAGE coordinates (y downwards):
     { k: 'fill', d, tone }   { k: 'line', d, cls }   { k: 'text', x, y, s, cls, anchor, rot }
   ViewsLab.jsx turns them into SVG elements; the picture script in the
   notes build turns the same shapes into the still pictures. */

const flip = (p) => [round(p[0]), round(-p[1])]
const path = (pts, close = false) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('') + (close ? 'Z' : '')
const shift = (pts, [dx, dy]) => pts.map((p) => [p[0] + dx, p[1] + dy])

/** The shapes for one view, moved by `at` (drawing coordinates, y up). */
export function viewShapes(view, at = [0, 0], { fill = true, outline = 'edge' } = {}) {
  const out = []
  const loop = (pts) => path(shift(pts, at).map(flip), true)
  if (fill) {
    for (const f of view.fills) {
      out.push({ k: 'fill', d: loop(f.p) + f.h.map(loop).join(''), tone: f.tone })
      for (const m of view.marks) {
        if (m.fill && onFace(m, f.face)) out.push({ k: 'fill', d: loop(m.fill.p), tone: m.fill.tone })
      }
    }
  }
  for (const m of view.marks) for (const l of m.lines) out.push({ k: 'line', d: path(shift(l, at).map(flip)), cls: m.thin ? 'thin' : 'mark' })
  for (const l of view.dashed) out.push({ k: 'line', d: path(shift(l, at).map(flip)), cls: 'hidden' })
  for (const l of view.solid) out.push({ k: 'line', d: path(shift(l, at).map(flip)), cls: outline })
  return out
}
const onFace = (m, f) => dot(m.fill.n, f.n) > 0.999
  && Math.abs(dot(f.n, [f.p[0][0] - m.at[0], f.p[0][1] - m.at[1], f.p[0][2] - m.at[2]])) < 0.01

/** A dimension line with arrowheads between two page points, its size on top. */
export function dimension(a, b, text, { font = 4.4, away = [0, 0], cls = 'dim' } = {}) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const len = Math.hypot(dx, dy)
  if (len < NEAR) return []
  const [ux, uy] = [dx / len, dy / len]
  const p = [a[0] + away[0], a[1] + away[1]]
  const q = [b[0] + away[0], b[1] + away[1]]
  const reach = Math.hypot(away[0], away[1])
  const out = []
  if (reach > 1) {
    const [ex, ey] = [away[0] / reach, away[1] / reach]
    for (const [s] of [[a], [b]]) {
      out.push({ k: 'line', cls: 'ext', d: path([[s[0] + ex * 1.2, s[1] + ey * 1.2], [s[0] + ex * (reach + 1.4), s[1] + ey * (reach + 1.4)]].map((v) => v.map((n) => round(n)))) })
    }
  }
  out.push({ k: 'line', cls, d: path([p, q].map((v) => v.map((n) => round(n)))) })
  const head = Math.min(font * 0.62, len / 3)
  for (const [t, s] of [[p, 1], [q, -1]]) {
    const back = [t[0] + ux * head * s, t[1] + uy * head * s]
    out.push({ k: 'fill', tone: 'arrow', d: path([t, [back[0] - uy * head * 0.32, back[1] + ux * head * 0.32], [back[0] + uy * head * 0.32, back[1] - ux * head * 0.32]].map((v) => v.map((n) => round(n))), true) })
  }
  let rot = (Math.atan2(dy, dx) * 180) / Math.PI
  // Sizes read from the bottom or from the right-hand edge of the sheet.
  if (rot > 89.9) rot -= 180
  if (rot < -90.1) rot += 180
  // The size sits on the far side of the line from the drawing.
  const nx = reach > 1 ? away[0] / reach : uy
  const ny = reach > 1 ? away[1] / reach : -ux
  const gap = font * 0.8
  out.push({ k: 'text', cls: 'size', s: text, x: round((p[0] + q[0]) / 2 + nx * gap), y: round((p[1] + q[1]) / 2 + ny * gap), anchor: 'middle', rot: round(rot) })
  return out
}

const grow = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
/** The room a list of shapes needs, words included, so no size is ever cut off at the edge of the paper. */
function shapesBox(shapes, font) {
  const xs = []
  const ys = []
  for (const s of shapes) {
    if (s.k !== 'text') {
      if (s.d.includes('A')) continue // the 30° arcs sit inside their own lines
      const n = s.d.match(/-?\d+(\.\d+)?/g).map(Number)
      n.forEach((v, i) => (i % 2 ? ys : xs).push(v))
      continue
    }
    const size = s.cls.startsWith('letter') ? font * 1.35 : font
    const w = String(s.s).length * size * 0.33
    const a = ((s.rot || 0) * Math.PI) / 180
    const [c, d] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]
    xs.push(s.x - w * c - size * 0.6 * d, s.x + w * c + size * 0.6 * d)
    ys.push(s.y - w * d - size * 0.6 * c, s.y + w * d + size * 0.6 * c)
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
const toViewBox = (b, pad) => [round(b[0] - pad), round(b[1] - pad), round(b[2] - b[0] + 2 * pad), round(b[3] - b[1] + 2 * pad)]

/**
 * The isometric picture, with its sizes and/or the F, E and P arrows.
 * `names` writes other letters at the three arrows (F: 'E', E: 'F' puts the
 * front on the right), and `tags` writes a letter or number on a face:
 * `[{ at: [x, y, z], s: 'A' }]`. Both stay one plain colour, since the blue,
 * orange and green would give the answer away.
 * `{ viewBox: [x, y, w, h], shapes, font }`.
 */
export function isoPicture(solid, { dims = false, arrows = null, letters = false, hidden = false, ground = false, names = null, tags = [], fill = true } = {}) {
  const view = viewOf(solid, 'iso', { hidden })
  const basis = viewBasis(VIEW_ANGLES.iso)
  const P = (p) => flip(projectPoint(p, basis))
  let b = [view.box.x0, -view.box.y1, view.box.x1, -view.box.y0]
  const size = Math.max(b[2] - b[0], b[3] - b[1])
  const font = Math.max(3.2, size * 0.056)
  const shapes = viewShapes(view, [0, 0], { fill })
  if (ground) {
    // The two 30° lines and the flat base line they are measured from.
    const o = P([solid.lim[0][1], solid.lim[1][0], 0])
    const L = size * 0.62
    const c = Math.cos(Math.PI / 6)
    shapes.unshift(
      { k: 'line', cls: 'proj', d: path([[round(o[0] - L * c), round(o[1] - L / 2)], o, [round(o[0] + L * c), round(o[1] - L / 2)]]) },
      { k: 'line', cls: 'base', d: path([[round(o[0] - L * c), o[1]], [round(o[0] + L * c), o[1]]]) },
    )
    for (const s of [-1, 1]) {
      const R = L * 0.68
      shapes.push({ k: 'line', cls: 'dim', d: `M${round(o[0] + s * R)} ${o[1]}A${round(R)} ${round(R)} 0 0 ${s > 0 ? 0 : 1} ${round(o[0] + s * R * c)} ${round(o[1] - R / 2)}` })
      shapes.push({ k: 'text', cls: 'size', s: '30°', x: round(o[0] + s * R * 1.13), y: round(o[1] - R * 0.27), anchor: 'middle' })
    }
    b = grow(b, [o[0] - L * c, o[1] - L / 2, o[0] + L * c, o[1]])
  }
  if (dims) {
    const push = size * 0.1
    for (const d of solid.dims) {
      const o = P([0, 0, 0])
      const t = P(d.off)
      const away = [(t[0] - o[0]) * push, (t[1] - o[1]) * push]
      const made = dimension(P(d.a), P(d.b), d.text, { font, away })
      shapes.push(...made)
      for (const s of made) if (s.k === 'text') b = grow(b, [s.x - font * 1.7, s.y - font * 0.9, s.x + font * 1.7, s.y + font * 0.9])
    }
  }
  if (arrows) {
    const [[x0, x1], [y0, y1], [z0, z1]] = solid.lim
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]
    const long = size * 0.2
    // An arrow must end on a face it points at, so a solid with a step can say where.
    const [fx, fz] = solid.aim?.F || [mid[0], mid[2] * 0.8]
    const [px, py] = solid.aim?.P || [mid[0], mid[1]]
    const spots = {
      F: { tip: [fx, y0 - size * 0.05, fz], from: [fx, y0 - size * 0.05 - long, fz], tone: 'front' },
      E: { tip: [x1 + size * 0.05, mid[1], mid[2] * 0.8], from: [x1 + size * 0.05 + long, mid[1], mid[2] * 0.8], tone: 'end' },
      P: { tip: [px, py, z1 + size * 0.05], from: [px, py, z1 + size * 0.05 + long], tone: 'plan' },
    }
    for (const key of arrows) {
      const s = spots[key]
      const [a, z] = [P(s.from), P(s.tip)]
      const made = bigArrow(a, z, font, names ? null : s.tone)
      shapes.push(...made)
      const len = Math.hypot(a[0] - z[0], a[1] - z[1])
      const n = [round(a[0] + ((a[0] - z[0]) / len) * font), round(a[1] + ((a[1] - z[1]) / len) * font)]
      shapes.push({ k: 'text', cls: names ? 'letter' : `letter is-${s.tone}`, s: names ? names[key] : key, x: n[0], y: n[1], anchor: 'middle' })
      b = grow(b, [n[0] - font, n[1] - font, n[0] + font, n[1] + font])
    }
  }
  if (letters) {
    // F, E and P written on the faces themselves, where sizes need the room round the solid.
    const { F = [solid.w / 2, solid.h / 2], E = [solid.d / 2, solid.h / 2], P: top = [solid.w / 2, solid.d / 2] } = solid.spots || {}
    const at = {
      F: [F[0], surface(solid, 'front', F), F[1]], E: [surface(solid, 'end', E), E[0], E[1]], P: [top[0], top[1], surface(solid, 'plan', top)],
    }
    for (const [key, tone] of [['F', 'front'], ['E', 'end'], ['P', 'plan']]) {
      const q = P(at[key])
      shapes.push({ k: 'text', cls: `letter is-${tone}`, s: key, x: q[0], y: q[1], anchor: 'middle' })
    }
  }
  for (const g of tags) {
    const q = P(g.at)
    shapes.push({ k: 'text', cls: 'letter', s: g.s, x: q[0], y: q[1], anchor: 'middle' })
  }
  return { viewBox: toViewBox(grow(b, shapesBox(shapes, font)), font * 0.7), shapes, font: round(font) }
}

/**
 * The same picture for the tap-the-face card: each visible face on its own,
 * with the side of the picture it is on. `front` says which side the F arrow
 * points at, so the learner cannot simply learn "the left one is the front".
 */
export const FACE_ROLES = Object.freeze({
  left: Object.freeze({ left: 'front', right: 'end', top: 'plan' }),
  right: Object.freeze({ left: 'end', right: 'front', top: 'plan' }),
})
export function facePicture(solid, { front = 'left', arrows = true } = {}) {
  const roles = FACE_ROLES[front] || FACE_ROLES.left
  const names = front === 'right' ? { F: 'E', E: 'F', P: 'P' } : { F: 'F', E: 'E', P: 'P' }
  const made = isoPicture(solid, { arrows: arrows ? ['F', 'E', 'P'] : null, names, fill: false })
  const side = { front: 'left', end: 'right', plan: 'top' }
  const faces = viewOf(solid, 'iso', { hidden: false }).fills.map((f) => ({
    d: path(f.p.map(flip), true) + f.h.map((l) => path(l.map(flip), true)).join(''), side: side[f.tone], role: roles[side[f.tone]],
  }))
  return { ...made, faces }
}

/** The nearest face to the eye at one spot of a flat view: its x, y or z. */
function surface(solid, name, [a, b]) {
  const basis = viewBasis(VIEW_ANGLES[name])
  const axis = { front: 1, end: 0, plan: 2 }[name]
  const from = name === 'front' ? [a, 0, b] : name === 'end' ? [0, a, b] : [a, b, 0]
  const hits = solid.faces.filter((f) => dot(f.n, basis.v) > 1e-6 && insideFace([a, b], {
    p: f.p.map((p) => projectPoint(p, basis)), h: (f.h || []).map((l) => l.map((p) => projectPoint(p, basis))),
  })).map((f) => dot(f.n, [f.p[0][0] - from[0], f.p[0][1] - from[1], f.p[0][2] - from[2]]) / f.n[axis])
  if (hits.length === 0) return name === 'front' ? 0 : solid.lim[axis][1]
  return name === 'front' ? Math.min(...hits) : Math.max(...hits)
}

function bigArrow(from, tip, font, tone) {
  const len = Math.hypot(tip[0] - from[0], tip[1] - from[1])
  const [ux, uy] = [(tip[0] - from[0]) / len, (tip[1] - from[1]) / len]
  const w = font * 0.22
  const hw = font * 0.62
  const hl = font * 0.95
  const at = (d, s) => [round(from[0] + ux * d - uy * s), round(from[1] + uy * d + ux * s)]
  return [{ k: 'fill', tone: tone ? `go-${tone}` : 'arrow', d: path([at(0, w), at(len - hl, w), at(len - hl, hw), at(len, 0), at(len - hl, -hw), at(len - hl, -w), at(0, -w)], true) }]
}

/** One flat view on its own, for the answer cards: `{ viewBox, shapes }`. */
export function flatPicture(solid, name, { mirror = false, hidden = true, fill = true } = {}) {
  let view = viewOf(solid, name, { hidden: hidden && solid.hiddenIn.includes(name) })
  if (mirror) view = mirrorView(view)
  return { viewBox: toViewBox([view.box.x0, -view.box.y1, view.box.x1, -view.box.y0], 5), shapes: viewShapes(view, [0, 0], { fill }) }
}
function mirrorView(v) {
  const m = (pts) => pts.map((p) => [-p[0], p[1]])
  return {
    ...v,
    fills: v.fills.map((f) => ({ ...f, p: m(f.p), h: f.h.map(m) })),
    marks: v.marks.map((k) => ({ ...k, lines: k.lines.map(m), fill: k.fill && { ...k.fill, p: m(k.fill.p) } })),
    solid: v.solid.map(m), dashed: v.dashed.map(m),
    box: { ...v.box, x0: -v.box.x1, x1: -v.box.x0 },
  }
}

/* ─────────────────────────── the three-view sheet ─────────────────────────── */

const GAP = 16

/**
 * Where each view goes (drawing coordinates, y up; the front view keeps the
 * solid's own x and z).
 *   First angle: views FLIP to the far side. The plan goes below the front
 *     view, and the view from the right end goes on the LEFT.
 *   Third angle: views STAY on their own side. The plan goes above, and the
 *     view from the right end stays on the RIGHT.
 */
export function sheetLayout(solid, angle) {
  const [[x0, x1], [y0, y1], [z0, z1]] = solid.lim
  const D = y1 - y0
  const third = angle === 'third'
  const planBase = third ? z1 + GAP : z0 - GAP - D
  const endBase = third ? x1 + GAP : x0 - GAP - D
  return {
    third, x0, x1, y0, y1, z0, z1, D,
    front: [0, 0],
    plan: [0, planBase - y0],
    end: [endBase - y0, 0],
    planY: (y) => planBase + (y - y0),
    endX: (y) => endBase + (y - y0),
    corner: third ? [x1, z1] : [x0, z0],
  }
}

const uniq = (list) => [...new Set(list.map((v) => round(v, 10)))].sort((a, b) => a - b)
const ends = (view, i) => uniq([...view.solid, ...view.dashed].flatMap((l) => (l.length > 2 ? [] : l.map((p) => p[i]))))
const extremes = (view, i) => {
  const curved = [...view.solid, ...view.dashed].filter((l) => l.length > 2).map((l) => l.map((p) => p[i]))
  return curved.flatMap((v) => [Math.min(...v), Math.max(...v)])
}
const shared = (a, b) => a.filter((v) => b.some((w) => Math.abs(v - w) < 0.11))

/**
 * The finished sheet in layers, so the block can build it one step at a time:
 *   front · up (projection lines to the plan) · plan · across · fold (45°) ·
 *   carry (plan → 45° → end view) · end · hidden · sizes.
 */
export function sheet(solid, angle, { hidden = true, sizes = true } = {}) {
  const at = sheetLayout(solid, angle)
  const show = (n) => hidden && !solid.noHidden && solid.hiddenIn.includes(n)
  const views = Object.fromEntries(['front', 'end', 'plan'].map((n) => [n, viewOf(solid, n, { hidden: show(n) })]))
  const { x0, x1, z0, z1, third } = at
  const span = Math.max(x1 - x0 + GAP + at.D, z1 - z0 + GAP + at.D)
  const font = round(Math.max(3.4, (span + 26) * 0.036))
  const line = (a, b, cls = 'proj') => ({ k: 'line', cls, d: path([a, b].map(flip)) })

  const all = (v, i) => uniq([...ends(v, i), ...extremes(v, i)])
  const xs = shared(all(views.front, 0), all(views.plan, 0))
  const zs = shared(all(views.front, 1), all(views.end, 1))
  const ys = shared(all(views.plan, 1), all(views.end, 0))
  const topOf = (x) => reachOf(views.front, 0, x, 1, third)
  const sideOf = (z) => reachOf(views.front, 1, z, 0, third)

  const layers = {}
  const noDash = (v) => ({ ...v, dashed: [] })
  layers.front = viewShapes(noDash(views.front), at.front)
  layers.plan = viewShapes(noDash(views.plan), at.plan)
  layers.end = viewShapes(noDash(views.end), at.end)
  layers.up = xs.map((x) => line([x, topOf(x)], [x, at.planY(third ? at.y1 : at.y0)]))
  layers.across = zs.map((z) => line([sideOf(z), z], [at.endX(third ? at.y1 : at.y0), z]))
  const [cx, cz] = at.corner
  const far = GAP + at.D + 4
  layers.fold = [line([cx, cz], third ? [cx + far, cz + far] : [cx - far, cz - far], 'fold')]
  const pAt = third ? [cx + 14, cz + 6] : [cx - 14, cz - 7]
  layers.fold.push({ k: 'text', cls: 'size', s: '45°', x: round(pAt[0]), y: round(-pAt[1]), anchor: 'middle' })
  layers.carry = ys.flatMap((y) => {
    const X = at.endX(y)
    const Y = at.planY(y)
    return [line([third ? x1 : x0, Y], [X, Y]), line([X, Y], [X, third ? z0 : z1])]
  })
  const dashedOnly = (v) => ({ fills: [], marks: [], solid: [], dashed: v.dashed })
  layers.hidden = ['front', 'end', 'plan'].flatMap((n) => viewShapes(dashedOnly(views[n]), at[n], { fill: false }))

  const text = (s, x, y) => ({ k: 'text', cls: 'label', s, x: round(x), y: round(-y), anchor: 'middle' })
  // On a building the upright views carry their exam name.
  const noun = solid.unit === metres ? 'ELEVATION' : 'VIEW'
  const midX = (x0 + x1) / 2
  const endMid = (at.endX(at.y0) + at.endX(at.y1)) / 2
  layers.labels = []
  layers.sizes = []
  const wx0 = 0, wx1 = solid.w, wy1 = solid.d
  const off = font * 1.9
  const row = font * 1.9
  const D2 = (a, b, away, t) => dimension(flip(a), flip(b), t, { font, away: [away[0], -away[1]] })
  const small = (n, axis) => solid.vd.filter((d) => d.view === n && d.axis === axis)
  let low = z0 // lowest thing printed under the front view (third angle)
  let high = z1
  const hasSmall = small('front', 'x').length > 0
  if (sizes) {
    const wOff = off + (hasSmall ? row : 0)
    const zEdge = third ? z0 : z1
    const dir = third ? -1 : 1
    for (const d of small('front', 'x')) layers.sizes.push(...D2([d.from, zEdge], [d.to, zEdge], [0, dir * off], d.text))
    layers.sizes.push(...D2([wx0, zEdge], [wx1, zEdge], [0, dir * wOff], solid.unit(solid.w)))
    if (third) low = z0 - wOff - font * 1.2; else high = z1 + wOff + font * 1.2
    // Height beside the front view, on the side away from the end view.
    const hx = third ? x0 : x1
    const hd = third ? -off : off
    layers.sizes.push(...D2([hx, 0], [hx, solid.h], [hd, 0], solid.unit(solid.h)))
    layers.sizes.push(...D2([hx, at.planY(0)], [hx, at.planY(wy1)], [hd, 0], solid.unit(solid.d)))
    const ex = third ? at.endX(at.y1) : at.endX(at.y0)
    for (const d of small('end', 'z')) layers.sizes.push(...D2([ex, d.from], [ex, d.to], [third ? off : -off, 0], d.text))
  }
  if (third) {
    layers.labels.push(text(`FRONT ${noun}`, midX, low - font * (sizes ? 0.8 : 1.2)), text(`END ${noun}`, endMid, z0 - font * 1.2), text('PLAN', midX, at.planY(at.y1) + font * 1.1))
  } else {
    layers.labels.push(text(`FRONT ${noun}`, midX, high + font * (sizes ? 0.8 : 1.1)), text(`END ${noun}`, endMid, z1 + font * 1.1), text('PLAN', midX, at.planY(at.y0) - font * 1.2))
  }
  const xsAll = [x0, x1, at.endX(at.y0), at.endX(at.y1)]
  const ysAll = [z0, z1, at.planY(at.y0), at.planY(at.y1), low - font * 1.6, high + font * 1.6]
  const side = off + font * 1.4
  const b = [Math.min(...xsAll) - (third || small('end', 'z').length ? side : 2), -(Math.max(...ysAll) + (third ? font * 1.6 : 0)), Math.max(...xsAll) + (!third || small('end', 'z').length ? side : 2), -(Math.min(...ysAll) - (third ? 0 : font * 1.8))]
  return { viewBox: toViewBox(grow(b, shapesBox(Object.values(layers).flat(), font)), 3), layers, font, layout: at, views, hasHidden: layers.hidden.length > 0 }
}

/** How far the front view reaches at x (or at height z) towards the next view. */
function reachOf(view, i, value, j, towardsHigh) {
  const hits = view.solid.flatMap((l) => l.slice(1).flatMap((q, n) => {
    const p = l[n]
    const [lo, hi] = [Math.min(p[i], q[i]), Math.max(p[i], q[i])]
    if (value < lo - 0.11 || value > hi + 0.11) return []
    if (hi - lo < 0.11) return [p[j], q[j]]
    const t = Math.max(0, Math.min(1, (value - p[i]) / (q[i] - p[i])))
    return [p[j] + (q[j] - p[j]) * t]
  }))
  if (hits.length === 0) return towardsHigh ? view.box.y1 : view.box.y0
  return towardsHigh ? Math.max(...hits) : Math.min(...hits)
}

/** The steps of drawing a sheet: what to do, in words, and which layers appear. */
export function sheetSteps(solid, angle) {
  const third = angle === 'third'
  const s = sheet(solid, angle)
  const u = solid.unit
  const steps = [
    { add: ['front'], say: `Draw the **front view** (front elevation) ${third ? 'near the bottom left' : 'near the top right'} of your paper: ${u(solid.w)} long and ${u(solid.h)} high. This is the view you see from F.` },
    { add: ['up'], say: `Draw thin **projection lines** straight ${third ? 'up' : 'down'} from every corner of the front view. They fix how long the plan is.` },
    { add: ['plan'], say: `Draw the **plan** between those lines, ${third ? 'above' : 'below'} the front view. It is ${u(solid.d)} wide, and just as long as the front view.` },
    { add: ['across'], say: `Now draw thin lines straight across to the **${third ? 'right' : 'left'}** from every corner of the front view. They fix how high the end view is.` },
    { add: ['fold'], say: `Use your 45° set square. Draw a **45° line** from the ${third ? 'top right' : 'bottom left'} corner of the front view, going ${third ? 'up to the right' : 'down to the left'}.` },
    { add: ['carry'], say: `From every corner of the plan, draw a thin line across to the 45° line, then turn and go straight ${third ? 'down' : 'up'}. The 45° line carries the width round the corner.` },
    { add: ['end'], say: `Draw the **end view** (end elevation) where the thin lines cross. It is ${u(solid.d)} wide and ${u(solid.h)} high.` },
  ]
  if (s.hasHidden) steps.push({ add: ['hidden'], say: 'Put in the **hidden detail** with short dashes: every edge you know is there but cannot see from that side.' })
  steps.push({ add: ['labels', 'sizes'], say: 'Go over the outlines with a dark, sharp line. Write the **name of each view** and the **sizes**. Leave the projection lines thin and light.' })
  return steps
}

/** Building the isometric box itself, from the base line up. */
export function isoBuildSteps(w = 60, d = 30, h = 40) {
  const basis = viewBasis(VIEW_ANGLES.iso)
  const P = (x, y, z) => flip(projectPoint([x - w, y, z], basis))
  const c = Math.cos(Math.PI / 6)
  const L = Math.max(w, d) * 1.18
  const o = P(w, 0, 0)
  const ln = (a, b, cls) => ({ k: 'line', cls, d: path([a, b]) })
  const font = 4.6
  const tick = (p) => ({ k: 'fill', tone: 'dot', d: path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [round(p[0] + i), round(p[1] + j)]), true) })
  const A = P(0, 0, 0), B = P(w, d, 0), T = P(w, 0, h), At = P(0, 0, h), Bt = P(w, d, h), Ct = P(0, d, h)
  const dimAt = (a, b, s, away) => dimension(a, b, s, { font, away })
  const steps = [
    { say: 'Draw a thin, flat **base line** with the T-square. Mark a point near the middle. This is the corner nearest to you.', shapes: [ln([round(o[0] - L), o[1]], [round(o[0] + L), o[1]], 'base'), tick(o)] },
    {
      say: 'Put the **30° / 60° set square** on the T-square. From the point, draw one thin line at **30°** to the left and one at **30°** to the right.',
      shapes: [ln(o, [round(o[0] - L * c), round(o[1] - L / 2)], 'proj'), ln(o, [round(o[0] + L * c), round(o[1] - L / 2)], 'proj'),
        { k: 'text', cls: 'size', s: '30°', x: round(o[0] - 27), y: round(o[1] - 6), anchor: 'middle' }, { k: 'text', cls: 'size', s: '30°', x: round(o[0] + 27), y: round(o[1] - 6), anchor: 'middle' }],
    },
    { say: 'Draw a thin **upright line** from the same point.', shapes: [ln(o, [o[0], round(o[1] - h * 1.25)], 'proj')] },
    {
      say: `Measure the **real sizes** along the three lines: length ${w} mm on the left line, width ${d} mm on the right line and height ${h} mm up the middle.`,
      shapes: [tick(A), tick(B), tick(T), ...dimAt(A, o, `${w}`, [-4.5, 7.8]), ...dimAt(o, B, `${d}`, [4.5, 7.8])],
    },
    { say: `Draw upright lines from the two outside marks, ${h} mm high. All upright edges stay **upright**.`, shapes: [ln(A, At, 'edge'), ln(B, Bt, 'edge'), ln(o, T, 'edge')] },
    { say: 'Join the tops. Each top edge is **parallel** to the edge below it, so it is at 30° too.', shapes: [ln(At, T, 'edge'), ln(T, Bt, 'edge')] },
    { say: 'Close the top with two more 30° lines. They meet at the back corner.', shapes: [ln(At, Ct, 'edge'), ln(Bt, Ct, 'edge')] },
    { say: 'Go over the edges of the box with a dark line. Leave the building lines thin and light. Your isometric box is done!', shapes: [ln(A, o, 'edge'), ln(o, B, 'edge')] },
  ]
  return { viewBox: toViewBox(grow([o[0] - L, Ct[1], o[0] + L, o[1] + 14], shapesBox(steps.flatMap((s) => s.shapes), font)), 4), steps, font }
}
