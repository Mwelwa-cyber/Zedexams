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
