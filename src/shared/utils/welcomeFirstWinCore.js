/**
 * Pure rules for the welcome pop-up a NEW account sees once on its home
 * screen — the teacher dashboard (OnboardingTour's first card) and the
 * learner Home (WelcomeFirstWin). Kept free of React, Firebase and the DOM so
 * it tests under plain `node` (welcomeFirstWinCore.test.js →
 * npm run test:welcome-first-win).
 *
 * Why it exists: people signed up and then never tried anything. The tour
 * explains WHERE things are; this offers each role one small, real first
 * result with one button — a teacher's first lesson plan, a learner's
 * Today's Quiz.
 *
 * "New" is decided from the account's creation time, not from the device:
 * a teacher who has used ZedExams for a term and opens it on a new phone has
 * no use for a "make your first lesson plan" pitch. The window is generous
 * (NEW_ACCOUNT_WINDOW_DAYS) because an email sign-up can sit unverified for
 * a day or two before the home screen is ever reached.
 */

/** How long after sign-up an account still counts as new. */
export const NEW_ACCOUNT_WINDOW_DAYS = 14

const DAY_MS = 24 * 60 * 60 * 1000

/** One key per role, so a person with both kinds of account sees each once. */
export const WELCOME_STORAGE_KEYS = Object.freeze({
  teacher: 'zedexams:welcome-first-win:teacher',
  learner: 'zedexams:welcome-first-win:learner',
})

/** Analytics event names — the light record of whether the first step was taken. */
export const WELCOME_EVENTS = Object.freeze({
  shown: 'welcome_first_win_shown',
  started: 'welcome_first_win_started',
  tour: 'welcome_first_win_tour',
  dismissed: 'welcome_first_win_dismissed',
})

/** Firestore Timestamp | Date | ISO/RFC string | ms | null → ms | null. */
export function toMillisLoose(value) {
  if (value == null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value instanceof Date) {
    const t = value.getTime()
    return Number.isNaN(t) ? null : t
  }
  if (typeof value === 'string') {
    const t = Date.parse(value)
    return Number.isNaN(t) ? null : t
  }
  if (typeof value.toMillis === 'function') {
    try {
      const t = value.toMillis()
      return Number.isFinite(t) ? t : null
    } catch {
      return null
    }
  }
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return null
}

/**
 * When the account was made. The profile's own `createdAt` (written by
 * AuthContext at sign-up) wins; Firebase Auth's `metadata.creationTime` is
 * the fallback for a profile still waiting on its serverTimestamp.
 */
export function accountCreatedMs({ profile, user } = {}) {
  return (
    toMillisLoose(profile?.createdAt) ??
    toMillisLoose(user?.metadata?.creationTime) ??
    null
  )
}

/**
 * True for an account made within the window. An unknown creation time is
 * NOT new — the pop-up is a pitch for first-timers, and showing it to a
 * long-standing user is worse than missing one new one.
 */
export function isNewAccount({ createdAtMs, nowMs, windowDays = NEW_ACCOUNT_WINDOW_DAYS } = {}) {
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(nowMs)) return false
  const age = nowMs - createdAtMs
  // A clock a little behind the server's can make a brand-new account look
  // like it was made in the future; that is still a new account.
  if (age < -DAY_MS) return false
  return age <= windowDays * DAY_MS
}

/** Show once per device, and only to a new account. */
export function shouldShowWelcome({ stored, createdAtMs, nowMs, windowDays } = {}) {
  if (stored) return false
  return isNewAccount({ createdAtMs, nowMs, windowDays })
}

/** "Mwila Banda" → "Mwila"; blank or missing → ''. */
export function welcomeFirstName(displayName) {
  if (typeof displayName !== 'string') return ''
  return displayName.trim().split(/\s+/)[0] || ''
}

/** The pop-up's heading, with the person's first name when there is one. */
export function welcomeTitle(firstName) {
  const name = welcomeFirstName(firstName)
  return name ? `Welcome to ZedExams, ${name}!` : 'Welcome to ZedExams!'
}
