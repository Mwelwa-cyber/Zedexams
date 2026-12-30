/**
 * Which page the Android app opens again after the phone closed it.
 *
 * Android stops an app in the background when memory runs low, so a learner who
 * went from a note to WhatsApp came back to Home. The app keeps the last page on
 * the device and opens it again, with Home behind it (LastPage.jsx).
 *
 * Only pages named here are kept: reading, practising and a teacher's own work.
 * Signing in, paying, consent, set-up and settings are left out by not being
 * named. Pure; test: src/app/lastPageCore.test.js.
 */
export const LAST_PAGE_KEY = 'zs:last-page'
export const LAST_PAGE_MAX_AGE_MS = 30 * 60 * 1000

const REOPEN = [
  /^\/papers(\/[^/]+(\/[^/]+)?)?$/,
  /^\/my-papers$/,
  /^\/topics(\/[^/]+\/[^/]+\/[^/]+)?$/,
  /^\/(timetable|school-calendar|offline)$/,
  /^\/notes(\/[^/]+)?$/,
  /^\/notes\/lessons\/[^/]+$/,
  /^\/subjects\/[^/]+$/,
  /^\/(progress|study-plan|study-timetable|study-topic|focus|take-quiz|daily)$/,
  /^\/quizzes(\/all)?$/,
  /^\/(quiz|results)\/[^/]+$/,
  /^\/games(\/(stickers|know-zambia|daily|leaderboard|bee))?$/,
  /^\/zedphonics$/,
  /^\/teacher\/(assessment-papers|lesson-plans|lessons|generate|sba|templates|library|drafts|notes-guides|syllabi|calendar|curriculum|attendance|register)(\/[^?]*)?$/,
]

/** May this page (query allowed) be opened again by itself? */
export function mayReopen(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return false
  const bare = path.split(/[?#]/)[0]
  return REOPEN.some((pattern) => pattern.test(bare))
}

/** What to keep for this page, as text, or null when nothing is to be kept. */
export function lastPageRecord({ path, uid, now }) {
  return uid && mayReopen(path) ? JSON.stringify({ path, uid, at: now }) : null
}

/**
 * The page to open again, or null.
 *
 * @param {{raw: string|null, uid: string, now: number}} args what is on the
 *   device, who is signed in, and the time
 */
export function pageToReopen({ raw, uid, now }) {
  let kept
  try { kept = JSON.parse(raw) } catch { return null }
  if (!kept || !uid || kept.uid !== uid || !mayReopen(kept.path)) return null
  const age = now - kept.at
  return age >= 0 && age < LAST_PAGE_MAX_AGE_MS ? kept.path : null
}
