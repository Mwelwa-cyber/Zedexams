/**
 * Which learner screens get the WIDE desktop column.
 *
 * Every learner page used to share one column — 780px, centred beside the
 * sidebar — which is a phone layout with margins: on a 1920px monitor the
 * page occupied under half the screen and everything on it was one card
 * per row. The hubs now have real desktop layouts (cards side by side,
 * lists in columns) and need the room; a screen that is ONE list or one
 * piece of reading — a leaderboard, the alerts feed, the school calendar,
 * a subject's topics — does not, because a row stretched to 1200px is
 * harder to read than one at 800.
 *
 * So the width is decided per route, here, and the shell applies it as a
 * class. A page that has not been given a desktop layout stays on the
 * reading column: widening one without reflowing it is the same bug in
 * the other direction. Add a route to WIDE_EXACT only together with the
 * CSS that lays it out at that width.
 */
export const PAGE_WIDTH = Object.freeze({ WIDE: 'wide', READING: 'reading' })

const WIDE_EXACT = Object.freeze([
  '/dashboard',
  '/dashboard-preview',
  '/games',
  '/papers',
  '/papers/leaderboard',
  '/notes',
  '/progress',
  '/study-plan',
  '/focus',
  '/take-quiz',
  '/quizzes',
  '/study-topic',
  '/profile',
])

export function learnerPageWidth(pathname) {
  const path = String(pathname || '').replace(/\/+$/, '') || '/'
  return WIDE_EXACT.includes(path) ? PAGE_WIDTH.WIDE : PAGE_WIDTH.READING
}
