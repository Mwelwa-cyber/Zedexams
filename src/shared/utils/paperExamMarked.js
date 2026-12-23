/**
 * paperExamMarked — a tiny in-memory channel that says "a past-paper exam has
 * just been marked for the learner signed in on this device".
 *
 * Published by the past-paper quiz once the server returns the marks. Its one
 * listener (LearningMomentToasts, mounted once in App.jsx) records the exam in
 * the streak and the XP, which every other quiz does when it is saved: an exam
 * attempt is written by the server, so no save on this device could do it.
 *
 * Publish it only for a marking that has just happened, never when an old
 * result is opened again. An event with nobody listening is kept (newest few)
 * for the first subscriber. Nothing is stored beyond the page.
 */
const listeners = new Set()
let waiting = []
const MAX_WAITING = 3

/** @param {{uid: string, attemptId: string, percentage?: number, at?: number}|null} event */
export function publishPaperExamMarked(event) {
  if (!event?.uid || !event?.attemptId) return
  const clean = {
    uid: String(event.uid),
    attemptId: String(event.attemptId),
    percentage: Number.isFinite(Number(event.percentage)) ? Number(event.percentage) : null,
    at: Number(event.at) || Date.now(),
  }
  if (listeners.size === 0) {
    waiting = [...waiting, clean].slice(-MAX_WAITING)
    return
  }
  listeners.forEach((fn) => {
    try { fn(clean) } catch { /* a listener must not break the publisher */ }
  })
}

/** @returns {() => void} unsubscribe */
export function subscribePaperExamMarked(fn) {
  listeners.add(fn)
  if (waiting.length) {
    const held = waiting
    waiting = []
    held.forEach((e) => { try { fn(e) } catch { /* as above */ } })
  }
  return () => { listeners.delete(fn) }
}

/** Test seam. */
export function resetPaperExamMarked() {
  listeners.clear()
  waiting = []
}
