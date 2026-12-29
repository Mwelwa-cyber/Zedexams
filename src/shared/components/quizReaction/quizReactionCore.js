/**
 * Who reacts to a quiz answer, and with which picture.
 *
 * Three characters take turns: Zing (the orange friend of quizzes), Chipo (a
 * learner in school uniform) and Madam Mwila (a teacher). Turns are
 * picked from a seed, usually the question number, so the same question always
 * gets the same character and neighbouring questions get different ones.
 *
 * Poses:
 *   celebrate — the answer was right
 *   oops      — the answer was wrong. Kind, never sad: a head-scratch or a
 *               "you can do it" wave, not a frown at the child.
 *   neutral   — no verdict (e.g. a middling result). Only Zing has a neutral
 *               pose, so neutral is always Zing.
 *
 * Pure: no React, no DOM, so it runs under plain `node`.
 */

export const REACTION_CHARACTERS = Object.freeze(['zing', 'chipo', 'mwila'])

export const REACTION_POSES = Object.freeze(['celebrate', 'oops', 'neutral'])

// What Zing does for each pose (shared/characters/ZingFriend.jsx).
const ZING_ACTS = Object.freeze({ celebrate: 'right', oops: 'again', neutral: 'ready' })

const NAMES = Object.freeze({ zing: 'Zing', chipo: 'Chipo', mwila: 'Madam Mwila' })

export function normalisePose(pose) {
  return REACTION_POSES.includes(pose) ? pose : 'neutral'
}

/** The character whose turn it is for this seed. */
export function characterFor(seed = 0) {
  const n = Math.abs(Math.floor(Number(seed) || 0))
  return REACTION_CHARACTERS[n % REACTION_CHARACTERS.length]
}

/**
 * What to draw. `kind: 'zing'` carries the move Zing makes; `kind: 'svg'` carries the key of an animated SVG in ./art (`chipo-correct`).
 */
export function reactionFor({ seed = 0, pose = 'neutral', character } = {}) {
  const p = normalisePose(pose)
  const who = REACTION_CHARACTERS.includes(character) ? character : characterFor(seed)
  if (p === 'neutral' || who === 'zing') {
    return { kind: 'zing', character: 'zing', pose: p, name: NAMES.zing, act: ZING_ACTS[p] }
  }
  return {
    kind: 'svg',
    character: who,
    pose: p,
    name: NAMES[who],
    art: `${who}-${p === 'celebrate' ? 'correct' : 'wrong'}`,
  }
}

/**
 * Three and six right answers in a row are Zing's, whoever's turn it is.
 * `run` counts the right answers in a row up to and including this one.
 * Returns the extra words and Zing's move, or null.
 */
export function runMoment(run) {
  if (run === 3) return { character: 'zing', act: 'three', words: '3 in a row!' }
  if (run === 6) return { character: 'zing', act: 'six', words: '6 in a row!' }
  return null
}
