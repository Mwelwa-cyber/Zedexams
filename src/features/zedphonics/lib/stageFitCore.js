/**
 * Fits a child's screen to the window. Pure, so the turning can be tested.
 *
 * Held upright, a phone or tablet gets the screen already turned a quarter and
 * as wide as the phone is tall: the child only tilts it, and it works with
 * rotation locked. Once the phone itself turns, the window is wide and nothing
 * is turned here, so it is never turned twice.
 *
 * `k` scales the whole layout: down in a low or narrow window (a browser with
 * its own bars showing) so nothing is cut off, up on a tablet. A computer gets
 * its own arrangement at full size instead (`wide`).
 */
const SIDE = 248 // two 96px columns, their gaps and the page edges
const EDGE = 12

/**
 * @param {number} width  room available, in CSS pixels
 * @param {number} height
 * @param {{ mouse?: boolean, rails?: boolean }} [opts] `mouse`: a computer;
 *   `rails`: the screen keeps its buttons at the sides on a computer too
 */
export function fitStage(width, height, { mouse = false, rails = false } = {}) {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  if (mouse && w >= 1000 && h >= 520) {
    const page = Math.min(w, 1840)
    return {
      up: false, wide: true, k: 1, w, h, W: w, H: h,
      midW: rails ? page - 484 : page - 80,
      midH: rails ? h - 64 : Math.max(240, h - 262),
    }
  }
  // A tall window on a computer is a window, not a phone held upright.
  const up = h > w * 1.1 && w < (mouse ? 600 : 1100)
  const W = up ? h : w
  const H = up ? w : h
  const low = Math.min(H / 340, W / 640)
  const k = low < 1 ? low : Math.max(1, Math.min(H / 430, W / 680))
  const boxW = Math.round(W / k)
  const boxH = Math.round(H / k)
  return { up, wide: false, k, w: boxW, h: boxH, W, H, midW: boxW - SIDE, midH: boxH - EDGE }
}

/** The transform that turns and scales the layout into its place. */
export function stageTransform(fit) {
  const turn = fit.up ? `translateX(${fit.H}px) rotate(90deg) ` : ''
  return fit.wide ? 'none' : `${turn}scale(${fit.k})`
}

/**
 * A finger's place inside a part of the screen, 0 to 1 across and down as the
 * child sees it, whichever way the screen is drawn.
 */
export function spotIn(point, rect, up) {
  const w = rect.width || 1
  const h = rect.height || 1
  return up
    ? { x: (point.clientY - rect.top) / h, y: (rect.left + rect.width - point.clientX) / w }
    : { x: (point.clientX - rect.left) / w, y: (point.clientY - rect.top) / h }
}

/**
 * Every place a finger went since the last event. A quick finger, or a slow
 * phone, gives one event for many places, and a slide must not miss the middle.
 */
export const pathOf = (e) => {
  const all = e.nativeEvent?.getCoalescedEvents?.() || []
  return all.length > 1 ? all : [e]
}

/** A finger's movement as the child sees it, in layout pixels. */
export function moveIn(dx, dy, fit) {
  const k = fit.k || 1
  return fit.up ? { x: dy / k, y: -dx / k } : { x: dx / k, y: dy / k }
}
