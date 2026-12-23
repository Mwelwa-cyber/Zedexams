/**
 * The birds game as plain steps, so its rules can be tested: three birds carry
 * the right letters, a right tap earns a point and nothing ever takes one away.
 * After two misses the birds slow down, the right ones glow, and the same sound
 * comes back in the next turn with fewer birds.
 */
export const RIGHT = 3
export const ROWS = 3
// Bird i flies in row i % 3. Every row carries one to find, never one under another.
const SEATS = [[0, 5, 7], [3, 1, 11], [6, 4, 2], [9, 8, 1], [3, 10, 2]]

export const startPart = (part) => ({
  turns: part.map((turn) => ({ ...turn, few: false })), at: 0, found: [], misses: 0, help: false, near: -1, points: 0,
})

/** What each bird of the turn carries, in three rows: birds 0, 3, 6 and 9 fly on top. */
export function flockOf({ turns, at }) {
  const { t, o, few } = turns[at]
  const seats = few ? [0, 4, 5] : SEATS[at % SEATS.length]
  let next = at
  return Array.from({ length: few ? 6 : 12 }, (_, i) => {
    if (seats.includes(i)) return t
    next += 1
    return o[(next - 1) % o.length]
  })
}

export const turnDone = ({ found }) => found.length === RIGHT

/** A tap on bird i. The same state back means nothing happened. */
export function tapBird(state, i) {
  const { turns, at, found, misses } = state
  const birds = flockOf(state)
  if (turnDone(state) || found.includes(i) || birds[i] === undefined) return state
  const turn = turns[at]
  if (birds[i] === turn.t) return { ...state, found: [...found, i], points: state.points + 1, near: -1 }
  const missed = { ...state, near: i, misses: misses + 1 }
  if (missed.misses !== 2) return missed
  return { ...missed, help: true, turns: turn.few ? turns : [...turns.slice(0, at + 1), { ...turn, few: true }, ...turns.slice(at + 1)] }
}

/** The next turn, or null when the part is over. */
export const nextTurn = (state) => (state.at + 1 < state.turns.length
  ? { ...state, at: state.at + 1, found: [], misses: 0, help: false, near: -1 }
  : null)

/**
 * How large a bird is drawn, 1 to about 1.1 on a phone and 1.5 at most: three
 * rows must fit down the sky, with room to rise and fall, and four birds across.
 */
export const birdScale = ({ midW, midH }) => Math.min(midH / 336, midW / 400, 1.5)

/** The room a bird takes with its letters, in those sizes: BIRD_W at the widest word. */
export const BIRD_W = 104
export const BIRD_H = 82

/**
 * How bird i flies, as the variables its animations share (zedphonics.css):
 * --cross, how long the sky takes to cross, one speed for each row so that no
 * bird catches up with the next; --wait, where in the sky it starts, negative
 * so that the sky is full from the start; --beat, one climb with beating wings
 * and one glide, a little different for each bird so that no two move together;
 * --rise, how far it climbs. The middle row flies the other way.
 */
export function flightOf(i, count, fit) {
  const u = birdScale(fit)
  const row = i % ROWS
  const across = count / ROWS
  const cross = (fit.midW / u + BIRD_W) / [40, 35, 44][row]
  const room = (fit.midH / u / ROWS - BIRD_H) / 2 - 3
  const beat = 2.5 + ((i * 5) % 12) * 0.11
  return {
    '--cross': `${cross.toFixed(1)}s`,
    '--wait': `${(-cross * (Math.floor(i / ROWS) + 0.4 + [0, 0.5, 0.25][row]) / across).toFixed(2)}s`,
    '--beat': `${beat.toFixed(2)}s`,
    '--late': `${(-beat * ((i * 7) % 12) / 12).toFixed(2)}s`,
    '--rise': `${(Math.min(24, room) * (0.7 + ((i * 7) % 4) * 0.1) * u).toFixed(1)}px`,
  }
}
