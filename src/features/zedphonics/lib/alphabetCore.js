/**
 * The alphabet run as pure state: one letter, one of its sounds, and which of
 * them the child has checked. Letter 26 is the page with all of them.
 */
export const ALL_LETTERS = 26

export const openLetter = (i) => ({ i: Math.max(0, Math.min(ALL_LETTERS, i)), n: 0, ok: [] })

export const openSound = (s, n) => ({ ...s, n })

export const soundDone = (s) => s.ok.includes(s.n)

/** The sound came after the child's turn, so this one is done. */
export const checkSound = (s) => (soundDone(s) ? s : { ...s, ok: [...s.ok, s.n] })

/** The letter's next sound, where it has one that is still to do. */
export const soundAfter = (s, count) => (s.n + 1 < count && !s.ok.includes(s.n + 1) ? s.n + 1 : null)
