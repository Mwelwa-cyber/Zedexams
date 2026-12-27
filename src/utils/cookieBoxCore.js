/**
 * When the cookie box ("Can we see which lessons get used?") may be on screen
 * on the website. The owner's rules (26 Dec 2026):
 *
 *   • Never on the first page somebody opens. It comes on their second page.
 *   • Never while they sign in, join, pay, or do a quiz, an exam or a game.
 *
 * Nothing is counted before an answer, so asking later costs no privacy.
 *
 * Pure: no React, no DOM. Test: cookieBoxCore.test.js → npm run test:cookie-box
 */

/** This tab's first page, or SECOND_PAGE once a second one has been opened. */
export const COOKIE_BOX_KEY = 'zedexams:cookie-box'
export const SECOND_PAGE = 'second-page'

export function pagePath(pathname) {
  return String(pathname || '').replace(/\/+$/, '') || '/'
}

const QUIET_PATHS = [
  // Signing in, joining, setting up.
  /^\/(login|register|setup|verify-email|auth)(\/|$)/,
  // Paying. The checkout window is drawn above the box on every other page.
  /^\/(guardian-unlock|my-subscription|teacher\/subscription)(\/|$)/,
  // A quiz, an exam or a game being played. The lists of them are not quiet.
  /^\/(quiz|exam)\/[^/]/,
  /^\/(take-quiz|quizzes|daily)$/,
  /^\/papers\/[^/]+\/(quiz|practice)$/,
  /^\/topics\/[^/]+\/[^/]+\/[^/]/,
  /^\/games\/(play|duel|daily)(\/|$)/,
  /^\/games\/bee\/[^/]+\/play$/,
  // A child on a Zedphonics screen; its front page and the teacher's pages are not quiet.
  /^\/zedphonics\/(?!teacher(\/|$)|worksheets$)/,
  // The page with the same choice on it.
  /^\/preferences$/,
]

export function isCookieBoxQuietPath(pathname) {
  const path = pagePath(pathname)
  return QUIET_PATHS.some((quiet) => quiet.test(path))
}

/**
 * What to remember after a page is shown.
 *
 * A page that changes by itself, before anybody has pressed a link or a button,
 * is a redirect ("/" sending a signed-in learner Home), so it is still the
 * first page. The learner tabs REPLACE the history entry, so the kind of navigation
 * cannot tell a press from a redirect.
 *
 * @param {string|null} remembered  what COOKIE_BOX_KEY holds
 * @param {string} pathname         the page on screen
 * @param {boolean} pressed         has the person pressed a link or a button
 */
export function nextCookieBoxMemory(remembered, pathname, pressed) {
  if (remembered === SECOND_PAGE) return SECOND_PAGE
  const path = pagePath(pathname)
  if (!remembered || remembered === path) return path
  return pressed ? SECOND_PAGE : path
}

export function mayShowCookieBox(remembered, pathname) {
  return remembered === SECOND_PAGE && !isCookieBoxQuietPath(pathname)
}
