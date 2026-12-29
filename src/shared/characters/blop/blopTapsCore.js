/**
 * What a tap on Blop does next. Pure: the time and what Blop is doing in, the
 * move and the sound out.
 *
 * Taps take turns: a wave, a jump, a giggle. Someone who keeps tapping gets a
 * long laugh. A move that has started is always finished first, so Blop never
 * jumps from one pose to another; the tap still answers with a small pop.
 */
const TURNS = ['hi', 'jump', 'giggle']
const SOUNDS = { hi: 'pop', jump: 'hop', giggle: 'giggle', laugh: 'laugh' }
/** This many taps in this many milliseconds is someone who keeps tapping. */
const MANY = 5
const WITHIN = 2600

export function createTaps() {
  let turn = 0
  let taps = []
  let next = null
  const begin = (move) => {
    next = null
    if (move === 'laugh') taps = []
    return { move, sound: SOUNDS[move] }
  }
  const takeTurn = () => { const move = TURNS[turn % TURNS.length]; turn += 1; return move }
  return {
    /**
     * @param {number} now  milliseconds
     * @param {string|null} doing  the move it is in the middle of, 'greeting' or 'walk', or null
     * @returns {{move?: string, sound?: string}}  a move to start now, and a sound to make
     */
    tap(now, doing) {
      taps = [...taps.filter((at) => now - at < WITHIN), now]
      const many = taps.length >= MANY
      if (!doing) return begin(many ? 'laugh' : takeTurn())
      if (doing === 'walk') return { sound: 'pop' }
      if (doing === 'laugh') return {}
      if (many) next = 'laugh'
      else if (doing === 'greeting') next ??= takeTurn()
      return doing === 'giggle' ? {} : { sound: 'pop' }
    },
    /** What was asked for while it was busy, to start once it has finished. */
    afterwards: () => (next ? begin(next) : null),
    /** Forgets what was asked for, when Blop is scrolled away or has to walk. */
    forget() { next = null; taps = [] },
  }
}
