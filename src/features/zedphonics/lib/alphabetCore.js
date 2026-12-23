/**
 * The alphabet run as pure state: one letter, one of its sounds, and how far
 * the finger has slid. Letter 26 is the page with all of them.
 */
export const ALL_LETTERS = 26
export const LINE_DONE = 0.94

export const openLetter = (i) => ({
  i: Math.max(0, Math.min(ALL_LETTERS, i)), n: 0, p: 0, ok: [], held: false, begun: false,
})

export const openSound = (s, n) => ({ ...s, n, p: s.ok.includes(n) ? 1 : 0, held: false, begun: false })

/**
 * Slide to `p` (0 to 1). A big jump moves on only a little, so the finger really
 * slides. A sound that was done stays done, and its arrow still slides back and
 * on again, as often as the child likes.
 */
export function slideLetter(s, p) {
  const to = Math.max(0, Math.min(1, p > s.p + 0.35 ? s.p + 0.35 : p))
  if (to < LINE_DONE) return { ...s, p: to, begun: true }
  return { ...s, p: 1, ok: s.ok.includes(s.n) ? s.ok : [...s.ok, s.n], held: false, begun: true }
}

/** The arrow goes home, to be slid once more. */
export const slideHome = (s) => ({ ...s, p: 0, held: false, begun: false })

export const soundDone = (s) => s.ok.includes(s.n)

/**
 * "Your turn!", said before a child says a sound. Amy's recording is being
 * picked; until its file is in RECORDINGS the device's own voice says it. It is
 * a phrase and never a letter's sound, so that is safe.
 */
export const YOUR_TURN = 'say:your-turn'
