/**
 * Which teacher tools a plan opens as a locked sample, asked by ROUTE.
 *
 * The rule is StudioGate's (src/app/guards/StudioGate.jsx): opensStudio in the
 * plan catalogue. A feature may not import from src/app, so the route → tool
 * pairs are repeated here; planLocks.test.js reads teacherRoutes.jsx and
 * StudioGate.jsx and fails when they stop agreeing. Presentation only: the gate
 * and the server decide access.
 */
import { opensStudio } from '../../../engines/payment-engine/teacherPlans.js'

export const GATED_ROUTES = Object.freeze({
  '/teacher/lesson-plans/new': 'lesson_plan',
  '/teacher/generate/scheme-of-work': 'scheme_of_work',
  '/teacher/generate/weekly-forecast': 'weekly_forecast',
  '/teacher/generate/record-of-work': 'record_of_work',
  '/teacher/generate/class-timetable': 'class_timetable',
  '/teacher/generate/mark-schedule': 'mark_schedule',
  '/teacher/generate/sba': 'sba_task',
  '/teacher/generate/sba-secondary': 'sba_task',
  '/teacher/generate/sba-tracker': 'sba_tracker',
  '/teacher/generate/sba-planner': 'sba_planner',
  '/teacher/assessment-papers': 'assessment',
  '/teacher/assessment-papers/new': 'assessment',
})

/** Does this address open a locked sample for this teacher? */
export function isRouteLocked(to, userProfile) {
  if (!userProfile) return false
  const tool = GATED_ROUTES[String(to || '').split(/[?#]/)[0]]
  return Boolean(tool) && !opensStudio(tool, userProfile)
}

/**
 * Does this tool need a paid plan? A hub page that is itself open (SBA) counts
 * as locked when every studio behind it is.
 */
export function isStudioLocked(studio, userProfile) {
  if (!studio) return false
  if (isRouteLocked(studio.route, userProfile)) return true
  const behind = studio.routeAliases || []
  return behind.length > 0 && behind.every((to) => isRouteLocked(to, userProfile))
}

/** Rows that lead into a locked studio, left out. Rows with no link stay. */
export function withoutLocked(rows, userProfile) {
  return (rows || []).filter((row) => !isRouteLocked(row?.to, userProfile))
}
