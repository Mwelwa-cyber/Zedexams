/**
 * learningMoments — a tiny in-memory channel between the code that records a
 * finished activity (utils/learningDay.js, which has no React) and the one
 * component that says something about it (LearningMomentToasts).
 *
 * A moment published with nobody listening is KEPT (newest few) and handed to
 * the first subscriber, so a message earned on a screen that is unmounting is
 * not lost. Nothing is stored beyond the page's lifetime.
 */
const listeners = new Set()
let waiting = []
const MAX_WAITING = 3

/** @param {{tone: string, text: string}} moment */
export function publishLearningMoment(moment) {
  if (!moment?.text) return
  if (listeners.size === 0) {
    waiting = [...waiting, moment].slice(-MAX_WAITING)
    return
  }
  listeners.forEach((fn) => {
    try { fn(moment) } catch { /* a listener must not break the publisher */ }
  })
}

/** @returns {() => void} unsubscribe */
export function subscribeLearningMoments(fn) {
  listeners.add(fn)
  if (waiting.length) {
    const held = waiting
    waiting = []
    held.forEach((m) => { try { fn(m) } catch { /* as above */ } })
  }
  return () => { listeners.delete(fn) }
}

/** Test seam. */
export function resetLearningMoments() {
  listeners.clear()
  waiting = []
}
