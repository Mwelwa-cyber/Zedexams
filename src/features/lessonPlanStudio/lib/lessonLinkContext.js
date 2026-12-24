/**
 * lessonLinkContext — read the studio's address and match it to the syllabus.
 *
 * Other pages open the studio with details in the address (see
 * shared/utils/lessonPlanLink.js): ?grade=&subject=&topic=&subtopic=&term=
 * &week=&curriculum=. Every value is matched against the SAME syllabus lists
 * the form's dropdowns use, and one that matches nothing is ignored: a value
 * the dropdown does not hold would be cleared by the form anyway.
 *
 * Pure: the syllabus lookups are passed in.
 */
import { matchSubjectKey, matchSubtopicLabel, matchTopicLabel } from '../../../shared/utils/teacherPlanContext.js'
import { gradeValuesFor } from './studioGrades.js'

const FIELDS = ['grade', 'subject', 'topic', 'subtopic', 'term', 'week', 'curriculum']

/** The studio's details from a query string, or null when it carries none. */
export function readLessonLink(search) {
  const params = new URLSearchParams(String(search || ''))
  const link = {}
  for (const field of FIELDS) {
    const value = String(params.get(field) || '').trim().slice(0, 200)
    if (value) link[field] = value
  }
  return link.grade || link.subject || link.topic ? link : null
}

/** 'cbc', 'previous' or '' from any spelling the app stores. */
export function curriculumModeFrom(raw) {
  const v = String(raw || '').trim().toLowerCase()
  if (['cbc', '2023', 'cdc'].includes(v)) return 'cbc'
  if (v === 'obc' || v === '2013' || v.startsWith('previous') || v.startsWith('outcome')) return 'previous'
  return ''
}

/** 'Grade 5' / 'Form 1' / 'Nursery' from 'G5', '5', '5A', 'F1', 'ECE_N', … or ''. */
export function studioGradeFrom(raw) {
  const v = String(raw ?? '').trim()
  if (!v) return ''
  if (/^(ece[_\s-]?n|nursery)\b/i.test(v)) return 'Nursery'
  if (/^(ece[_\s-]?r|reception)\b/i.test(v)) return 'Reception'
  const form = v.match(/^f(?:orm)?[\s_-]*([1-4])(?!\d)/i)
  if (form) return `Form ${form[1]}`
  const grade = v.match(/^(?:g|grade|class)?[\s_-]*(1[0-2]|[1-9])(?!\d)/i)
  return grade ? `Grade ${grade[1]}` : ''
}

/** Same letters and digits, ignoring case, spacing and a leading section number. */
function sameName(a, b) {
  const norm = (s) => String(s || '').replace(/^\s*[\d.]+\s+/, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const left = norm(a)
  return Boolean(left) && left === norm(b)
}

/**
 * The topic and sub-topic a link means. Exact names win over partly matching
 * ones, and a "topic" that is really a sub-topic of the syllabus (a note or a
 * scheme row often names one) is found under its own topic.
 *
 * @param {{ topic?: string, subtopic?: string }} wanted
 * @param {{ label: string, subtopics: string[] }[]} topics
 * @returns {{ topic: string, subtopic: string }}
 */
export function matchTopicPair({ topic = '', subtopic = '' } = {}, topics = []) {
  const list = Array.isArray(topics) ? topics.filter((t) => t?.label) : []
  const subtopicsOf = (t) => (Array.isArray(t?.subtopics) ? t.subtopics : [])
  const none = { topic: '', subtopic: '' }

  if (topic) {
    const exact = list.find((t) => sameName(t.label, topic))
    if (exact) return { topic: exact.label, subtopic: matchSubtopicLabel(subtopic, subtopicsOf(exact)) }
  }
  for (const name of [subtopic, topic]) {
    if (!name) continue
    for (const t of list) {
      const hit = subtopicsOf(t).find((s) => sameName(s, name))
      if (hit) return { topic: t.label, subtopic: hit }
    }
  }
  if (!topic) return none
  const close = matchTopicLabel(topic, list)
  return close ? { topic: close.label, subtopic: matchSubtopicLabel(subtopic, subtopicsOf(close)) } : none
}

/**
 * Match a link to the loaded syllabus.
 *
 * A Grade 7 link has no CBC syllabus here and a Form 1 link has no previous
 * one, so a grade the named curriculum does not hold is looked up in the other.
 *
 * @param {object} link  readLessonLink()
 * @param {{ getSubjectsForGrade: Function, getTopicsForSubject: Function,
 *   labelOf: (key: string) => string, curriculumMode?: string }} deps
 *   `curriculumMode` is the one already on the form, used when the link names none.
 * @returns {Promise<{ curriculumMode: string, grade: string, subject: string,
 *   topic: string, subtopic: string }|null>} null when nothing matched
 */
export async function resolveLessonLink(link, deps) {
  if (!link) return null
  const grade = studioGradeFrom(link.grade)
  if (!grade) return null
  const first = curriculumModeFrom(link.curriculum) || deps.curriculumMode || 'cbc'
  const modes = [first, first === 'cbc' ? 'previous' : 'cbc']
    .filter((mode) => gradeValuesFor(mode).has(grade))
  if (!modes.length) return null

  // Without a curriculum in the link, the one that knows the subject wins.
  const tryModes = curriculumModeFrom(link.curriculum) ? modes.slice(0, 1) : modes
  let best = null
  for (const curriculumMode of tryModes) {
    const keys = await deps.getSubjectsForGrade(grade, curriculumMode).catch(() => [])
    if (!Array.isArray(keys) || !keys.length) continue
    const subject = link.subject
      ? (keys.find((k) => k === link.subject) || matchSubjectKey(link.subject, keys, deps.labelOf))
      : ''
    const topics = subject && (link.topic || link.subtopic)
      ? await deps.getTopicsForSubject(subject, grade, curriculumMode).catch(() => [])
      : []
    const found = { curriculumMode, grade, subject, ...matchTopicPair(link, topics) }
    if (!best) best = found
    if (subject) {
      best = found
      break
    }
  }
  return best
}

/**
 * The lesson date a link's term and week point at: the first teaching day of
 * that week when it is still to come, '' when it has started or passed, or when
 * the link names no week (the date already on the form stands).
 *
 * @param {object} link
 * @param {{ weeksOf: (termNumber: number) => {weekNumber: number, beginning: string, ending: string}[],
 *   isNonTeachingDay: (iso: string) => boolean, todayISO: string }} deps
 */
export function dateForLink(link, { weeksOf, isNonTeachingDay, todayISO }) {
  const term = Number(String(link?.term || '').replace(/\D/g, ''))
  const week = Number(String(link?.week || '').replace(/\D/g, ''))
  if (!term || !week) return ''
  const hit = (weeksOf(term) || []).find((w) => w.weekNumber === week)
  if (!hit || hit.beginning <= todayISO) return ''
  for (let i = 0; i < 5; i += 1) {
    const [y, m, d] = hit.beginning.split('-').map(Number)
    const iso = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10)
    if (!isNonTeachingDay(iso)) return iso
  }
  return ''
}
