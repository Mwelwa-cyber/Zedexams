import { hasLearnerPortalAccess } from '../engines/payment-engine/subscriptionConfig.js'
import { isLearnerRole, isSuperAdmin } from './permissions.js'
import { crossesPortals } from './portalRedirects.js'

export function getRoleLandingPath(profileOrFlags, fallback = '/dashboard') {
  const role = typeof profileOrFlags === 'string'
    ? profileOrFlags
    : profileOrFlags?.role

  if (profileOrFlags?.isAdmin || role === 'admin' || role === 'superAdmin') return '/admin'
  if (profileOrFlags?.isTeacher || role === 'teacher') return '/teacher'
  if (role === 'parent') return '/family'
  // The legacy 'student' spelling lands here too — read from the one set in
  // permissions.js, so this can never again say "learner" about a role that
  // AuthContext's isLearner calls something else.
  if (isLearnerRole(role)) return '/dashboard'
  return fallback
}

/**
 * First path segment of every route App.jsx wraps in <LearnerOnlyRoute>.
 *
 * A teacher account cannot open any of these, and nor can any other account
 * without learner-portal access — the portals are separate, so LearnerOnlyRoute
 * renders a refusal card instead of the page. That card is the right answer
 * when somebody types or bookmarks a learner URL; it is the WRONG answer when
 * the app itself sent them there, which is what this list exists to prevent
 * (see resolvePostAuthPath).
 *
 * Kept as first segments rather than full patterns because that is what a
 * stashed `from` location gives us, and it degrades safely: a new learner
 * route under an existing segment is covered the day it is added.
 * `test:learner-only-routes` reads App.jsx and fails if this drifts in either
 * direction — a learner-only segment missing here, or an entry here that no
 * longer names one.
 */
export const LEARNER_ONLY_SEGMENTS = Object.freeze([
  // The Daily Quiz, which replaced the Daily Exam rotation.
  //
  // `exam` and `exams` are NOT listed any more, and that is the bidirectional
  // half of this guard doing its job: both are now plain <Navigate> redirects
  // into /daily rather than <LearnerOnlyRoute> pages, and a stale entry here
  // would discard a destination a teacher is entitled to.
  //
  // `exam-results` stays, because it is still a live learner-only page — a
  // learner's past daily-exam attempts outlived the mechanism that produced
  // them, and the attempt link is the only way back to one.
  //
  // `calendar`, `my-stats`, `my-results` and `my-badges` left the list on
  // 2026-08-20 for the same reason `exam`/`exams` did: the five
  // pre-redesign learner pages were retired and those four paths are plain
  // <Navigate> redirects now (→ /timetable, /progress, /progress,
  // /profile). `dashboard` stays and covers the fifth, since
  // /dashboard/classic redirects within a segment that is still a live
  // learner-only page.
  'daily',
  'dashboard',
  'dashboard-preview',
  'exam-results',
  // The Z-Study Focus room (/focus).
  'focus',
  'guardian',
  'lessons',
  'notes',
  'notifications',
  'quiz',
  'quizzes',
  'results',
  'progress',
  // The learner's School Calendar (/school-calendar). Distinct from
  // 'calendar', which left this list when the pre-redesign page became a
  // redirect to /timetable.
  'school-calendar',
  // 'search' left this list on 2026-12-20, when /search became a redirect
  // to /dashboard (which is listed, so the destination is still caught).
  'setup',
  'study-plan',
  // Z-Study "Study a topic" with Set as goal (/study-topic).
  'study-topic',
  // Z-Study "Take a quiz" (/take-quiz).
  'take-quiz',
  // The learner's own study timetable (/study-timetable), Z-Study.
  'study-timetable',
  'subjects',
  // 'timetable' left this list on 2026-12-24: the exam timetable is public.
])

const LEARNER_ONLY = new Set(LEARNER_ONLY_SEGMENTS)

/**
 * True when `path` is an in-app path only the learner portal serves.
 *
 * Anything that is not a plain in-app path — an empty value, a protocol-
 * relative `//host` that would leave the site, an absolute URL — is not
 * classified here; resolvePostAuthPath discards those outright rather than
 * asking this.
 */
