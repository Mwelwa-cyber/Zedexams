/**
 * Label It — the decisions behind the labelling game, kept free of React and
 * Firebase so they test under plain node (scripts/test-label-it.mjs).
 *
 * A round is one diagram: the learner places every name, presses Check, fixes
 * any red box and checks again until all are right. Only the FIRST check
 * scores, so trying every name in every box does not earn points. A map round
 * then asks its exam-style questions, one try each.
 *
 * The map is drawn from the same datasets as Know Zambia
 * (src/data/zambiaGeography.js); this module turns them into SVG layers and
 * finds the point each label box points at. The data is passed in rather than
 * imported, so a test can hand in a small fixture.
 */
import { project } from './knowZambiaCore.js'

export const POINTS_PER_ANSWER = 10

/* ── Placing names ─────────────────────────────────────────────── */

/**
 * The name bank, in alphabetical order. Box order would give the answers
 * away, which is why the notes' label exercise sorts the same way.
 */
export function bankOrder(items) {
  return [...(items || [])].sort((a, b) => String(a.label).localeCompare(String(b.label)))
}

/**
 * Put `itemId` in `slotId`. A name sits in one box at a time, so it leaves
 * any box it was in; a name already in `slotId` goes back to the bank.
 * Returns a new object and never changes the one passed in.
 */
export function placeLabel(placed, slotId, itemId) {
  const next = {}
  for (const [slot, item] of Object.entries(placed || {})) {
    if (item !== itemId && slot !== slotId) next[slot] = item
  }
  next[slotId] = itemId
  return next
}

/** Take the name out of `slotId`, back to the bank. */
export function clearSlot(placed, slotId) {
  const next = { ...(placed || {}) }
  delete next[slotId]
  return next
}

/** The items still in the bank, in bank order. */
export function unplacedItems(items, placed) {
  const used = new Set(Object.values(placed || {}))
  return bankOrder(items).filter((item) => !used.has(item.id))
}

/**
 * Mark every box. A box is right when it holds its own item.
 * `marks[slotId]` is 'ok', 'no', or 'empty'.
 */
export function markPlacement(items, placed) {
  const marks = {}
  let correct = 0
  for (const item of items || []) {
    const got = placed?.[item.id]
    if (!got) marks[item.id] = 'empty'
    else if (got === item.id) {
      marks[item.id] = 'ok'
      correct += 1
    } else marks[item.id] = 'no'
  }
  const total = (items || []).length
  return { marks, correct, total, allRight: total > 0 && correct === total }
}

/**
 * The picture list's progress: how many pictures are done, the stars earned
 * out of three each, and which picture is up next (the first not done yet).
 * `done` maps a diagram id to its best stars; anything else in it is ignored.
 */
export function chooserProgress(diagrams, done) {
  const list = Array.isArray(diagrams) ? diagrams : []
  let finished = 0
  let stars = 0
  let nextId = null
  for (const d of list) {
    const got = cleanStars(done?.[d.id])
    if (got > 0) {
      finished += 1
      stars += got
    } else if (nextId === null) nextId = d.id
  }
  return { finished, total: list.length, stars, starsTotal: list.length * 3, nextId }
}

/** A saved star count as a whole number from 0 to 3; anything else is 0. */
export function cleanStars(value) {
  const n = Math.floor(Number(value))
  return n >= 1 && n <= 3 ? n : 0
}

