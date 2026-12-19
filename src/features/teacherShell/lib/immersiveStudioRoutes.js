/**
 * Immersive teacher-studio routes.
 *
 * These are full-screen studios that render their OWN bottom bar pinned to the
 * bottom of the viewport, so the global dashboard dock (Home / Register /
 * Library / Assessments / Calendar) must be suppressed — otherwise two bottom
 * bars stack and collide (the classic "two bottom bars" overlap bug). The
 * studio's own bar plus the top-bar / mobile header back button are the
 * navigation surface there.
 *
 *   • Assessment / exam-paper studio (AssessmentStudio) → its own `.sv-dock`
 *     (Home / Build / Preview / Key / AI), `position: fixed`.
 *
 * The Lesson Plan Studio is deliberately NOT here. Its wizard buttons used to
 * be a bar stuck to the bottom of the phone screen; they now sit in the page
 * at the end of the form on a phone (`.lpw-nav`, lessonStudio.css), so the
 * dock keeps its place there like on every other teacher page and nothing
 * stacks. Putting `lesson-plans` back in the pattern hides the teacher's main
 * navigation for no bar that needs the room.
 *
 * This matches each studio (`.../new` and `.../:id/edit`) but NOT the plain list
 * route (`/teacher/assessment-papers`), which keeps the global nav. Includes
 * the legacy test-papers/exam-papers/assessments paths too — they redirect
 * to the canonical route, but matching here avoids a one-frame nav flash
 * before the redirect commits.
 */
const IMMERSIVE_STUDIO_PATH =
  /^\/teacher\/(assessment-papers|test-papers|assessments|exam-papers)\/(new|[^/]+\/edit)\/?$/

export function isImmersiveStudioPath(pathname = '') {
  return IMMERSIVE_STUDIO_PATH.test(pathname)
}
