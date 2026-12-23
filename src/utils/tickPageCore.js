/**
 * "Tick on the paper" questions — the pure rules.
 *
 * Some papers (ECZ Special Papers: "which one comes next?") are all pictures.
 * Re-drawing every option in the quiz editor defeats the point of having the
 * scan. A tick-page question keeps the page AS PRINTED and lays one tappable
 * circle over each printed option letter.
 *
 * ── The decision that keeps this small ───────────────────────────────────
 * A tick-page question is an ORDINARY multiple-choice question that also
 * carries a `tickPage` field. Its options are the letters ("A".."D") and
 * `correctAnswer` is the index of the right one, exactly like every other MCQ.
 * So the server's exam strip, the marking (`markSubmission`), the practice
 * reveal, the results rows, weak-topic maths and the review grid all work
 * unchanged — none of them know this exists. Only the card that DRAWS the
 * question does.
 *
 * `tickPage` holds only what is needed to draw: the page image, and where each
 * circle sits. It carries NO answer, so it is safe in the exam payload.
 *
 * ── Coordinates ──────────────────────────────────────────────────────────
 * x and y are fractions of the page image (0 = left/top, 1 = right/bottom),
 * the same convention as `hotspotGrading.js`, so a circle lands on the same
 * printed letter at any screen size. `zoneSize` is the circle's DIAMETER as a
 * fraction of the image WIDTH.
 *
 * Plain ESM with no React / DOM / Firebase imports so it runs under node.
 */

export const TICK_MIN_ZONES = 2
export const TICK_MAX_ZONES = 6
export const TICK_DEFAULT_ZONES = 4
/** Circle diameter as a fraction of the page width. 6% ≈ 44px on a 740px column. */
export const TICK_DEFAULT_ZONE_SIZE = 0.062
export const TICK_ZONE_SIZE_BOUNDS = Object.freeze({ min: 0.015, max: 0.14 })
/**
 * The mark's shape. Both are drawn HOLLOW, so the printed letter under or beside
 * it stays readable. Small print (ECZ English papers) wants a small box placed
 * next to the letter rather than a ring around it.
 */
export const TICK_ZONE_SHAPES = Object.freeze(['circle', 'box'])
export const TICK_DEFAULT_ZONE_SHAPE = 'circle'

const clamp01 = (n) => Math.max(0, Math.min(1, n))

/** 0 → 'A'. */
export function tickLetter(index) {
  return Number.isInteger(index) && index >= 0 && index < 26 ? String.fromCharCode(65 + index) : ''
}

/**
 * Coerce whatever is stored into the one clean shape, or null.
 *
 * Null (not a half-built object) when the data cannot draw a usable question,
 * so a caller's `if (tickPage)` is also the "is this renderable" test and a
 * corrupt document falls back to the ordinary option list instead of showing a
 * page with no circles on it.
 */
export function normalizeTickPage(raw) {
  if (!raw || typeof raw !== 'object') return null
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  if (!imageUrl) return null
  const zones = (Array.isArray(raw.zones) ? raw.zones : [])
    .map((z) => ({ x: Number(z?.x), y: Number(z?.y) }))
    .filter((z) => Number.isFinite(z.x) && Number.isFinite(z.y))
    .map((z) => ({ x: round4(clamp01(z.x)), y: round4(clamp01(z.y)) }))
    .slice(0, TICK_MAX_ZONES)
  if (zones.length < TICK_MIN_ZONES) return null
  const size = Number(raw.zoneSize)
  const zoneSize = Number.isFinite(size)
    ? Math.max(TICK_ZONE_SIZE_BOUNDS.min, Math.min(TICK_ZONE_SIZE_BOUNDS.max, size))
    : TICK_DEFAULT_ZONE_SIZE
  const out = {
    imageUrl: imageUrl.slice(0, 2000),
    imageAlt: String(raw.imageAlt ?? '').trim().slice(0, 300),
    zones,
    zoneSize: round4(zoneSize),
    zoneShape: TICK_ZONE_SHAPES.includes(raw.zoneShape) ? raw.zoneShape : TICK_DEFAULT_ZONE_SHAPE,
  }
  const page = Number(raw.page)
  if (Number.isInteger(page) && page >= 1 && page <= 9999) out.page = page
  // The uploaded file this page picture was drawn from. "Page 3" of a paper
  // whose file was replaced is a different page, so the picture is reused only
  // for the same file. Optional: questions saved before it have none.
  const sourcePath = typeof raw.sourcePath === 'string' ? raw.sourcePath.trim() : ''
  if (sourcePath && sourcePath.length <= 1000) out.sourcePath = sourcePath
  return out
}

