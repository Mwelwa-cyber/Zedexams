/**
 * Where a saved document opens to be edited, by type.
 *
 * A lesson plan has its own edit page. Every other studio reads `?gen=<id>`
 * (src/hooks/useGenerationInUrl.js) and saves back to the same document.
 * A type missing from this list has no Edit button: add a studio here once it
 * restores from `?gen`, and the button appears.
 */

import { PLAN_LIMITS, resolveTeacherPlan } from '../../../engines/payment-engine/teacherPlans.js'

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

const STUDIO_ROUTES = Object.freeze({
  scheme_of_work: '/teacher/generate/scheme-of-work',
  weekly_forecast: '/teacher/generate/weekly-forecast',
  record_of_work: '/teacher/generate/record-of-work',
  sba_mark_sheet: '/teacher/generate/sba-tracker',
  mark_schedule: '/teacher/generate/mark-schedule',
  class_timetable: '/teacher/generate/class-timetable',
  sba_plan: '/teacher/generate/sba-planner',
})

export const EDIT_LABELS = Object.freeze({
  lesson_plan: 'Edit plan',
  scheme_of_work: 'Edit scheme',
  weekly_forecast: 'Edit forecast',
  record_of_work: 'Edit record',
  sba_mark_sheet: 'Edit marks',
  mark_schedule: 'Edit marks',
  class_timetable: 'Edit timetable',
  sba_plan: 'Edit SBA plan',
})

/** The address that opens this document for editing, or '' when none does. */
export function studioForDocument(item) {
  if (!item?.id) return ''
  const id = encodeURIComponent(item.id)
  if (item.tool === 'lesson_plan') {
    // Only a plan the studio saved carries `data`; an older one cannot be opened there.
    return isObject(item.data) ? `/teacher/lesson-plans/${id}/edit` : ''
  }
  const route = STUDIO_ROUTES[item.tool]
  return route && isObject(item.output) ? `${route}?gen=${id}` : ''
}

/** Whether this teacher's plan opens the document's studio (as StudioGate decides). */
export function planOpensStudio(tool, userProfile, isAdmin = false) {
  if (isAdmin || resolveTeacherPlan(userProfile) !== 'free') return true
  return (PLAN_LIMITS.free[tool] ?? 0) > 0
}
