/**
 * Which teacher tools a plan opens as a locked sample, asked by ROUTE.
 *
 * The rule is StudioGate's (src/app/guards/StudioGate.jsx): on the Free plan a
 * studio is locked when its Free allowance is 0, except the Assessment Paper
 * Studio, which is open for papers made by hand. A feature may not import from
 * src/app, so the route → tool pairs are repeated here;
 * planLocks.test.js reads teacherRoutes.jsx and StudioGate.jsx and fails when
 * they stop agreeing. Presentation only: the gate and the server decide access.
 */
import { PLAN_LIMITS } from '../../../engines/payment-engine/teacherPlans.js'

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

export const OPEN_WITHOUT_AI = Object.freeze(['assessment'])

/** Does this address open a locked sample on this plan? */
export function isRouteLocked(to, plan) {
  if (plan !== 'free') return false
  const tool = GATED_ROUTES[String(to || '').split(/[?#]/)[0]]
  if (!tool || OPEN_WITHOUT_AI.includes(tool)) return false
  return !((PLAN_LIMITS.free[tool] ?? 0) > 0)
}

/**
 * Does this tool need a paid plan? A hub page that is itself open (SBA) counts
 * as locked when every studio behind it is.
 */
export function isStudioLocked(studio, plan) {
  if (!studio) return false
  if (isRouteLocked(studio.route, plan)) return true
  const behind = studio.routeAliases || []
  return behind.length > 0 && behind.every((to) => isRouteLocked(to, plan))
}

/** Rows that lead into a locked studio, left out. Rows with no link stay. */
export function withoutLocked(rows, plan) {
  return (rows || []).filter((row) => !isRouteLocked(row?.to, plan))
}
