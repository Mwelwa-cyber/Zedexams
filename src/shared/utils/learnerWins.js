/**
 * learnerWins — a tiny in-memory channel that says "the learner has just
 * finished a quiz" or "today carried their streak on".
 *
 * Its one listener is the upgrade pop-up (features/subscription's
 * WinUpgradeHost), which may only ever follow a win. It is separate from
 * learningMoments beside it because that channel carries a finished SENTENCE
 * for a toast, and stays silent for things that are still a win.
 *
 * Only the newest win is kept, with the time it happened: the listener is a
 * lazy chunk that can arrive after the first one, and it decides for itself
 * when a win is too old to speak about. Nothing is stored beyond the page.
 */
export const WIN = Object.freeze({
  QUIZ: 'quiz_completed',
  STREAK: 'streak_extended',
})

const QUIZ_KINDS = ['quiz', 'daily_quiz']

/**
 * The win inside a `computeLearning` envelope, or null.
 *
 * A streak carried on is named ahead of the quiz that carried it. A REPEAT
 * (the same activity already recorded today) is nothing new: Home re-records
 * a Daily Quiz finished earlier, which must not read as finishing it again.
 *
 * @param {{kind?: string, repeat?: boolean, firstOfDay?: boolean, streak?: number}|null} envelope
 * @returns {{event: string, streak: number}|null}
 */
export function winFromLearning(envelope) {
  if (!envelope) return null
  const streak = Math.max(0, Number(envelope.streak) || 0)
  if (envelope.firstOfDay && streak >= 2) return { event: WIN.STREAK, streak }
  if (!envelope.repeat && QUIZ_KINDS.includes(envelope.kind)) return { event: WIN.QUIZ, streak }
  return null
}

const listeners = new Set()
let waiting = null

/** @param {{event: string, streak?: number}|null} win */
export function publishLearnerWin(win) {
  if (!win?.event) return
  const stamped = { event: win.event, streak: Number(win.streak) || 0, at: Date.now() }
  if (listeners.size === 0) {
    waiting = stamped
    return
  }
  listeners.forEach((fn) => {
    try { fn(stamped) } catch { /* a listener must not break the publisher */ }
  })
}

/** @returns {() => void} unsubscribe */
export function subscribeLearnerWins(fn) {
  listeners.add(fn)
  if (waiting) {
    const held = waiting
    waiting = null
    try { fn(held) } catch { /* as above */ }
  }
  return () => { listeners.delete(fn) }
}

/** Test seam. */
export function resetLearnerWins() {
  listeners.clear()
  waiting = null
}