function round4(n) {
  return Math.round(n * 10000) / 10000
}

/** Does this question draw as a tick-page? */
export function hasTickPage(question) {
  return normalizeTickPage(question?.tickPage) !== null
}

/**
 * Problems with a question the admin is about to save — plain sentences, empty
 * when it is fine. `placed` is how many circles have been put on the page.
 */
export function tickDraftProblems({ placed, count = TICK_DEFAULT_ZONES, correctIndex }) {
  const problems = []
  if (placed < count) {
    const left = count - placed
    problems.push(`Place ${left} more circle${left === 1 ? '' : 's'} on the page (${placed} of ${count} placed).`)
  }
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= count) {
    problems.push('Choose which letter is the correct answer.')
  }
  return problems
}

/**
 * The question document for one tick-page question, ready for
 * `normalizeQuestionPayload`.
 *
 * The stem is real text rather than empty because the pre-publish checks, the
 * results list and screen readers all expect a question to say something. The
 * printed question number is what the child is looking for on the page.
 */
export function buildTickPageQuestion({
  number,
  imageUrl,
  imageAlt = '',
  page = null,
  sourcePath = '',
  zones,
  zoneSize = TICK_DEFAULT_ZONE_SIZE,
  zoneShape = TICK_DEFAULT_ZONE_SHAPE,
  correctIndex,
  topic = '',
  marks = 1,
}) {
  const tickPage = normalizeTickPage({ imageUrl, imageAlt, page, sourcePath, zones, zoneSize, zoneShape })
  if (!tickPage) throw new Error('A tick-page question needs the page image and at least two circles.')
  const count = tickPage.zones.length
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= count) {
    throw new Error('Choose which letter is the correct answer.')
  }
  const n = Number(number)
  const hasNumber = Number.isInteger(n) && n >= 1 && n <= 9999
  return {
    type: 'mcq',
    text: hasNumber
      ? `Question ${n} — tick the correct answer on the paper.`
      : 'Tick the correct answer on the paper.',
    options: tickPage.zones.map((_, i) => tickLetter(i)),
    correctAnswer: correctIndex,
    marks,
    topic: String(topic || '').trim(),
    sourceQuestionNumber: hasNumber ? n : null,
    tickPage,
    ...tickFigureFallback({ tickPage }),
  }
}

// ── Alignment while authoring ──────────────────────────────────────────────
// Printed option lists are straight columns (or rows), and a hand-placed mark
// is never exactly on the line. These keep the marks straight with each other
// without the admin measuring anything. All in page fractions; `aspect` is
// imageWidth / imageHeight so a snap distance feels the same on both axes.

/** How close (fraction of page width) a mark must be to a line to snap to it. */
export const TICK_SNAP_DISTANCE = 0.012
/** Marks this close on an axis already count as one line when reading direction. */
const SAME_LINE = 0.006

/**
 * 'x' = the marks form a vertical COLUMN (same x), 'y' = a horizontal ROW
 * (same y), null = not decided yet (fewer than two marks, or neither).
 */
export function alignAxis(zones, aspect = 1) {
  if (!Array.isArray(zones) || zones.length < 2) return null
  const dx = Math.abs(zones[1].x - zones[0].x)
  const dy = Math.abs(zones[1].y - zones[0].y) / (aspect || 1)
  if (dx <= SAME_LINE && dx <= dy) return 'x'
  if (dy <= SAME_LINE && dy < dx) return 'y'
  return null
}