/** Best stars per picture, read back from what the device kept. Never throws. */
export function readDone(raw) {
  let parsed = raw
  if (typeof raw === 'string') {
    try { parsed = JSON.parse(raw) } catch { return {} }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const out = {}
  for (const [id, value] of Object.entries(parsed)) {
    const stars = cleanStars(value)
    if (stars > 0) out[id] = stars
  }
  return out
}

/** "Social Studies" / "Science" for a picture's subject tag. */
export function subjectTag(subject) {
  const key = String(subject || '').toLowerCase()
  if (key === 'social' || key === 'social-studies' || key === 'social_studies') return 'Social Studies'
  if (!key) return ''
  return key.charAt(0).toUpperCase() + key.slice(1).replace(/[-_]+/g, ' ')
}

/** True once every box holds a name, which is when Check makes sense. */
export function allPlaced(items, placed) {
  return (items || []).every((item) => Boolean(placed?.[item.id]))
}

/* ── The map ───────────────────────────────────────────────────── */

/**
 * The map's layers in viewBox units: province outlines, rivers as polyline
 * point strings, lakes as rotated ellipses.
 */
export function mapLayers({ geo, facts }) {
  const projection = geo?.projection
  const provinces = Object.entries(geo?.provinces || {}).map(([code, p]) => ({ code, d: p.d }))
  const rivers = (facts?.water?.rivers || []).map((r) => ({
    id: r.id,
    points: (r.waypoints || [])
      .map(([lon, lat]) => project(projection, lon, lat).map((n) => round2(n)).join(','))
      .join(' '),
  }))
  const lakes = (facts?.water?.lakes || []).map((l) => {
    const [x, y] = project(projection, l.lon, l.lat)
    return { id: l.id, x: round2(x), y: round2(y), rx: l.rx, ry: l.ry, rot: l.rot || 0 }
  })
  return { provinces, rivers, lakes }
}

/**
 * The point, in viewBox units, that a box points at, or null when the dataset
 * has no such feature (isValidDiagram turns that into a failed test).
 */
export function featurePoint(at, { geo, facts, physical }) {
  if (!at) return null
  const projection = geo?.projection
  const fromLonLat = (lon, lat) => project(projection, lon, lat).map(round2)
  if (at.lake) {
    const lake = (facts?.water?.lakes || []).find((l) => l.id === at.lake)
    return lake ? fromLonLat(lake.lon, lake.lat) : null
  }
  if (at.falls) {
    const falls = (physical?.falls || []).find((f) => f.id === at.falls)
    return falls ? fromLonLat(falls.lon, falls.lat) : null
  }
  if (at.town) {
    const town = (facts?.capitals || []).find((c) => c.town === at.town)
    return town ? fromLonLat(town.lon, town.lat) : null
  }
  if (at.province) {
    // `c` is the province's pole of inaccessibility, the point Know Zambia
    // names it at: the middle of a bounding box can fall in a neighbour.
    const c = geo?.provinces?.[at.province]?.c
    return Array.isArray(c) ? [c[0], c[1]] : null
  }
  if (at.river) {
    const river = (facts?.water?.rivers || []).find((r) => r.id === at.river)
    const wp = river?.waypoints?.[at.waypoint ?? 0]
    return wp ? fromLonLat(wp[0], wp[1]) : null
  }
  return null
}

/** A map box's centre as percentages of the drawn map, for absolute CSS positioning. */
export function boxPercent(box, viewBox) {
  return {
    left: round2(((box[0] - viewBox.x) / viewBox.w) * 100),
    top: round2(((box[1] - viewBox.y) / viewBox.h) * 100),
  }
}

/* ── Where the boxes go ────────────────────────────────────────── */

/**
 * The box sizes the layout works to. Pixel values are the CSS ones in
 * gamesProto.css (.lhx-li-slot, .lhx-li-mark) and must move with them.
 * `refWidth` is the narrowest picture laid out for: a 320px phone less the
 * page's 18px sides and the frame's 2px border. A layout that fits there fits
 * every wider picture, because the box and its text grow with the picture
 * while the border and padding do not.
 */
export const SLOT = Object.freeze({
  border: 2, // px, each side
  padX: 2, // px, left and right
  air: 0, // px kept above and below the text, beyond the line's own leading
  lineHeight: 1.15,
  maxFont: 13, // px, the font stops growing here on a wide screen
  maxHeight: 44, // px, nor does a box grow taller than this
  mark: 15, // px, the ✓ / ✗ disc beside a checked box
  markGap: 2, // px between the box and its disc
  refWidth: 280,
  gapShare: 0.9, // a box takes at most this share of the gap to its nearest neighbour
  edge: 0.005, // keep this share of the picture clear at its edges
  textSafety: 1.08, // headroom over Lexend's widths for a fallback font
})

// Advance widths of Lexend at 500 (the box's font), in em, read from the
// font file. Anything else counts as a wide glyph.
const GLYPH_EM = {
  a: 0.642, b: 0.64, c: 0.539, d: 0.641, e: 0.586, f: 0.393, g: 0.656, h: 0.609, i: 0.293, j: 0.283,
  k: 0.589, l: 0.27, m: 0.936, n: 0.609, o: 0.624, p: 0.641, q: 0.64, r: 0.421, s: 0.485, t: 0.389,
  u: 0.618, v: 0.584, w: 0.812, x: 0.578, y: 0.595, z: 0.507,
  A: 0.698, B: 0.688, C: 0.684, D: 0.757, E: 0.625, F: 0.608, G: 0.771, H: 0.768, I: 0.505, J: 0.65,
  K: 0.734, L: 0.602, M: 0.869, N: 0.798, O: 0.793, P: 0.644, Q: 0.793, R: 0.697, S: 0.627, T: 0.604,
  U: 0.749, V: 0.714, W: 0.995, X: 0.692, Y: 0.67, Z: 0.668, ' ': 0.294, '-': 0.413, "'": 0.221,
}
const OTHER_GLYPH_EM = 0.9

/** How wide `text` is in the box's font, in em, before `textSafety`. */
export function textEm(text) {
  let em = 0
  for (const ch of String(text || '')) em += GLYPH_EM[ch] ?? OTHER_GLYPH_EM
  return em
}

/**
 * The widest line, in em, when `label` is set on `lines` lines (1 or 2) and
 * breaks only at a space. A browser wraps greedily, which never needs more
 * lines than the best split, so a box as wide as this holds the label in
 * `lines` lines or fewer.
 */
export function labelLinesEm(label, lines) {
  const text = String(label || '')
  if (lines < 2) return textEm(text)
  let best = textEm(text)
  for (let i = text.indexOf(' '); i !== -1; i = text.indexOf(' ', i + 1)) {
    best = Math.min(best, Math.max(textEm(text.slice(0, i)), textEm(text.slice(i + 1))))
  }
  return best
}

/**
 * Where every box sits and how big it is, so that no two boxes overlap and
 * none leaves the picture, from a 320px phone to a desktop.
 *
 * The boxes grow with the picture, the way the notes' own label exercise
 * sizes them: a box is `boxWidth`% of the picture wide, and as tall as the gap
 * to its closest neighbour in the same column allows. The text size is the
 * largest at which every name in the diagram fits every box (a learner can
 * put any name in any box), on one line or, where the box has the height,
 * two. On a wide screen the text stops at SLOT.maxFont.
 *
 * Returns, as percentages of the picture: `width`, `height`, and per item id
 * the box's left edge (`left`) and the height of its middle (`middle`), with
 * `markSide`, the side its ✓ / ✗ goes, which faces the middle of the picture
 * so it stays on the picture. A box stays put while it shakes, so it is
 * placed by its corner rather than centred with a transform.
 * `font` is in cqi, 1% of the picture's width; `lines` is how many lines the
 * longest name may take.
 */
export function slotLayout(diagram, viewBox) {
  const d = diagram || {}
  const items = Array.isArray(d.items) ? d.items : []
  const isMap = d.kind === 'map'
  const aspect = isMap ? viewBox.h / viewBox.w : d.height / d.width // picture height in picture widths
  const width = (d.boxWidth || 22) / 100
  const px = 1 / SLOT.refWidth
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi)

  const centres = items.map((item) => {
    const [cx, cy] = isMap
      ? (({ left, top }) => [left / 100, top / 100])(boxPercent(item.box, viewBox))
      : [item.x, item.y]
    return [clamp(cx, width / 2 + SLOT.edge, 1 - width / 2 - SLOT.edge), cy]
  })

  // The closest two boxes that share a column, in picture widths.
  let gap = Infinity
  for (let i = 0; i < centres.length; i++) {
    for (let j = i + 1; j < centres.length; j++) {
      if (Math.abs(centres[i][0] - centres[j][0]) < width) {
        gap = Math.min(gap, Math.abs(centres[i][1] - centres[j][1]) * aspect)
      }
    }
  }
  // A box takes all the height it has, for the biggest target a finger can hit.
  const room = Math.min(gap * SLOT.gapShare, aspect * 0.25)
  const inner = width - 2 * (SLOT.border + SLOT.padX) * px
  const frame = 2 * (SLOT.border + SLOT.air) * px

  let best = { font: 0, lines: 1 }
  for (const lines of [1, 2]) {
    const em = Math.max(0, ...items.map((item) => labelLinesEm(item.label, lines))) * SLOT.textSafety
    const font = Math.min(em ? inner / em : Infinity, (room - frame) / (lines * SLOT.lineHeight))
    if (font > best.font) best = { font, lines }
  }
  const height = room

  const halfH = height / aspect / 2
  const boxes = {}
  items.forEach((item, i) => {
    const [cx, cy] = centres[i]
    boxes[item.id] = {
      left: round2((cx - width / 2) * 100),
      middle: round2(clamp(cy, halfH + SLOT.edge, 1 - halfH - SLOT.edge) * 100),
      markSide: cx < 0.5 ? 'right' : 'left',
    }
  })
  return {
    width: round2(width * 100),
    height: round2((height / aspect) * 100),
    font: Math.floor(best.font * 1000) / 10,
    lines: best.lines,
    boxes,
  }
}

