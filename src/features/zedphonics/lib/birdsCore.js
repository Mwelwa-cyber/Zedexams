/**
 * The birds game as plain steps, so its rules can be tested: three birds carry
 * the right letters, a right tap earns a point and nothing ever takes one away.
 * After two misses the birds slow down, the right ones glow, and the same sound
 * comes back in the next turn with fewer birds.
 *
 * A part begins with seven bars. A right tap leaves them, a wrong one takes one
 * away, and three right ones in a row win one back. When they are gone the part
 * starts again with all seven.
 */
export const RIGHT = 3
export const BARS = 7
export const WIN = 3
// Where the ones to find sit in the flock.
const SEATS = [[0, 5, 7], [3, 1, 11], [6, 4, 2], [9, 8, 1], [3, 10, 2]]

export const startPart = (part, round = 0) => ({
  round, bars: BARS, row: 0, won: false, turns: part.map((turn) => ({ ...turn, few: false })), at: 0, found: [], misses: 0, help: false, near: -1, points: 0,
})

/** What each bird of the turn carries. */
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
/** No bars left: the part has to start again. */
export const barsGone = ({ bars }) => bars === 0

/** A tap on bird i. The same state back means nothing happened. */
export function tapBird(state, i) {
  const { turns, at, found, misses } = state
  const birds = flockOf(state)
  if (turnDone(state) || barsGone(state) || found.includes(i) || birds[i] === undefined) return state
  const turn = turns[at]
  if (birds[i] === turn.t) {
    const row = state.row + 1
    const won = row === WIN && state.bars < BARS
    return { ...state, found: [...found, i], points: state.points + 1, near: -1, row: row === WIN ? 0 : row, won, bars: state.bars + (won ? 1 : 0) }
  }
  const missed = { ...state, near: i, misses: misses + 1, bars: state.bars - 1, row: 0, won: false }
  if (missed.misses !== 2) return missed
  return { ...missed, help: true, turns: turn.few ? turns : [...turns.slice(0, at + 1), { ...turn, few: true }, ...turns.slice(at + 1)] }
}

/** The next turn, or null when the part is over. */
export const nextTurn = (state) => (state.at + 1 < state.turns.length
  ? { ...state, at: state.at + 1, found: [], misses: 0, help: false, near: -1 }
  : null)

/** The room a bird takes with its letters, in units: BIRD_W at the widest word. */
export const BIRD_W = 104
export const BIRD_H = 82

/**
 * How many rows the flock flies in, and `u`, one unit of a bird in pixels. A
 * bird is as large as the owner liked it, 1.12 on a phone and 1.5 on a
 * computer, as long as it fits: in three rows of four, or in a low, wide sky in
 * two rows of six, where it has room to climb and dive.
 */
export function flockFit({ midW, midH, wide }) {
  const at = (rows) => Math.min(midH / rows / 110, midW / ((BIRD_W + 14) * 12 / rows - BIRD_W), wide ? 1.5 : 1.12)
  const [two, three] = [at(2), at(3)]
  return three >= two * 0.95 ? { rows: 3, u: three } : { rows: 2, u: two }
}

// With two rows, bird i's row: both carry one to find in every turn.
const TWO = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0]
export const rowOf = (i, rows) => (rows === 2 ? TWO[i] : i % 3)

/**
 * How bird i flies, as the variables its animations share (zedphonics.css):
 * --cross, how long the sky takes to cross, one speed for each row so that no
 * bird catches up with the next; --wait, where in the sky it starts, negative
 * so that the sky is full from the start; --beat, one climb with beating wings
 * and one glide, a little different for each bird so that no two move together;
 * --rise, how far it climbs; --shift, how far above or below its neighbour it
 * flies, so that a row is never a straight line. The second row flies the
 * other way.
 */
export function flightOf(i, count, sky) {
  const { rows, u } = flockFit(sky)
  const row = rowOf(i, rows)
  const place = Math.floor(i / rows)
  const cross = (sky.midW / u + BIRD_W) / [40, 35, 44][row]
  const room = (sky.midH / u / rows - BIRD_H) / 2 - 3
  const rise = Math.min(20, room) * (0.7 + ((i * 7) % 4) * 0.1)
  const shift = Math.min(24, Math.max(0, room - rise - 5)) * (place % 2 ? 1 : -1)
  const beat = 2.5 + ((i * 5) % 12) * 0.11
  return {
    '--cross': `${cross.toFixed(1)}s`,
    '--wait': `${(-cross * (place + 0.4 + [0, 0.5, 0.25][row]) / (count / rows)).toFixed(2)}s`,
    '--beat': `${beat.toFixed(2)}s`,
    '--late': `${(-beat * ((i * 7) % 12) / 12).toFixed(2)}s`,
    '--rise': `${(rise * u).toFixed(1)}px`,
    '--shift': `${(shift * u).toFixed(1)}px`,
  }
}
