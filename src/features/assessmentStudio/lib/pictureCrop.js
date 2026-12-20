/**
 * pictureCrop — pure geometry for the crop step a teacher meets when a picture
 * from their phone gallery or computer is added to a question, an option or a
 * passage (components/PictureCropModal.jsx).
 *
 * A crop box is fractions of the picture ({ x, y, w, h }, each 0..1), so it
 * does not care how large the picture is drawn on screen. A SQUARE box is
 * square in the picture's pixels, not in fractions: on a 4:3 photo a square is
 * 0.75 wide for every 1.0 tall. Every function that can make a square takes
 * the picture's aspect (natural width ÷ natural height) for that reason.
 *
 * The quiz editor's cropGeometry.js covers the free box for the admin scan
 * crop; it has no square and lives in another feature, which this one may not
 * reach into, so the two are kept apart.
 *
 * Pure and DOM-free: `npm run test:picture-crop`.
 */

export const CROP_SHAPES = Object.freeze(['free', 'square'])

/** Smallest box side, as a fraction of the picture's side. */
export const MIN_CROP = 0.05

/** Longest edge of the picture the crop step hands on, in pixels. */
export const MAX_OUTPUT_EDGE = 1600

export const WHOLE_PICTURE = Object.freeze({ x: 0, y: 0, w: 1, h: 1 })

const SQUARE_HANDLES = new Set(['nw', 'ne', 'se', 'sw'])
const FREE_HANDLES = new Set(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'])

const num = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const clamp01 = (n) => clamp(num(n), 0, 1)
const safeAspect = (aspect) => (Number.isFinite(aspect) && aspect > 0 ? aspect : 1)

/** The handles a box of this shape offers: corners only for a square. */
export function handlesFor(shape) {
  return shape === 'square' ? [...SQUARE_HANDLES] : [...FREE_HANDLES]
}

/**
 * Keep a box inside the picture and no smaller than MIN_CROP. A box that
 * spills past an edge is shifted back, not shrunk.
 */
function keepInside(x, y, w, h) {
  return {
    x: clamp(x, 0, 1 - w),
    y: clamp(y, 0, 1 - h),
    w,
    h,
  }
}

/**
 * A square of `side` picture-heights, as fractions. Height is the unit: a
 * square of side s is s/aspect wide and s tall in fractions.
 */
function squareSize(side, aspect) {
  const a = safeAspect(aspect)
  // The largest square the picture holds is its shorter side.
  const maxSide = Math.min(a, 1)
  const minSide = Math.max(MIN_CROP * a, MIN_CROP)
  const s = clamp(num(side, maxSide), Math.min(minSide, maxSide), maxSide)
  return { w: s / a, h: s }
}

/**
 * Make any box valid for its shape: free boxes are clamped to the picture;
 * square boxes become the largest square that fits inside the box, keeping
 * its centre.
 */
export function normaliseRect(rect = {}, shape = 'free', aspect = 1) {
  const x = clamp01(rect.x)
  const y = clamp01(rect.y)
  const w = clamp(num(rect.w, 1), MIN_CROP, 1)
  const h = clamp(num(rect.h, 1), MIN_CROP, 1)
  if (shape !== 'square') return keepInside(x, y, w, h)
  const a = safeAspect(aspect)
  const size = squareSize(Math.min(w * a, h), a)
  const cx = x + w / 2
  const cy = y + h / 2
  return keepInside(cx - size.w / 2, cy - size.h / 2, size.w, size.h)
}

/** The box a shape starts with when the picture opens or the shape changes. */
export function startRect(shape = 'free', aspect = 1, from = WHOLE_PICTURE) {
  return normaliseRect(from, shape, aspect)
}

/** Move a box by a fractional delta without changing its size. */
export function moveRect(rect = {}, dx = 0, dy = 0) {
  const w = clamp(num(rect.w, 1), MIN_CROP, 1)
  const h = clamp(num(rect.h, 1), MIN_CROP, 1)
  return keepInside(clamp01(rect.x) + num(dx), clamp01(rect.y) + num(dy), w, h)
}

/**
 * A square anchored at one corner, growing toward (dirX, dirY) — each +1 or
 * -1 — with its side taken from how far `point` is from the anchor on the
 * axis that moved most, and never past the picture's edge.
 */
function squareFromAnchor(anchor, point, dirX, dirY, aspect) {
  const a = safeAspect(aspect)
  const ax = clamp01(anchor.x)
  const ay = clamp01(anchor.y)
  const reachX = (clamp01(point.x) - ax) * dirX * a
  const reachY = (clamp01(point.y) - ay) * dirY
  const roomX = (dirX > 0 ? 1 - ax : ax) * a
  const roomY = dirY > 0 ? 1 - ay : ay
  const side = Math.min(Math.max(reachX, reachY), roomX, roomY)
  const size = squareSize(side, a)
  const x = dirX > 0 ? ax : ax - size.w
  const y = dirY > 0 ? ay : ay - size.h
  return keepInside(x, y, size.w, size.h)
}

/**
 * A fresh box drawn by dragging from `start` to `point` on empty picture.
 * Order-independent for a free box; a square grows from `start` toward the
 * pointer.
 */
export function drawRect(start = {}, point = {}, shape = 'free', aspect = 1) {
  if (shape === 'square') {
    const dirX = clamp01(point.x) >= clamp01(start.x) ? 1 : -1
    const dirY = clamp01(point.y) >= clamp01(start.y) ? 1 : -1
    return squareFromAnchor(start, point, dirX, dirY, aspect)
  }
  const x1 = clamp01(start.x)
  const y1 = clamp01(start.y)
  const x2 = clamp01(point.x)
  const y2 = clamp01(point.y)
  return normaliseRect(
    { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) },
    'free',
    aspect,
  )
}

