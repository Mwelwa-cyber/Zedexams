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
  zones,
  zoneSize = TICK_DEFAULT_ZONE_SIZE,
  zoneShape = TICK_DEFAULT_ZONE_SHAPE,
  correctIndex,
  topic = '',
  marks = 1,
}) {
  const tickPage = normalizeTickPage({ imageUrl, imageAlt, page, zones, zoneSize, zoneShape })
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
  }
}
