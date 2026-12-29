/**
 * The words and the face at the end of anything a learner finishes
 * (FinishCard). Pure, so it runs under plain `node`.
 *
 * Two rules. Every line is true for its whole band, and nothing ever blames:
 * a low score gets a kind face and the next thing to do, never a red screen.
 *
 * `percent` is null when there is no score to show: a finished note, a practice
 * set, a result still waiting to be marked.
 */

/** A real score, 0 to 100, or null. */
export function finishPercent(percent) {
  if (percent === null || percent === undefined || percent === '') return null
  const n = Number(percent)
  if (!Number.isFinite(n)) return null
  return Math.min(100, Math.max(0, Math.round(n)))
}

/** The character's pose (quizReactionCore). `oops` is a kind "go again", not a frown. */
export function finishPose(percent) {
  const p = finishPercent(percent)
  return p === null || p >= 60 ? 'celebrate' : 'oops'
}

/** Paper pieces fall for a high score only. */
export function finishCelebrates(percent) {
  const p = finishPercent(percent)
  return p !== null && p >= 80
}

export function finishTitle(percent, name = '') {
  const p = finishPercent(percent)
  const who = String(name || '').trim()
  const to = who ? `, ${who}` : ''
  if (p === null) return `You finished it${to}!`
  if (p >= 80) return `Great work${to}!`
  if (p >= 60) return `Well done${to}!`
  if (p >= 40) return `Good try${to}!`
  return `You finished it${to}!`
}

export function finishLine(percent) {
  const p = finishPercent(percent)
  if (p === null) return 'That is one more thing done.'
  if (p === 100) return 'You got every one right.'
  if (p >= 80) return 'You got most of them right.'
  if (p >= 60) return 'You got more than half right.'
  if (p >= 40) return 'You are on your way. Look at the ones you missed, then try again.'
  return 'Now you know what to practise next.'
}
