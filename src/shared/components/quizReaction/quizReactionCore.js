/**
 * What Zing, the orange friend of quizzes, does at an answer and at the end.
 *
 * Poses:
 *   celebrate — the answer was right
 *   oops      — the answer was wrong. Kind, never sad: a "go again" card, not
 *               a frown at the child.
 *   neutral   — no verdict (e.g. a middling result)
 *
 * Zing used to take turns with Chipo (a learner) and Madam Mwila (a teacher).
 * Their drawings are kept in ./art, and nothing shows them.
 *
 * Pure: no React, no DOM, so it runs under plain `node`.
 */

// The moves are in shared/characters/zing/zingMovesCore.js.
const ACTS = Object.freeze({ celebrate: 'right', oops: 'again', neutral: 'ready' })

export const REACTION_POSES = Object.freeze(Object.keys(ACTS))

/** Zing's move for a pose. An unknown pose is no verdict. */
export function actFor(pose) {
  return REACTION_POSES.includes(pose) ? ACTS[pose] : ACTS.neutral
}

/**
 * Three and six right answers in a row get a move and words of their own.
 * `run` counts the right answers in a row up to and including this one.
 */
export function runMoment(run) {
  if (run === 3) return { act: 'three', words: '3 in a row!' }
  if (run === 6) return { act: 'six', words: '6 in a row!' }
  return null
}