/**
 * The compass direction from one point to another on the map, as an exam
 * would name it. Up the map is north. Used by the tests to check that the
 * direction question's answer is what the map actually shows.
 */
export function compassDirection(from, to) {
  const dx = to[0] - from[0]
  const dy = from[1] - to[1] // the map's y grows southwards
  // Bearing clockwise from north, then the nearest of the eight points.
  const bearing = (Math.atan2(dx, dy) * 180) / Math.PI
  const points = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west']
  return points[((Math.round(bearing / 45) % 8) + 8) % 8]
}

/* ── Scoring ───────────────────────────────────────────────────── */

/** Stars for a round: 3 at 90% or better, 2 at 60%, otherwise 1. */
export function starsFor(correct, total) {
  if (!total) return 1
  const share = correct / total
  if (share >= 0.9) return 3
  if (share >= 0.6) return 2
  return 1
}

/**
 * The result handed to useGameFinish. `labelsRight` counts boxes right at the
 * first check; `questionsRight` counts questions right at the first answer.
 */
export function roundResult({ game, labelsRight, labelsTotal, questionsRight = 0, questionsTotal = 0, bestStreak = 0, timeSpent = 0 }) {
  const int = (n) => Math.max(0, Math.floor(Number(n) || 0))
  const correct = int(labelsRight) + int(questionsRight)
  const total = int(labelsTotal) + int(questionsTotal)
  const wrong = Math.max(0, total - correct)
  return {
    game,
    score: correct * POINTS_PER_ANSWER,
    correct,
    wrong,
    accuracy: total ? Math.round((correct / total) * 100) : 0,
    bestStreak: int(bestStreak),
    timeSpent: int(timeSpent),
  }
}