/**
 * Resize a box by dragging one of its handles to `point`. The opposite side
 * or corner stays put. A square resizes from its corners only; an edge handle
 * on a square leaves it as it is.
 */
export function resizeRect(rect = {}, handle, point = {}, shape = 'free', aspect = 1) {
  const r = normaliseRect(rect, shape, aspect)
  if (shape === 'square') {
    if (!SQUARE_HANDLES.has(handle)) return r
    const dirX = handle.includes('e') ? 1 : -1
    const dirY = handle.includes('s') ? 1 : -1
    const anchor = {
      x: dirX > 0 ? r.x : r.x + r.w,
      y: dirY > 0 ? r.y : r.y + r.h,
    }
    return squareFromAnchor(anchor, point, dirX, dirY, aspect)
  }
  if (!FREE_HANDLES.has(handle)) return r
  let left = r.x
  let top = r.y
  let right = r.x + r.w
  let bottom = r.y + r.h
  const px = clamp01(point.x)
  const py = clamp01(point.y)
  if (handle.includes('w')) left = Math.min(px, right - MIN_CROP)
  if (handle.includes('e')) right = Math.max(px, left + MIN_CROP)
  if (handle.includes('n')) top = Math.min(py, bottom - MIN_CROP)
  if (handle.includes('s')) bottom = Math.max(py, top + MIN_CROP)
  return normaliseRect({ x: left, y: top, w: right - left, h: bottom - top }, 'free', aspect)
}

/** Grow (positive step) or shrink a box around its centre, keyboard style. */
export function scaleRect(rect = {}, step = 0, shape = 'free', aspect = 1) {
  const r = normaliseRect(rect, shape, aspect)
  const s = num(step)
  const grown = { x: r.x - s / 2, y: r.y - s / 2, w: r.w + s, h: r.h + s }
  if (shape === 'square') {
    const a = safeAspect(aspect)
    const size = squareSize(r.h + s, a)
    const cx = r.x + r.w / 2
    const cy = r.y + r.h / 2
    return keepInside(cx - size.w / 2, cy - size.h / 2, size.w, size.h)
  }
  return normaliseRect(
    { x: Math.max(0, grown.x), y: Math.max(0, grown.y), w: Math.min(1, grown.w), h: Math.min(1, grown.h) },
    'free',
    aspect,
  )
}

/** True when the box is the whole picture, so nothing needs cutting. */
export function isWholePicture(rect = {}) {
  const near = (a, b) => Math.abs(num(a, -1) - b) < 0.002
  return near(rect.x, 0) && near(rect.y, 0) && near(rect.w, 1) && near(rect.h, 1)
}

/** The box in the picture's own pixels, for canvas.drawImage. */
export function rectToPixels(rect, naturalW, naturalH) {
  const W = Math.max(1, Math.round(num(naturalW, 1)))
  const H = Math.max(1, Math.round(num(naturalH, 1)))
  const r = normaliseRect(rect, 'free')
  const sx = Math.min(W - 1, Math.round(r.x * W))
  const sy = Math.min(H - 1, Math.round(r.y * H))
  return {
    sx,
    sy,
    sw: Math.max(1, Math.min(W - sx, Math.round(r.w * W))),
    sh: Math.max(1, Math.min(H - sy, Math.round(r.h * H))),
  }
}

/**
 * The size the cropped picture is saved at: never larger than MAX_OUTPUT_EDGE
 * on its longest side, never upscaled.
 */
export function outputSize(sw, sh, maxEdge = MAX_OUTPUT_EDGE) {
  const w = Math.max(1, Math.round(num(sw, 1)))
  const h = Math.max(1, Math.round(num(sh, 1)))
  const scale = Math.min(1, num(maxEdge, MAX_OUTPUT_EDGE) / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

/** "IMG_2041.HEIC" → "IMG_2041-cropped.jpg". */
export function croppedFileName(name) {
  const base = String(name || '')
    .replace(/\.[^./\\]*$/, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${base || 'picture'}-cropped.jpg`
}

/** The box written as CSS percentages, for the overlay on screen. */
export function rectToPercentStyle(rect = {}) {
  const pct = (n) => `${+(clamp01(n) * 100).toFixed(3)}%`
  return { left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }
}
