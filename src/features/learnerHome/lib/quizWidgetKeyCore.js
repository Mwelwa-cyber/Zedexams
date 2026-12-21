/**
 * quizWidgetKeyCore — when the "Question of the day" widget needs a new key.
 *
 * Pure apart from the hash, so `node` tests it (test:android-quiz-widget).
 */

/** Ask for a fresh key once the widget's is this many days old (keys last 60). */
export const QUIZ_WIDGET_REISSUE_DAYS = 30

/**
 * `status` is QuizWidgetPlugin.status(): `{ placed, hasKey, keyAgeDays, owner }`.
 * `owner` is this learner's tag (quizWidgetOwnerTag).
 */
export function quizWidgetNeedsKey(status, owner) {
  if (!status || status.placed !== true || !owner) return false
  if (status.hasKey !== true) return true
  if (status.owner !== owner) return true
  const age = Number(status.keyAgeDays)
  return !Number.isFinite(age) || age < 0 || age >= QUIZ_WIDGET_REISSUE_DAYS
}

/**
 * Which learner the widget's key belongs to, without putting the uid on the
 * phone's widget storage: the first 16 hex characters of its SHA-256.
 */
export async function quizWidgetOwnerTag(uid) {
  const subtle = globalThis.crypto?.subtle
  if (!uid || !subtle) return ''
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(String(uid)))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}
