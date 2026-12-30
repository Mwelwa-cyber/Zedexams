/**
 * guidedLessons: lessons that Blop, Puff and Zing teach step by step, in the
 * Lessons tab beside Notes.
 *
 * The page a lesson runs on is not exported: it is route-mounted with
 * `lazy(() => import('…/pages/GuidedLessonPage'))`, and it alone reaches the
 * player, the moving friends and the voices. What is here is the tab, which the
 * Notes page shows, and which lessons a grade has. The tab is loaded when it is
 * opened, so Notes itself carries only the lessons' names: render it in a
 * <Suspense>.
 */
import { lazy } from 'react'

export const LessonsTab = lazy(() => import('./components/LessonsTab'))
export { lessonsForGrade } from './lib/catalogue'
/** The friends' voices and lips, for Blop's welcome (features/blopWelcome). Fetched when Blop is about to speak. */
export const loadTalking = () => import('./player/talking')
