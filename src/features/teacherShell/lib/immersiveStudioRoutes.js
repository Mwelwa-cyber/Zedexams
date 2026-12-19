/**
 * Immersive teacher-studio routes.
 *
 * A route listed here is a full-screen studio that renders its OWN bar pinned
 * to the bottom of the viewport, so the global dashboard dock (Home / Register
 * / Library / Assessments / Calendar) is suppressed there — otherwise two
 * bottom bars stack and collide (the classic "two bottom bars" overlap bug).
 *
 * **No route is immersive today, and that is the intended state.**
 *
 *   • The Assessment / exam-paper studio used to be the one entry: it drew a
 *     floating `.sv-dock` (Home / Build / Preview / Key / Bank / AI) and a
 *     round add button along the bottom. Its views now switch from a tab row
 *     pinned under the document bar (`StudioTabs`), and "add" lives in the
 *     builder's toolbar, so nothing of the studio's sits on the bottom edge
 *     and the dock keeps its place there like on every other teacher page.
 *   • The Lesson Plan Studio left earlier for the same reason: its wizard
 *     buttons sit in the page at the end of the form on a phone (`.lpw-nav`).
 *
 * Putting a studio back in the pattern hides the teacher's main navigation,
 * so do it only for a page that really does pin a bar of its own to the
 * bottom. The predicate and its call site in `TeacherLayout` stay so that
 * decision remains one line here rather than a new mechanism.
 */
// `(?!)` can never match, so this pattern matches no path — deliberately. A
// studio that pins its own bottom bar replaces it with its routes, e.g.
// /^\/teacher\/(my-studio)\/(new|[^/]+\/edit)\/?$/
const IMMERSIVE_STUDIO_PATH = /^(?!)$/

export function isImmersiveStudioPath(pathname = '') {
  return IMMERSIVE_STUDIO_PATH.test(pathname)
}
