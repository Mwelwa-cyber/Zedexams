/**
 * Who reacts to a quiz answer, and with which picture.
 *
 * Three characters take turns: Zed (the platform's robot, real 3D poses),
 * Chipo (a learner in school uniform) and Madam Mwila (a teacher). Turns are
 * picked from a seed, usually the question number, so the same question always
 * gets the same character and neighbouring questions get different ones.
 *
 * Poses:
 *   celebrate — the answer was right
 *   oops      — the answer was wrong. Kind, never sad: a head-scratch or a
 *               "you can do it" wave, not a frown at the child.
 *   neutral   — no verdict (e.g. a middling result). Only Zed has a neutral
 *               pose, so neutral is always Zed thinking.
 *
 * Pure: no React, no DOM, so it runs under plain `node`.
 */

export const REACTION_CHARACTERS = Object.freeze(['zed', 'chipo', 'mwila'])

export const REACTION_POSES = Object.freeze(['celebrate', 'oops', 'neutral'])

const ZED_POSE_ART = Object.freeze({
  celebrate: '/images/characters/poses/zed-celebrate.webp',
  oops: '/images/characters/poses/zed-oops.webp',
  neutral: '/images/characters/poses/zed-thinking.webp',
})

const NAMES = Object.freeze({ zed: 'Zed', chipo: 'Chipo', mwila: 'Madam Mwila' })

export function normalisePose(pose) {
  return REACTION_POSES.includes(pose) ? pose : 'neutral'
}

/** The character whose turn it is for this seed. */
export function characterFor(seed = 0) {
  const n = Math.abs(Math.floor(Number(seed) || 0))
  return REACTION_CHARACTERS[n % REACTION_CHARACTERS.length]
}

/**
 * What to draw. `kind: 'image'` carries a picture URL (Zed's poses);
 * `kind: 'svg'` carries the key of an animated SVG in ./art (`chipo-correct`).
 */
export function reactionFor({ seed = 0, pose = 'neutral', character } = {}) {
  const p = normalisePose(pose)
  const who = REACTION_CHARACTERS.includes(character) ? character : characterFor(seed)
  if (p === 'neutral' || who === 'zed') {
    return { kind: 'image', character: 'zed', pose: p, name: NAMES.zed, src: ZED_POSE_ART[p] }
  }
  return {
    kind: 'svg',
    character: who,
    pose: p,
    name: NAMES[who],
    art: `${who}-${p === 'celebrate' ? 'correct' : 'wrong'}`,
  }
}
