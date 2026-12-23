/**
 * The steps of a game played in short rounds: something to find and three or
 * four things to choose from. A miss costs
 * nothing. After two the right one glows, and the same one comes back at the
 * end of the round, once.
 *
 * An item is { id, text, opts }, with the right answer first in `opts`.
 */
/** A group needs a few items before it is a game. */
export const ENOUGH = 3
export const A_ROUND = 6

/** The next round: those not matched yet first, then the ones matched longest ago. */
export function roundOf(items, matched, size = A_ROUND) {
  const old = items.filter((x) => matched.includes(x.id)).sort((a, b) => matched.indexOf(a.id) - matched.indexOf(b.id))
  return [...items.filter((x) => !matched.includes(x.id)), ...old].slice(0, size)
}

export const startRound = (items) => ({ turns: items.map((item) => ({ item, again: false })), at: 0, tried: [], right: false, stars: 0 })

// Where the right one stands, turn by turn: never in the same place more than twice running.
const PLACE = { 3: [1, 0, 2, 2, 0, 1, 0, 2, 1, 1, 2, 0], 4: [1, 3, 0, 2, 2, 0, 3, 1, 0, 2, 1, 3] }

/** What there is to choose from this turn, from left to right. */
export function optionsAt({ turns, at }) {
  const [right, ...rest] = turns[at].item.opts
  const places = PLACE[rest.length + 1]
  rest.splice(places[at % places.length], 0, right)
  return rest
}

export const helped = ({ tried }) => tried.length >= 2

/** Option i is chosen. The same state back means nothing happened. */
export function choose(state, i) {
  const { turns, at, tried, right, stars } = state
  const opts = optionsAt(state)
  if (right || tried.includes(i) || opts[i] === undefined) return state
  const turn = turns[at]
  if (opts[i] === turn.item.opts[0]) return { ...state, right: true, stars: stars + (helped(state) ? 0 : 1) }
  const missed = { ...state, tried: [...tried, i] }
  return missed.tried.length === 2 && !turn.again ? { ...missed, turns: [...turns, { ...turn, again: true }] } : missed
}

/** The next turn, or null when the round is over. */
export const goOn = (state) => (state.at + 1 < state.turns.length ? { ...state, at: state.at + 1, tried: [], right: false } : null)

/** Has the child learned this sound: its lesson done, its stage passed, or an admin's switch on. */
export const learned = ({ done, passed, allOpen }, sound, stage) => allOpen || passed >= stage || done.includes(sound)

/** The stars on a group's card: one once it is begun, two from half way, three when every word is done. */
export const starsFor = (got, all) => (got >= all ? 3 : got * 2 >= all ? 2 : got > 0 ? 1 : 0)

/** Said and shown when something is right, a different one each time. */
const CHEERS = ['That\u2019s great!', 'Hooray!', 'Wonderful!', 'Well done!', 'Super!', 'You did it!']
export const cheerFor = (n) => CHEERS[n % CHEERS.length]