export function isLearnerOnlyPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false
  const segment = path.split(/[?#]/, 1)[0].split('/')[1] || ''
  return LEARNER_ONLY.has(segment)
}

/** A stashed `from` we are willing to navigate to at all. */
function isSafeInAppPath(path) {
  return typeof path === 'string'
    && path.startsWith('/')
    && !path.startsWith('//')   // protocol-relative — leaves the site
    && !path.startsWith('/\\')  // some engines normalise this to //
}

/**
 * The page a /login link asks to return to: `?next=` or `?redirect=`, as
 * `{ pathname, search }` like the router's own location, or null.
 *
 * A URL anybody can write, so it is parsed rather than pattern-matched: the
 * parser drops tabs and newlines that would hide a second slash, and anything
 * that leaves this site, or comes back to a sign-in page, is refused.
 */
export function returnLocationFromSearch(search) {
  const params = new URLSearchParams(search || '')
  const raw = params.get('next') || params.get('redirect')
  if (!raw || !raw.startsWith('/')) return null
  const base = 'https://in-app.invalid'
  let url
  try { url = new URL(raw, base) } catch { return null }
  if (url.origin !== base || !isSafeInAppPath(url.pathname)) return null
  if (['/login', '/register', '/verify-email'].includes(url.pathname)) return null
  return { pathname: url.pathname, search: url.search }
}

/**
 * Where to land a user once auth completes.
 *
 * A guard that bounces someone to /login or /verify-email stashes the page
 * they wanted in location.state.from, and honouring it is what makes a
 * refresh of /teacher/assessment-papers come back to the same page. But the
 * stash records what the BROWSER asked for, not what the account can open —
 * so a teacher who follows a learner's /notes/:id link (or restores an old
 * tab, or has one bookmarked) was signed in and then sent straight to a
 * learner route, where LearnerOnlyRoute blocked them. From the teacher's side
 * that reads as "I signed in and the app opened the wrong portal", because
 * that is exactly what happened.
 *
 * So the destination is checked against the role before it is used. A `from`
 * the account cannot open is discarded for the role's own landing page — no
 * card, no bounce, no loop.
 *
 * The check mirrors LearnerOnlyRoute rather than approximating it, and does so
 * by calling the same predicate the guard's `canAccessLearnerPortal` flag is
 * derived from. That is the whole point: an approximation that is stricter
 * strands somebody on their landing page when the page they asked for would
 * have opened, and one that is looser signs them in and drops them on a
 * refusal card — which is the reported bug. A parent with no learner-portal
 * access followed a learner `/notes/:id` link, and the stash sent them there
 * the moment they signed in, every time.
 *
 * Admins and learners are never redirected: the guard lets both through on
 * role alone, before plan state is consulted at all.
 *
 * A refusal is not the only way a stash can be wrong, and the second way is
 * what the /profile report turned out to be. A SHARED surface that
 * PortalRouteGuard moves the account off — `/profile` for a teacher, whose own
 * profile is `/settings/profile` — passes the learner-only check (an admin and
 * a learner both render `/profile`) and is still the wrong place to sign
 * somebody in. Both classes are discarded for the landing page; see the body.
 */
export function resolvePostAuthPath(profileOrFlags, fromPath, fallback = '/dashboard') {
  const landing = getRoleLandingPath(profileOrFlags, fallback)
  if (!isSafeInAppPath(fromPath)) return landing

  // Refused outright by LearnerOnlyRoute — the original case above.
  if (isLearnerOnlyPath(fromPath) && !canOpenLearnerRoutes(profileOrFlags)) return landing

  // Not refused, but not this account's either: a shared surface that
  // PortalRouteGuard moves them off the moment it renders. `/profile` is the
  // one that was reported — it is not in LEARNER_ONLY_SEGMENTS (an admin and
  // a learner both render it), so the check above let it through, and a
  // teacher with it stashed was returned to the learner Navbar on every
  // single sign-in.
  //
  // DISCARDED for the landing page, not mapped to the guard's destination,
  // and the difference is the whole answer to the report. Mapping would sign
  // a teacher in and open their Settings > Profile panel; sign-in is the one
  // moment when the account's own home is what was asked for. Mid-session the
  // guard still maps, because there the account asked for that page.
  if (crossesPortals(profileOrFlags, fromPath)) return landing

  return fromPath
}

/**
 * Would LearnerOnlyRoute LET this account onto a learner route?
 *
 * Kept beside `resolvePostAuthPath` because it exists only to answer that
 * question the same way the guard does — role first (admins and learners are
 * through before anything else is read), then teachers refused outright, then
 * everyone else on the plan predicate the guard's own flag comes from.
 *
 * Exported because redirecting is only half of it. `resolvePostAuthPath` stops
 * the app SENDING a teacher to a learner route after sign-in; it says nothing
 * about the app OFFERING one. The learner tab bar did exactly that — Home
 * pointed at /dashboard for every account that rendered it, including the
 * teachers and guardians who meet the bar on the two public routes that mount
 * the learner shell (/papers, /games) — so a teacher who tapped Home to get
 * home was answered with "Teacher accounts stay in the teacher portal",
 * drawn inside the very shell whose bar had just sent them there.
 *
 * The rule this file already stated for redirects governs offers too: the
 * refusal card is the right answer when somebody types or bookmarks a learner
 * URL, and the wrong one when the app itself pointed them at it. So a
 * navigation surface asks this before it draws a learner destination, and the
 * guard and the bar cannot disagree because there is one predicate.
 */
export function canOpenLearnerRoutes(profileOrFlags) {
  const profile = typeof profileOrFlags === 'string' ? { role: profileOrFlags } : profileOrFlags
  const role = profile?.role
  const isAdmin = profile?.isAdmin || role === 'admin' || role === 'superAdmin'
  // `isLearnerRole`, not `role === 'learner'`, for the reason getRoleLandingPath
  // states above it: AuthContext derives its own `isLearner` flag from that set,
  // so the legacy 'student' spelling is a learner to the GUARD. Spelling it out
  // by hand here made this predicate stricter than the guard it mirrors, and a
  // free legacy learner then fell through to the plan check and came back
  // false — invisible while the only caller was `resolvePostAuthPath` (which
  // lands them on /dashboard either way), and immediately visible the moment a
  // tab bar asked: it took Home and Notes off a learner's own navigation.
  const isLearner = profile?.isLearner || isLearnerRole(role)

  if (isAdmin || isLearner) return true
  if (profile?.isTeacher || role === 'teacher') return false
  return hasLearnerPortalAccess(profile)
}

/**
 * Does this account have the learner's own Profile and Settings to open?
 *
 * Narrower than `canOpenLearnerRoutes`, on purpose. `/profile` and `/settings`
 * are open to every signed-in account, but only a learner, or an admin in
 * Learner view, gets the learner app there: a teacher and a grown-up are taken
 * to screens of their own, and a visitor meets the sign-in page. So the learner
 * menu names the two only for the first pair. A profile still loading is a no.
 */
export function hasLearnerAccountPages(profile) {
  return Boolean(profile) && (isLearnerRole(profile) || isSuperAdmin(profile))
}
