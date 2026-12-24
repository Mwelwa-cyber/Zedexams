/**
 * nextLesson — which lesson to plan next. Pure rules, no React, no Firebase
 * (tested by nextLesson.test.js).
 */
import { nextInScheme } from '../../../shared/utils/planWeekSource.js'
import { buildSubtopicKey, curriculumTypeLabel } from '../../../shared/utils/lessonMemory.js'
import { matchTopicPair, studioGradeFrom } from './lessonLinkContext.js'

// ── Lesson series ─────────────────────────────────────────────────────────────

/** The numbers of the series lessons that already have a plan. */
export function writtenLessonNumbers(breakdown, savedLessons, completedLessons = []) {
  const saved = new Set([
    ...(savedLessons || []).map((l) => Number(l?.lessonNumber) || 0),
    ...(completedLessons || []).map((n) => Number(n) || 0),
  ])
  return (breakdown || []).map((item) => Number(item?.lessonNumber) || 0).filter((n) => saved.has(n))
}

/**
 * The series lesson Generate makes: the one the teacher picked, else the first
 * with no plan. `number` is null when every lesson has one and none was picked.
 *
 * @returns {{ number: number|null, total: number, title: string, hasPlan: boolean, allWritten: boolean }}
 */
export function seriesTarget(breakdown, written, picked = null) {
  const items = Array.isArray(breakdown) ? breakdown : []
  const done = new Set(written || [])
  const numberOf = (item) => Number(item?.lessonNumber) || 0
  const chosen = picked ? items.find((item) => numberOf(item) === Number(picked)) : null
  const item = chosen || items.find((i) => !done.has(numberOf(i))) || null
  return {
    number: item ? numberOf(item) : null,
    total: items.length,
    title: String(item?.title || '').trim(),
    hasPlan: item ? done.has(numberOf(item)) : false,
    allWritten: items.length > 0 && items.every((i) => done.has(numberOf(i))),
  }
}

// ── The next sub-topic ────────────────────────────────────────────────────────

/** True when the teacher already has a lesson plan for this sub-topic. */
export function hasPlanFor(plans, { curriculumMode, grade, subject, topic, subtopic }) {
  const key = buildSubtopicKey({
    curriculumType: curriculumTypeLabel(curriculumMode), grade, subject, topic, subtopic,
  })
  return (plans || []).some((p) => p?.subtopicKey === key && p.status !== 'archived')
}

/**
 * The first sub-topic after this one, in syllabus order, that has no plan.
 * @returns {{ topic: string, subtopic: string }|null}
 */
export function nextSubtopicAfter(topics, current, isPlanned = () => false) {
  // A plan can hold the topic in other words than the syllabus list.
  const here = matchTopicPair({ topic: current?.topic, subtopic: current?.subtopic }, topics || [])
  const rows = (topics || []).flatMap((t) => (t?.subtopics || []).map((subtopic) => ({ topic: t.label, subtopic })))
  const at = rows.findIndex((r) => r.topic === here.topic && r.subtopic === here.subtopic)
  if (at < 0) return null
  return rows.slice(at + 1).find((r) => !isPlanned(r)) || null
}

const plainName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** The newest scheme for this class, subject and curriculum, or null. */
export function schemeForClass(schemes, { grade, subject, curriculumMode, labelOf }) {
  if (!grade || !subject) return null
  const wanted = plainName(labelOf(subject))
  return (schemes || []).find((s) => (
    studioGradeFrom(s.grade) === grade &&
    s.curriculumMode === (curriculumMode || 'cbc') &&
    plainName(labelOf(s.subject)) === wanted
  )) || null
}

/**
 * The scheme's next lesson as real syllabus options.
 * @returns {{ week: number, topic: string, subtopic: string }|null}
 */
export function schemeOffer({ scheme, weekNumber, topics, isPlanned }) {
  if (!scheme || !weekNumber) return null
  const resolved = (row) => ({ week: row.week, ...matchTopicPair(row, topics) })
  const row = nextInScheme(scheme, weekNumber, (r) => {
    const hit = resolved(r)
    // A row the syllabus does not hold cannot be offered.
    return !hit.topic || (Boolean(hit.subtopic) && isPlanned(hit))
  })
  return row ? resolved(row) : null
}

// ── What the "Set up for you" card may say ────────────────────────────────────

/**
 * The card's title and week. It says "this week's lesson" only while the topic
 * on the form is the one from this week's own forecast or scheme AND the lesson
 * date is in that week.
 *
 * @returns {{ title: string, weekNumber: number|null }}
 */
export function setupCardText({ suggestion, week, form }) {
  const plain = { title: 'Set up for you', weekNumber: null }
  if (!suggestion || !week || !suggestion.weekNumber) return plain
  const same = suggestion.grade === form?.grade && suggestion.subject === form?.subject
  const date = String(form?.date || '')
  if (!same || !date || date < week.beginning || date > week.ending) return plain
  if (!suggestion.topic || suggestion.topic !== form?.topic) return plain
  return week.inTerm
    ? { title: 'Set up for you: this week’s lesson', weekNumber: suggestion.weekNumber }
    : { title: `Set up for you: first week of Term ${week.termNumber}`, weekNumber: suggestion.weekNumber }
}
