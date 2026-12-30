/**
 * guidedLessons: lessons that Blop, Puff and Zing teach step by step, in the
 * Lessons tab beside Notes.
 *
 * The page a lesson runs on is not exported: it is route-mounted with
 * `lazy(() => import('…/pages/GuidedLessonPage'))`, and it alone reaches the
 * player, the moving friends and the voices. What is here is the tab, which the
 * Notes page shows, and which lessons a grade has. Keep it light.
 */
export { default as LessonsTab } from './components/LessonsTab'
export { lessonsForGrade } from './lib/catalogue'
