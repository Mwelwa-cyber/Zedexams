/**
 * Editing the rings of a "tick on the paper" question in the Quiz Editor. Pure.
 *
 * The rings used to be editable only in Past Paper Studio, so a ring that sat
 * a few millimetres off its printed letter meant deleting the question and
 * making it again. The editor card can now move a ring, add one, remove one,
 * and change their size and shape.
 *
 * Three rules, the same ones lib/mcqOptions.js holds for ordinary options:
 *
 * 1. ONE RING PER OPTION. A tick-page question's options are the letters of
 *    its rings, so every patch that changes how many rings there are rewrites
 *    `options` to match ("A".."F"). The two can never disagree after an edit.
 *
 * 2. THE ANSWER FOLLOWS ITS RING. `correctAnswer` is an index, so removing a
 *    ring above the correct one shifts the index down.
 *
 * 3. THE CORRECT RING CANNOT BE REMOVED. A blank answer is stored as 0 on
 *    save, which would come back as "A is correct" without anyone choosing A.
 *
 * Each function returns a PATCH ({ field: value }) for the card to apply
 * through its per-field setter, or null when the change is not allowed or
 * would change nothing. Coordinates are page fractions (see tickPageCore.js).
 */
import {
  normalizeTickPage,
  tickLetter,
  tidyZones,
  TICK_MIN_ZONES,
  TICK_MAX_ZONES,
  TICK_ZONE_SIZE_BOUNDS,
  TICK_ZONE_SHAPES,
} from '../../../utils/tickPageCore.js'

/** How far one arrow-key press moves a ring (fraction of the page). */
export const RING_NUDGE = 0.005
export const RING_NUDGE_LARGE = 0.02

const clamp01 = n => Math.max(0, Math.min(1, n))
const round4 = n => Math.round(n * 10000) / 10000

function tickOf(question) {
  return normalizeTickPage(question?.tickPage)
}

function correctIndexOf(question) {
  return Number.isInteger(question?.correctAnswer) ? question.correctAnswer : null
}

function lettersFor(count) {
  return Array.from({ length: count }, (_, i) => tickLetter(i))
}

// Rebuild through normalizeTickPage so an edit can never store a shape the
// learner's card would refuse to draw.
function withZones(tick, zones, extra = {}) {
  return normalizeTickPage({ ...tick, ...extra, zones })
}

/** A pointer position inside the page box → a page fraction, clamped. */
export function pointToFraction(rect, clientX, clientY) {
  const width = Number(rect?.width)
  const height = Number(rect?.height)
  if (!(width > 0) || !(height > 0)) return null
  return {
    x: round4(clamp01((clientX - rect.left) / width)),
    y: round4(clamp01((clientY - rect.top) / height)),
  }
}

/** Patch that moves ring `index` to `point`, or null when nothing would change. */
export function moveRingPatch(question, index, point) {
  const tick = tickOf(question)
  if (!tick || !Number.isInteger(index) || index < 0 || index >= tick.zones.length) return null
  const x = Number(point?.x)
  const y = Number(point?.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  const next = { x: round4(clamp01(x)), y: round4(clamp01(y)) }
  if (next.x === tick.zones[index].x && next.y === tick.zones[index].y) return null
  const tickPage = withZones(tick, tick.zones.map((z, i) => (i === index ? next : z)))
  return tickPage ? { tickPage } : null
}

/** Patch that moves ring `index` by a step (arrow keys). */
export function nudgeRingPatch(question, index, dx, dy) {
  const tick = tickOf(question)
  if (!tick || !tick.zones[index]) return null
  return moveRingPatch(question, index, { x: tick.zones[index].x + dx, y: tick.zones[index].y + dy })
}

export function canAddRing(question) {
  const tick = tickOf(question)
  return Boolean(tick) && tick.zones.length < TICK_MAX_ZONES
}

/**
 * Where a new ring starts: one more step along the line the last two make, so
 * a column of A–C gets its D underneath. If that would leave the page, it
 * starts in the middle for the admin to drag.
 */
export function nextRingPosition(zones) {
  const last = zones[zones.length - 1]
  const prev = zones[zones.length - 2]
  if (last && prev) {
    const x = last.x + (last.x - prev.x)
    const y = last.y + (last.y - prev.y)
    const moved = x !== last.x || y !== last.y
    if (moved && x >= 0.02 && x <= 0.98 && y >= 0.02 && y <= 0.98) return { x: round4(x), y: round4(y) }
  }
  return { x: 0.5, y: 0.5 }
}

/** Patch that adds one ring (and its option letter), or null at the maximum. */
export function addRingPatch(question, point = null) {
  const tick = tickOf(question)
  if (!tick || !canAddRing(question)) return null
  const at = point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y))
    ? { x: Number(point.x), y: Number(point.y) }
    : nextRingPosition(tick.zones)
  const tickPage = withZones(tick, [...tick.zones, at])
  if (!tickPage) return null
  return { tickPage, options: lettersFor(tickPage.zones.length) }
}

/**
 * Why ring `index` cannot be removed, or null when it can.
 * 'not-tick' | 'min' | 'range' | 'correct'
 */
export function removeRingBlocker(question, index) {
  const tick = tickOf(question)
  if (!tick) return 'not-tick'
  if (tick.zones.length <= TICK_MIN_ZONES) return 'min'
  if (!Number.isInteger(index) || index < 0 || index >= tick.zones.length) return 'range'
  if (correctIndexOf(question) === index) return 'correct'
  return null
}

/** Plain words for a blocker, for the button's title. */
export function removeRingBlockerMessage(blocker) {
  if (blocker === 'min') return `A question needs at least ${TICK_MIN_ZONES} rings.`
  if (blocker === 'correct') return 'This is the correct answer. Choose another correct answer first.'
  return ''
}

/** Patch that removes ring `index`, or null when that is not allowed. */
export function removeRingPatch(question, index) {
  if (removeRingBlocker(question, index)) return null
  const tick = tickOf(question)
  const tickPage = withZones(tick, tick.zones.filter((_, i) => i !== index))
  if (!tickPage) return null
  const patch = { tickPage, options: lettersFor(tickPage.zones.length) }
  const correct = correctIndexOf(question)
  if (correct != null && correct > index) patch.correctAnswer = correct - 1
  return patch
}

/** Patch that sets the ring size (fraction of page width), clamped to bounds. */
export function ringSizePatch(question, size) {
  const tick = tickOf(question)
  const n = Number(size)
  if (!tick || !Number.isFinite(n)) return null
  const zoneSize = round4(Math.max(TICK_ZONE_SIZE_BOUNDS.min, Math.min(TICK_ZONE_SIZE_BOUNDS.max, n)))
  if (zoneSize === tick.zoneSize) return null
  return { tickPage: withZones(tick, tick.zones, { zoneSize }) }
}

/** Patch that sets the mark's shape ('circle' | 'box'). */
export function ringShapePatch(question, shape) {
  const tick = tickOf(question)
  if (!tick || !TICK_ZONE_SHAPES.includes(shape) || shape === tick.zoneShape) return null
  return { tickPage: withZones(tick, tick.zones, { zoneShape: shape }) }
}

/** Patch that puts the rings in a straight, evenly spaced line. */
export function straightenRingsPatch(question, aspect = 1) {
  const tick = tickOf(question)
  if (!tick) return null
  const zones = tidyZones(tick.zones, aspect)
  const same = zones.every((z, i) => z.x === tick.zones[i].x && z.y === tick.zones[i].y)
  if (same) return null
  const tickPage = withZones(tick, zones)
  return tickPage ? { tickPage } : null
}
