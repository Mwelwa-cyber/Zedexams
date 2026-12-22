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

/** Slide to `p` (0 to 1). A big jump moves on only a little, so the finger really slides. */
export function slideLetter(s, p) {
  if (s.ok.includes(s.n)) return s
  const to = Math.max(0, Math.min(1, p > s.p + 0.35 ? s.p + 0.35 : p))
  if (to < LINE_DONE) return { ...s, p: to, begun: true }
  return { ...s, p: 1, ok: [...s.ok, s.n], held: false, begun: true }
}

export const soundDone = (s) => s.ok.includes(s.n)
