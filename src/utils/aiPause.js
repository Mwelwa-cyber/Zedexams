/**
 * The month's AI limit is used up: what the app says, and how it knows.
 *
 * The server refuses every AI call until the 1st (or until an admin raises the
 * limit). Trying again cannot work before then, so no screen may call it an
 * error or offer "Try again". The server's side is functions/aiPause.js.
 *
 * Pure: no React, no Firebase.
 */
import { AI_ERROR_REASON } from './aiErrorReasons.js'

const ZAMBIA_MS = 2 * 60 * 60 * 1000 // UTC+2, no summer time
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']
// Our sentence, or the one the server sent before it had this wording.
const PAUSE_TEXT = /AI is resting until|monthly AI budget/i

/** The day the limit starts again (00:00 UTC on the 1st), in Zambian words: "1 January". */
export function aiRestsUntil(now = Date.now()) {
  const d = new Date(now)
  const resumes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) + ZAMBIA_MS)
  const today = new Date(now + ZAMBIA_MS)
  // The first two hours of the 1st, when the date alone would read as over.
  if (today.getUTCMonth() === resumes.getUTCMonth()) return "2 o'clock this morning"
  return `${resumes.getUTCDate()} ${MONTHS[resumes.getUTCMonth()]}`
}

/** True for a paused AI call: the thrown error, or the sentence made from it. */
export function isAiPause(errorOrText) {
  if (!errorOrText) return false
  if (typeof errorOrText === 'string') return PAUSE_TEXT.test(errorOrText)
  return errorOrText.details?.reason === AI_ERROR_REASON.MONTHLY_BUDGET_EXHAUSTED ||
    PAUSE_TEXT.test(String(errorOrText.message || ''))
}

/** "The AI is resting until 1 January." With `label`, also what was not made. */
export function aiPauseMessage({ label = '', now = Date.now() } = {}) {
  return `The AI is resting until ${aiRestsUntil(now)}${label ? `, so your ${label} was not made` : ''}.`
}
