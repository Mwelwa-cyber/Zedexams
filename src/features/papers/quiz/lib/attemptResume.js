/**
 * Putting a resumed attempt back on screen without losing the last taps.
 *
 * Every tap is written to the device at once and to the server on a short
 * debounce. A page that closes inside that debounce (a reload, the app
 * swiped away, a phone that died) leaves the device copy one or two answers
 * AHEAD of the server's. On the next Start the server hands back its own
 * answers, and taking them as they are threw those taps away.
 *
 * So the two are UNIONED, and where both hold an answer to the same question
 * the newer copy wins: the device copy carries the time it was saved, the
 * server's summary carries when an answer last reached it, and the device time
 * is moved onto the server's clock with the offset the start call measured.
 *
 * The device copy is only used for the SAME run. It names the attempt it
 * belongs to, and a resumed attempt is always a live one (the server never
 * resumes a submitted paper), so a device copy left over from a finished or
 * abandoned attempt can never be written into a new one. The one exception is
 * a practice run started offline, which has no attempt id yet; its answers are
 * carried into the practice run the server opens next, because practice is
 * never marked by the server and those answers are the learner's own work.
 *
 * Pure: node-tested (test:paper-attempts), no storage, no Firebase.
 */

/** Option indices only; anything else is a corrupt copy and is dropped. */
export function cleanAnswers(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  Object.keys(raw).forEach((id) => {
    const v = raw[id]
    if (Number.isInteger(v) && v >= 0) out[String(id)] = v
  })
  return out
}

/** Does this device copy belong to the run the server just resumed or opened? */
export function deviceCopyBelongs(local, { attemptId, mode }) {
  if (!local || typeof local !== 'object') return false
  if (attemptId && local.attemptId === attemptId) return true
  return mode === 'practice' && local.mode === 'practice' && !local.attemptId
}

/**
 * The answers to show, and the ones the server is missing.
 *
 * @returns {{answers: object, toPatch: object}} `toPatch` is every answer the
 *   device holds that the server does not hold (or holds differently and
 *   older), for the caller to send so the server catches up.
 */
export function mergeResumedAnswers({
  serverAnswers = {},
  serverUpdatedAtMs = null,
  local = null,
  attemptId = null,
  mode = '',
  clockOffsetMs = 0,
} = {}) {
  const server = cleanAnswers(serverAnswers)
  if (!deviceCopyBelongs(local, { attemptId, mode })) return { answers: server, toPatch: {} }
  const mine = cleanAnswers(local.answers)

  const savedAt = Number(local.savedAtMs)
  const serverAt = Number(serverUpdatedAtMs)
  let deviceNewer
  if (!Number.isFinite(serverAt) || serverAt <= 0) deviceNewer = true // nothing has reached the server
  else if (!Number.isFinite(savedAt) || savedAt <= 0) deviceNewer = false
  else deviceNewer = savedAt + (Number(clockOffsetMs) || 0) >= serverAt

  const answers = deviceNewer ? { ...server, ...mine } : { ...mine, ...server }
  const toPatch = {}
  Object.keys(answers).forEach((id) => {
    if (server[id] !== answers[id]) toPatch[id] = answers[id]
  })
  return { answers, toPatch }
}