/**
 * Pull a point onto the line of the marks already placed.
 *
 * With the direction known (a column or a row) only that axis is snapped, to
 * the line the others share. With one other mark the direction is not known
 * yet, so the axis that is already closest to it wins, if within range.
 * Returns the point plus which axis snapped, for drawing a guide.
 */
export function snapPoint(point, others, { aspect = 1, distance = TICK_SNAP_DISTANCE, axis = null } = {}) {
  const out = { x: point.x, y: point.y, snappedX: false, snappedY: false }
  if (!Array.isArray(others) || !others.length) return out
  const ty = distance * (aspect || 1)
  const nearest = (key, tol) => {
    let best = null
    others.forEach((o) => {
      const d = Math.abs(o[key] - point[key])
      if (d <= tol && (best === null || d < best.d)) best = { d, v: o[key] }
    })
    return best
  }
  const nx = nearest('x', distance)
  const ny = nearest('y', ty)
  const useX = axis === 'x' || (axis == null && nx && (!ny || nx.d / distance <= ny.d / ty))
  const useY = axis === 'y' || (axis == null && ny && !useX)
  if (useX && nx) { out.x = nx.v; out.snappedX = true }
  if (useY && ny) { out.y = ny.v; out.snappedY = true }
  return out
}

/**
 * Make the marks perfectly straight and evenly spaced, in the order placed.
 * The line runs along the axis they already lean towards (the one with the
 * smaller spread is the one that gets flattened).
 */
export function tidyZones(zones, aspect = 1) {
  if (!Array.isArray(zones) || zones.length < 2) return zones || []
  const xs = zones.map((z) => z.x)
  const ys = zones.map((z) => z.y)
  const spreadX = Math.max(...xs) - Math.min(...xs)
  const spreadY = (Math.max(...ys) - Math.min(...ys)) / (aspect || 1)
  const last = zones.length - 1
  if (spreadX <= spreadY) {
    const x = round4(xs.reduce((a, b) => a + b, 0) / zones.length)
    return zones.map((z, i) => ({ x, y: round4(ys[0] + ((ys[last] - ys[0]) * i) / last) }))
  }
  const y = round4(ys.reduce((a, b) => a + b, 0) / zones.length)
  return zones.map((z, i) => ({ x: round4(xs[0] + ((xs[last] - xs[0]) * i) / last), y }))
}

/**
 * The page pictures worth fetching ahead of the learner: the current question
 * and the next few that are tick-page questions, each URL once. A page is a
 * large image and every question shows one, so waiting for it AFTER the learner
 * taps Next is the delay.
 */
export function upcomingTickPageUrls(questions, fromIndex = 0, ahead = 3) {
  const list = Array.isArray(questions) ? questions : []
  const urls = []
  const start = Math.max(0, Number.isInteger(fromIndex) ? fromIndex : 0)
  for (let i = start; i < list.length && i <= start + ahead; i += 1) {
    const tp = normalizeTickPage(list[i]?.tickPage)
    if (tp && !urls.includes(tp.imageUrl)) urls.push(tp.imageUrl)
  }
  return urls
}

/**
 * The page as an ORDINARY question figure, for apps that predate this feature.
 *
 * The Android app bundles its web code and only updates when a new build is
 * installed, so a phone on an older build draws a tick-page question as a bare
 * A/B/C/D list — a question about a picture it cannot see. Carrying the same
 * page in the standard `imageUrl` field makes such an app show the picture
 * above the letters, so the question is still answerable (read the page, tap
 * the letter) until the learner updates. Apps that know tick pages draw the
 * rings over the page themselves and skip this figure (QuestionCard,
 * QuizResults), so nothing is shown twice. Null when it would change nothing.
 */
export function tickFigureFallback(question) {
  const tp = normalizeTickPage(question?.tickPage)
  if (!tp) return {}
  if (typeof question?.imageUrl === 'string' && question.imageUrl.trim()) return {}
  return { imageUrl: tp.imageUrl, imageAlt: tp.imageAlt || 'The question as printed in the paper' }
}
