// Where subscription reminders (top banner + once-a-day popup) should stay
// quiet: marketing / auth / legal pages, immersive quiz & exam runners, public
// viewers, and the subscription page itself (the user is already acting on
// it there). Kept in one place so the banner and popup never drift.
//
// BOTH subscription routes are listed: teachers now read the same page at
// /teacher/subscription inside the teacher shell, and a teacher sitting on
// their own billing page is the last person who needs an upgrade nudge.

const SUPPRESSED_EXACT = new Set([
  '/', '/welcome', '/login', '/register', '/auth/action',
  '/pricing', '/plans', '/teachers', '/privacy', '/terms', '/status',
  '/blog', '/my-subscription', '/teacher/subscription',
])

const SUPPRESSED_PREFIXES = [
  '/papers', '/share/', '/parent/', '/grade-', '/blog/',
  '/games/play', '/quiz/', '/exam/', '/exam-results', '/teacher/welcome-to-pro',
  // The race screens (Race Zed at /games/duel, Live Challenge at
  // /games/duel/live) are full-screen play surfaces like /games/play: the
  // plan strip sat on top of a countdown and a live round.
  '/games/duel',
  // The family app was retired; /family/* now redirects home. Kept in the
  // list so the redirect frame never paints a plan strip.
  '/family',
  // A guardian's own screens: whatever plan the signed-in account happens to
  // hold is not what they came to act on, and the pay link is never a place
  // to sell them something else.
  '/for-guardians', '/guardian-unlock',
]

export function isReminderSuppressedPath(pathname) {
  if (!pathname) return false
  if (SUPPRESSED_EXACT.has(pathname)) return true
  return SUPPRESSED_PREFIXES.some((p) => pathname.startsWith(p))
}