/* ── Checking the content ──────────────────────────────────────── */

/**
 * Every problem with a diagram, as sentences; an empty list means it is fine.
 * `data` is { geo, facts, physical } and is needed for map diagrams only.
 */
export function diagramProblems(diagram, data = {}) {
  const problems = []
  const d = diagram || {}
  if (!d.id) problems.push('a diagram has no id')
  if (!d.title) problems.push(`${d.id}: no title`)
  const items = Array.isArray(d.items) ? d.items : []
  if (items.length < 4) problems.push(`${d.id}: only ${items.length} boxes`)
  const ids = new Set()
  const labels = new Set()
  for (const item of items) {
    if (!item.id || !item.label) problems.push(`${d.id}: a box has no id or label`)
    if (ids.has(item.id)) problems.push(`${d.id}: box id "${item.id}" is used twice`)
    if (labels.has(item.label)) problems.push(`${d.id}: label "${item.label}" is used twice`)
    ids.add(item.id)
    labels.add(item.label)
    if (d.kind === 'picture') {
      if (!(item.x > 0 && item.x < 1 && item.y > 0 && item.y < 1)) problems.push(`${d.id}: "${item.label}" sits outside the picture`)
    } else if (d.kind === 'map') {
      if (!featurePoint(item.at, data)) problems.push(`${d.id}: "${item.label}" points at nothing in the map data`)
      if (!Array.isArray(item.box) || item.box.length !== 2) problems.push(`${d.id}: "${item.label}" has no box position`)
    }
  }
  if (d.kind === 'picture' && !(d.src && d.width > 0 && d.height > 0 && d.alt)) {
    problems.push(`${d.id}: a picture diagram needs src, width, height and alt`)
  }
  if (d.kind !== 'picture' && d.kind !== 'map') problems.push(`${d.id}: unknown kind "${d.kind}"`)
  for (const letter of d.letters || []) {
    if (!featurePoint(letter.at, data)) problems.push(`${d.id}: letter ${letter.letter} points at nothing in the map data`)
  }
  for (const q of d.questions || []) {
    if (!q.id || !q.question) problems.push(`${d.id}: a question has no id or wording`)
    if (!Array.isArray(q.options) || q.options.length !== 4) problems.push(`${d.id}: "${q.id}" needs four options`)
    else if (!q.options.includes(q.answer)) problems.push(`${d.id}: "${q.id}" answer is not one of its options`)
    else if (new Set(q.options).size !== 4) problems.push(`${d.id}: "${q.id}" repeats an option`)
    if (!q.why) problems.push(`${d.id}: "${q.id}" has no explanation`)
  }
  return problems
}

export function isValidDiagram(diagram, data) {
  return diagramProblems(diagram, data).length === 0
}

function round2(n) {
  return Math.round(n * 100) / 100
}
