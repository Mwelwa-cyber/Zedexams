/**
 * Pure decisions behind keeping a focused typing box above the phone
 * keyboard. The DOM wiring lives in src/utils/keyboardAvoidance.js; this file
 * holds only arithmetic so it tests under plain node (keyboardAvoidanceCore.test.js).
 *
 * Why the app needs its own help: the browser's built-in "scroll the focused
 * box into view" only measures against the viewport. It does not know about
 * the app's fixed bottom bars (learner tab bar, teacher dock, quiz Next bar),
 * which sit right on top of the keyboard and cover the box it just revealed,
 * and it gives up on boxes inside the app's own full-height scroll panes.
 */

// <input> types that open no text keyboard. Everything else (text, email,
// number, tel, password, search, url, date…) counts as a typing box.
const NON_TYPING_INPUT_TYPES = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
])

/**
 * Does focusing this element open the on-screen keyboard?
 * @param {{tagName?: string, type?: string, isContentEditable?: boolean, readOnly?: boolean, disabled?: boolean} | null | undefined} el
 */
export function isTypingTarget(el) {
  if (!el) return false
  if (el.disabled || el.readOnly) return false
  if (el.isContentEditable) return true
  const tag = String(el.tagName || '').toUpperCase()
  if (tag === 'TEXTAREA') return true
  if (tag !== 'INPUT') return false
  return !NON_TYPING_INPUT_TYPES.has(String(el.type || 'text').toLowerCase())
}

// The smallest shrink that reads as a keyboard rather than the browser's
// address bar sliding away (~56px) or a toolbar appearing.
export const MIN_KEYBOARD_PX = 100
export const MIN_KEYBOARD_FRACTION = 0.15

/**
 * Is the keyboard up? `baseHeight` is the tallest the viewport has been at
 * this width with nothing being typed in; `viewportHeight` is the height now.
 */
export function isKeyboardLikelyOpen({ baseHeight, viewportHeight }) {
  const base = Number(baseHeight)
  const now = Number(viewportHeight)
  if (!Number.isFinite(base) || !Number.isFinite(now) || base <= 0) return false
  const shrink = base - now
  return shrink >= Math.max(MIN_KEYBOARD_PX, base * MIN_KEYBOARD_FRACTION)
}

/**
 * The strip of screen a typing box can actually be seen in: the visual
 * viewport minus any fixed bar along its top or bottom edge.
 * Covers are clamped to half the viewport so a stray full-screen layer can
 * never shrink the strip to nothing.
 */
export function visibleBand({ viewportTop = 0, viewportHeight, topCover = 0, bottomCover = 0 }) {
  const h = Math.max(0, Number(viewportHeight) || 0)
  const half = h / 2
  const top = Number(viewportTop) || 0
  const tc = Math.min(Math.max(0, Number(topCover) || 0), half)
  const bc = Math.min(Math.max(0, Number(bottomCover) || 0), half)
  return { top: top + tc, bottom: top + h - bc }
}

// Breathing room left between the box and the keyboard / bar edge.
export const REVEAL_MARGIN_PX = 16
// A box taller than the strip counts as visible while this much of its top shows.
export const TALL_BOX_MIN_VISIBLE_PX = 48

/**
 * How far to scroll (positive = content moves up) so the box sits inside the
 * band. 0 when it already does. A box taller than the band is lined up by its
 * top, and left alone while its top is in view — that is where typing starts.
 * @param {{top: number, bottom: number}} rect  the box, in the same coordinates as the band
 * @param {{top: number, bottom: number}} band
 */
export function scrollDeltaToReveal(rect, band, margin = REVEAL_MARGIN_PX) {
  const top = Number(rect?.top)
  const bottom = Number(rect?.bottom)
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return 0
  const lo = band.top + margin
  const hi = band.bottom - margin
  if (hi <= lo) return 0
  const tall = bottom - top > hi - lo
  if (tall) {
    if (top >= lo && top <= band.bottom - TALL_BOX_MIN_VISIBLE_PX) return 0
    return Math.round(top - lo)
  }
  if (bottom > hi) return Math.round(bottom - hi)
  if (top < lo) return Math.round(top - lo)
  return 0
}

/**
 * Is a fixed/sticky layer a bar (worth avoiding) rather than a full-screen
 * layer such as a modal backdrop? Bars are less than half the screen tall.
 */
export function isBarSized(layerHeight, viewportHeight) {
  const h = Number(layerHeight)
  const vh = Number(viewportHeight)
  if (!Number.isFinite(h) || !Number.isFinite(vh) || vh <= 0) return false
  return h > 0 && h < vh / 2
}
