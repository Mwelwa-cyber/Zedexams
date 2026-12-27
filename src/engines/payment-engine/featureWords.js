// Small wording helpers for feature names inside a sentence. Pure.
//
// Feature names are stored as headings ("Weekly forecasts", "SBA tasks").
// Lower-casing the whole name, or only its first letter, printed "sba tasks"
// and "sBA tasks", so an acronym keeps its capitals here.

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

/** What a Free teacher can do. Nothing here uses AI: that needs a plan. */
export const FREE_TEACHER_TOOLS = Object.freeze([
  Object.freeze({ label: 'Everything you already made', to: '/teacher/library' }),
  Object.freeze({ label: 'Tests you write yourself', to: '/teacher/assessment-papers' }),
  Object.freeze({ label: 'Your class register', to: '/teacher/register' }),
])

export const FREE_TEACHER_SENTENCE =
  'On the Free plan you can open everything you already made, write your own tests and keep your class register.'
