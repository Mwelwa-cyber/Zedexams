/**
 * lessonPlanLink — the address that opens the Lesson Plan Studio with details
 * filled in.
 *
 * Pass what the calling page holds: the grade in any spelling the app stores
 * ('G5', '5', 'Grade 5', 'F1'), the subject as a name or a syllabus key, the
 * topic and sub-topic as printed. The studio matches each one against the
 * loaded syllabus and ignores what it cannot match
 * (features/lessonPlanStudio/lib/lessonLinkContext.js), so a caller never has
 * to check first. Blank values are left out of the address.
 *
 * This is the studio's own address. The old one still works and carries the
 * same query across, but nothing in src may link to it
 * (test:lesson-plan-routing).
 *
 * Pure — no React, no Firebase.
 */

export const LESSON_PLAN_STUDIO_PATH = '/teacher/lesson-plans/new'

const FIELDS = ['grade', 'subject', 'topic', 'subtopic', 'term', 'week', 'curriculum']

/**
 * @param {{ grade?: string|number, subject?: string, topic?: string,
 *   subtopic?: string, term?: string|number, week?: string|number,
 *   curriculum?: string }} [details]
 * @returns {string}
 */
export function lessonPlanLink(details = {}) {
  const params = new URLSearchParams()
  for (const field of FIELDS) {
    const value = String(details?.[field] ?? '').trim()
    if (value) params.set(field, value)
  }
  const query = params.toString()
  return query ? `${LESSON_PLAN_STUDIO_PATH}?${query}` : LESSON_PLAN_STUDIO_PATH
}
