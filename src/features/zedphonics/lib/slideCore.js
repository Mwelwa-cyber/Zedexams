/**
 * Sliding a finger under a word, as pure state.
 *
 * `at` counts how far the finger has read, in parts: 1.5 is halfway along the
 * second sound. The slow slide has one part per sound; the fast slide is the
 * whole word as one part.
 */
export const freshSlide = () => ({ at: 0, held: false, begun: false, mid: false, done: false })

/**
 * Move to `to`.
 *   slow: a big jump moves on by one sound only, so no sound is skipped;
 *   fast: the finger must pass under the middle of the word, so a tap at the
 *         end does not count as reading it. One that came down before the
 *         middle (`from`) and is now past it has gone under it.
 */
export function slideTo(state, to, { parts, fast, from = 1 }) {
  if (state.done) return state
  const n = fast ? 1 : parts
  const at = Math.max(0, !fast && to > state.at + 1 ? Math.floor(state.at) + 1 : Math.min(to, n))
  const mid = state.mid || (at > n * 0.15 && at < n * 0.9) || (fast && from < 0.5 && at > 0.5)
  const done = at >= n - 0.08 && (!fast || mid)
  return { at: done ? n : at, held: !done, begun: true, mid, done }
}

/** Finger up: the tortoise waits where it is, the hare goes back to try again. */
export function slideUp(state, { fast }) {
  if (state.done) return { ...state, held: false }
  return fast ? freshSlide() : { ...state, held: false }
}

/** One arrow-key press. */
export function slideStep(state, dir, { parts, fast }) {
  const to = fast ? state.at + dir * 0.25 : Math.floor(state.at) + dir
  return slideTo(state, Math.max(0, Math.min(fast ? 1 : parts, to)), { parts, fast })
}

/** Where a finger at `x` is, counted in parts, given each part's left and right. */
export function partAt(x, marks) {
  for (let i = 0; i < marks.length; i += 1) {
    const { l, r } = marks[i]
    if (x < l) return i
    if (x <= r) return i + (x - l) / (r - l || 1)
  }
  return marks.length
}

/** The sound the finger is on, or -1 before it starts and after the end. */
export const partNow = (state, parts) =>
  (state.begun && !state.done ? Math.min(parts - 1, Math.floor(state.at)) : -1)

// How wide each letter of the reading font is, in ems, so a word can be drawn
// as large as the space allows without measuring it on the page.
const WIDE = {
  a: 0.62, b: 0.6, c: 0.5, d: 0.62, e: 0.56, f: 0.4, g: 0.6, h: 0.61, i: 0.32, j: 0.33, k: 0.56, l: 0.32, m: 0.92,
  n: 0.61, o: 0.59, p: 0.61, q: 0.6, r: 0.49, s: 0.51, t: 0.44, u: 0.61, v: 0.54, w: 0.8, x: 0.58, y: 0.54, z: 0.52, '’': 0.4,
}
/** How wide `text` is in that font, in ems. */
export const wideOf = (text) => [...text].reduce((sum, c) => sum + (WIDE[c] || 0.6), 0)

/** Letter size in px for a word of `parts` in a space of `w` by `h`. */
export function wordSize(parts, w, h, most = 240) {
  const n = parts.length
  const ems = parts.reduce((sum, t) => sum + Math.max(0.6, wideOf(t)), 0)
  return Math.max(30, Math.round(Math.min(most, (h - 76) / 1.2, (w - 56 - n * 20 - (n - 1) * 12) / ems)))
}
