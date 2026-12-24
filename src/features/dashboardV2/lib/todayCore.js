/**
 * The "Today" card: today's lessons from the teacher's own timetable, each
 * with one link to plan it (or to open the plan already written for today).
 *
 * Pure. The caller decides whether today is a school day (schoolDayKey) and
 * hands over the saved timetable's blocks.
 */
import { genGrade, genSubject, normGrade, normSubject } from '../../../utils/prepareThisWeek.js'
import { gradeLabel, subjectLabel } from '../../../utils/teachingProfileCore.js'
import { migrateTimetableV1, timeToMin } from '../../../utils/teacherTimetableCore.js'
import { lessonPlanLink } from '../../../shared/utils/lessonPlanLink.js'

/** How many lessons the card shows before "See all". */
export const TODAY_ROWS = 4

const pad = (n) => String(n).padStart(2, '0')

function isoDay(now) {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** "Grade 5" + "A" → "Grade 5 A"; + "5A" → "Grade 5A"; + "Grade 5 Blue" as it is. */
function classLabel(grade, className) {
  const label = grade ? gradeLabel(grade) : ''
  const name = String(className || '').trim()
  if (!label || !name) return label || name
  if (name.toLowerCase().startsWith(label.toLowerCase())) return name
  const number = label.match(/\d+$/)?.[0]
  if (number && new RegExp(`^${number}(?!\\d)`).test(name)) return label.slice(0, -number.length) + name
  return `${label} ${name}`
}

/** The lesson plan already dated today for this class's grade and subject. */
function planForToday(generations, { grade, subject }, day) {
  return generations.find((g) =>
    g?.tool === 'lesson_plan' &&
    String(g.meta?.date || g.output?.header?.date || g.inputs?.plannedDate || '') === day &&
    genSubject(g) === normSubject(subject) &&
    genGrade(g) === normGrade(grade))
}

/** The lesson blocks of a saved timetable, in either of its two shapes. */
export function blocksFromTimetable(saved, assignments = []) {
  return saved ? migrateTimetableV1(saved, assignments).scheduleBlocks : []
}

/**
 * @returns {Array<{id, time, title, detail, over, to, actionLabel}>} today's
 *   lessons in time order; [] when nothing is timetabled today.
 */
export function buildTodayLessons({
  blocks = [], assignments = [], dayKey = null, calendar = null, generations = [], now = Date.now(),
} = {}) {
  if (!dayKey) return []
  const byId = new Map(assignments.map((a) => [a.id, a]))
  const clock = new Date(now)
  const nowMin = clock.getHours() * 60 + clock.getMinutes()
  const day = isoDay(now)

  const lessons = blocks
    .filter((b) => b.day === dayKey && timeToMin(b.startTime) != null)
    .sort((a, b) => timeToMin(a.startTime) - timeToMin(b.startTime))
    .map((b) => {
      const source = byId.get(b.assignmentId) || b.snapshot || {}
      return {
        id: b.blockId,
        start: b.startTime,
        end: b.endTime,
        grade: source.grade || '',
        subject: source.subject || '',
        className: source.className || '',
        curriculum: source.curriculumType || '',
        label: b.snapshot?.label || '',
      }
    })

  // Two periods in a row with the same class are one lesson.
  const merged = []
  for (const lesson of lessons) {
    const last = merged[merged.length - 1]
    const same = last && last.end === lesson.start && last.grade === lesson.grade &&
      last.subject === lesson.subject && last.className === lesson.className &&
      Boolean(lesson.subject)
    if (same) last.end = lesson.end
    else merged.push({ ...lesson })
  }

  return merged.map((l) => {
    const plan = l.subject ? planForToday(generations, l, day) : null
    const ends = timeToMin(l.end) ?? timeToMin(l.start)
    const className = classLabel(l.grade, l.className)
    const subject = l.subject ? subjectLabel(l.subject, l.grade) : ''
    return {
      id: l.id || `${l.start}-${l.subject}`,
      time: l.start,
      title: subject || l.label || 'Lesson',
      detail: subject ? className : '',
      over: ends <= nowMin,
      to: plan
        ? `/teacher/library/${plan.id}`
        : lessonPlanLink({
          grade: l.grade,
          subject: l.subject,
          term: calendar?.termNumber,
          week: calendar?.weekNumber,
          curriculum: l.curriculum,
        }),
      actionLabel: plan ? 'Open plan' : 'Plan',
    }
  })
}

/** The lessons to show first: those not over yet, up to `limit`. */
export function lessonsToShow(lessons = [], { all = false, limit = TODAY_ROWS } = {}) {
  if (all) return lessons
  return lessons.filter((l) => !l.over).slice(0, limit)
}
