/**
 * Sliding a finger under a sentence, as pure state.
 *
 * The sentence is one line, and may be longer than the screen. `at` is how far
 * along that line the child has read, in layout pixels; `off` is how far the
 * line has moved to the left. The marker stays under the finger while the line
 * goes the other way, so read words leave and new ones come in.
 */
const EDGE = 26 // the space before the first word and after the last

export const freshRead = () => ({ at: EDGE, off: 0, held: false, begun: false, done: false })

/** The most a line whose last word ends at `end` can move, in a box this wide. */
export const mostOff = (end, wide) => Math.max(0, end + EDGE - wide)

/** The word being read: the first the finger has not passed. `marks` are left and right edges. */
export function wordAt(at, marks) {
  const i = marks.findIndex(({ l, r }) => at < r - Math.min(24, (r - l) * 0.3))
  return i < 0 ? marks.length : i
}

/**
 * The finger has moved `dx` since it came down. `from` holds where the line and
 * the marker were then: { off, knob }. A quick finger moves on by one word only,
 * so no word is skipped.
 */
export function readTo(state, dx, from, { marks, wide }) {
  if (state.done) return state
  const end = marks.at(-1).r
  const most = mostOff(end, wide)
  const off = Math.max(0, Math.min(most, from.off + dx))
  const to = Math.max(marks[0].l, Math.min(end, off + from.knob + dx))
  const at = Math.min(to, marks[Math.min(marks.length - 1, wordAt(state.at, marks) + 1)].r)
  return at >= end - 14
    ? { at: end, off: most, held: false, begun: true, done: true }
    : { at, off, held: true, begun: true, done: false }
}

/** Finger up: the word to read next glides to the front. */
export function readUp(state, { marks, wide }) {
  if (state.done) return state
  const { l, r } = marks[Math.min(marks.length - 1, wordAt(state.at, marks))]
  return { ...state, held: false, at: Math.max(l, Math.min(state.at, r)), off: Math.max(0, Math.min(mostOff(marks.at(-1).r, wide), l - EDGE)) }
}

/** One arrow-key press: a word on, or a word back. */
export function readStep(state, dir, room) {
  if (state.done) return state
  const { marks, wide } = room
  const i = Math.max(0, wordAt(state.at, marks) + dir)
  if (i < marks.length) return readUp({ ...state, begun: true, at: marks[i].l }, room)
  const end = marks.at(-1).r
  return { at: end, off: mostOff(end, wide), held: false, begun: true, done: true }
}

/** How much of word `i` has been read, 0 to 1. */
export const readShare = ({ at, done }, i, marks) =>
  (done ? 1 : marks ? Math.max(0, Math.min(1, (at - marks[i].l) / (marks[i].r - marks[i].l || 1))) : 0)
