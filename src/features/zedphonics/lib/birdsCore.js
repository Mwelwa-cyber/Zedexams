/**
 * The birds game as plain steps, so its rules can be tested: three birds carry
 * the right letters, a right tap earns a point and nothing ever takes one away.
 * After two misses the birds slow down, the right ones glow, and the same sound
 * comes back in the next turn with fewer birds.
 */
export const RIGHT = 3
const SEATS = [[0, 3, 6], [1, 4, 7], [2, 5, 6], [1, 2, 7]]

export const startPart = (part) => ({
  turns: part.map((turn) => ({ ...turn, few: false })), at: 0, found: [], misses: 0, help: false, near: -1, points: 0,
})

/** What each bird of the turn carries, in two rows: birds 0, 2, 4 fly on top. */
export function flockOf({ turns, at }) {
  const { t, o, few } = turns[at]
  const seats = few ? [0, 3, 4] : SEATS[at % SEATS.length]
  let next = at
  return Array.from({ length: few ? 6 : 8 }, (_, i) => {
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

/** How large a bird is drawn: 1 on a phone, where four must fit across, up to 2. */
export const birdScale = ({ midW, midH }) => Math.min(midH / 330, midW / 400, 2)

/**
 * How bird i crosses, as a CSS animation: about 38 pixels a second on a phone,
 * the rows a little apart in speed and in opposite directions. The delay is
 * negative, so the sky is full from the start.
 */
export function crossingOf(i, count, fit) {
  const row = i % 2
  const across = count / 2
  const time = Math.round((fit.midW / birdScale(fit) + 134) / (row ? 34 : 38) * 10) / 10
  return {
    animationDuration: `${time}s`,
    animationDelay: `${(-time * (Math.floor(i / 2) + 0.5 + row * 0.2) / across).toFixed(2)}s`,
    animationDirection: row ? 'reverse' : 'normal',
  }
}
