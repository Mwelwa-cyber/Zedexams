/**
 * The first quiz: a new learner goes from picking their grade straight into
 * Today's Quiz, and Home keeps that quiz at the top until it is finished.
 *
 * It IS Today's Quiz (same questions, same marking, same streak), opened by an
 * address that skips the intro and ends on one place to start.
 *
 * What is kept is one word per learner on this phone, because brothers and
 * sisters share phones. Losing it (another phone, storage blocked) costs only
 * the place at the top of Home: the answers are on the server.
 */

export const FIRST_QUIZ_PATH = '/daily?first=1'

export const FIRST_QUIZ = Object.freeze({ WAITING: 'waiting', DONE: 'done' })

const keyFor = (uid) => `zedexams:first-quiz:${uid}`

const deviceStorage = () => {
  try { return globalThis.localStorage || null } catch { return null }
}

/** 'waiting', 'done', or null for a learner who was never sent to one here. */
export function readFirstQuiz(uid, storage = deviceStorage()) {
  if (!uid) return null
  try {
    const value = storage?.getItem(keyFor(uid))
    return Object.values(FIRST_QUIZ).includes(value) ? value : null
  } catch {
    return null
  }
}

/** Set up is finished: the first quiz is this learner's next step. */
export function markFirstQuizWaiting(uid, storage = deviceStorage()) {
  if (!uid) return
  try { storage?.setItem(keyFor(uid), FIRST_QUIZ.WAITING) } catch { /* no storage: Home keeps its usual order */ }
}

/** Any finished daily quiz settles it. Writes nothing for anyone else. */
export function markFirstQuizDone(uid, storage = deviceStorage()) {
  if (readFirstQuiz(uid, storage) !== FIRST_QUIZ.WAITING) return
  try { storage.setItem(keyFor(uid), FIRST_QUIZ.DONE) } catch { /* it stays at the top of Home */ }
}
