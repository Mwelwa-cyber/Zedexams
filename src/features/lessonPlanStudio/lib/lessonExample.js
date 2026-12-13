/**
 * "Try an example" for the Lesson Plan Studio guide.
 *
 * The example is RESOLVED from the syllabus data the form's own dropdowns read,
 * never written down here. The class list, the subject keys and the topic
 * labels all come from the loaded syllabi and change when a syllabus is
 * re-ingested; a hard-coded "Grade 5 / Mathematics / Fractions" would be
 * silently cleared by the form's stale-value guards the day one of those
 * strings moved, leaving a teacher who pressed the button with an empty form.
 *
 * It fills BLANKS only. A class, subject, topic or date the teacher (or their
 * Teaching Profile) already set is kept, so the example is in their own class
 * wherever they have said what that is.
 *
 * Pure — every data source is passed in — so it tests under plain node
 * (lessonExample.test.js → npm run test:lesson-example).
 */

// Classes most teachers on the platform will recognise, tried in order before
// falling back to whatever the syllabi offer first.
export const EXAMPLE_PREFERRED_GRADES = ['Grade 5', 'Grade 4', 'Grade 6', 'Grade 7']
export const EXAMPLE_PREFERRED_SUBJECT = /math/i
// The classroom — the one learning environment every school has.
export const EXAMPLE_LEARNING_ENVIRONMENT = 'Artificial'
// Long enough to step over the longest school holiday.
const DATE_SCAN_DAYS = 120

function addDaysISO(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return ''
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** First teaching day on or after `todayISO`, or '' when none is found. */
export function nextTeachingDate(todayISO, isNonTeachingDay, maxDays = DATE_SCAN_DAYS) {
  if (!todayISO || typeof isNonTeachingDay !== 'function') return ''
  let cur = todayISO
  for (let i = 0; i < maxDays; i++) {
    if (!cur) return ''
    if (!isNonTeachingDay(cur)) return cur
    cur = addDaysISO(cur, 1)
  }
  return ''
}

export function pickExampleGrade(available) {
  const list = Array.isArray(available) ? available.filter(Boolean) : []
  return EXAMPLE_PREFERRED_GRADES.find((g) => list.includes(g)) ?? list[0] ?? ''
}

/** Subjects in the order to try them: the preferred one first, then as listed. */
export function orderExampleSubjects(subjects, labelOf = (s) => s) {
  const list = Array.isArray(subjects) ? subjects.filter(Boolean) : []
  const preferred = list.filter((s) => EXAMPLE_PREFERRED_SUBJECT.test(labelOf(s) || ''))
  return [...preferred, ...list.filter((s) => !preferred.includes(s))]
}

/** First topic that has at least one subtopic, as { topic, subtopic }. */
export function pickExampleTopic(topics) {
  const hit = (Array.isArray(topics) ? topics : []).find(
    (t) => t?.label && Array.isArray(t.subtopics) && t.subtopics.length > 0,
  )
  return hit ? { topic: hit.label, subtopic: hit.subtopics[0] } : null
}

/**
 * Resolve an example for the form as it stands.
 *
 * @param {object} current  { curriculumMode, grade, subject, topic, subtopic,
 *                            date, learningEnvironments }
 * @param {object} deps     { candidateGrades(mode) → string[],
 *                            getGradesWithSubjects, getSubjectsForGrade,
 *                            getTopicsForSubject, isNonTeachingDay, todayISO,
 *                            labelOf }
 * @returns {Promise<null | {
 *   curriculumMode, grade, subject, topic, subtopic, date,
 *   learningEnvironments: string[], filled: string[] }>}
 *   null when no class + subject + topic could be resolved (the syllabus data
 *   did not load, or holds nothing for the teacher's own class and subject).
 *   `filled` names the fields the example supplied, for the notice.
 */
export async function resolveLessonExample(current = {}, deps = {}) {
  const filled = []
  const curriculumMode = current.curriculumMode || 'cbc'
  if (!current.curriculumMode) filled.push('curriculum')

  let grade = current.grade || ''
  if (!grade) {
    const candidates = deps.candidateGrades(curriculumMode)
    grade = pickExampleGrade(await deps.getGradesWithSubjects(candidates, curriculumMode))
    if (!grade) return null
    filled.push('class')
  }

  // A subject the teacher chose is kept even if it has no topics to offer —
  // swapping it for another would put the example in a subject they do not
  // teach. That case resolves to null and the guide says so.
  const subjectsToTry = current.subject
    ? [current.subject]
    : orderExampleSubjects(await deps.getSubjectsForGrade(grade, curriculumMode), deps.labelOf)

  let subject = ''
  let topics = []
  for (const candidate of subjectsToTry) {
    const list = await deps.getTopicsForSubject(candidate, grade, curriculumMode)
    if (pickExampleTopic(list)) {
      subject = candidate
      topics = list
      break
    }
  }
  if (!subject) return null
  if (!current.subject) filled.push('subject')

  // Keep the teacher's topic when it is still on the list; a topic left over
  // from another class or subject is replaced, as the form itself would.
  let topic = ''
  let subtopic = ''
  const own = topics.find((t) => t.label === current.topic)
  if (own && own.subtopics?.length > 0) {
    topic = own.label
    subtopic = own.subtopics.includes(current.subtopic) ? current.subtopic : own.subtopics[0]
  } else {
    ({ topic, subtopic } = pickExampleTopic(topics))
  }
  if (topic !== current.topic || subtopic !== current.subtopic) filled.push('topic')

  let date = current.date || ''
  if (!date) {
    date = nextTeachingDate(deps.todayISO, deps.isNonTeachingDay)
    if (date) filled.push('date')
  }

  let learningEnvironments = Array.isArray(current.learningEnvironments)
    ? current.learningEnvironments
    : []
  if (curriculumMode === 'cbc' && learningEnvironments.length === 0) {
    learningEnvironments = [EXAMPLE_LEARNING_ENVIRONMENT]
    filled.push('learning environment')
  }

  return { curriculumMode, grade, subject, topic, subtopic, date, learningEnvironments, filled }
}
