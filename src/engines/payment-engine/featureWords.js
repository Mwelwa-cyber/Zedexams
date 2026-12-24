// Small wording helpers for feature names inside a sentence. Pure.
//
// Feature names are stored as headings ("Weekly forecasts", "SBA tasks").
// Lower-casing the whole name, or only its first letter, printed "sba tasks"
// and "sBA tasks", so an acronym keeps its capitals here.

import { FREE_PREVIEW_LIMITS, PLAN_LIMITS } from './teacherPlans.js'

/** "Weekly forecasts" → "weekly forecasts"; "SBA tasks" stays "SBA tasks". */
export function lowerFirst(text) {
  if (!text) return ''
  const second = text.charAt(1)
  const acronym = second !== second.toLowerCase()
  return acronym ? text : text.charAt(0).toLowerCase() + text.slice(1)
}

export function capitalizeFirst(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : ''
}

/** What a Free teacher can do, from the plan catalogue. */
export const FREE_TEACHER_TOOLS = Object.freeze([
  Object.freeze({
    label: `${PLAN_LIMITS.free.lesson_plan} lesson plans a month`,
    to: '/teacher/lesson-plans/new',
  }),
  Object.freeze({
    label: `${PLAN_LIMITS.free.scheme_of_work} schemes of work a month (first ${FREE_PREVIEW_LIMITS.schemePreviewWeeks} weeks)`,
    to: '/teacher/generate/scheme-of-work',
  }),
  Object.freeze({
    label: 'Tests you write yourself',
    to: '/teacher/assessment-papers',
  }),
])

export const FREE_TEACHER_SENTENCE =
  `On the Free plan you can make ${PLAN_LIMITS.free.lesson_plan} lesson plans and ` +
  `${PLAN_LIMITS.free.scheme_of_work} short schemes of work a month, and write your own tests.`
