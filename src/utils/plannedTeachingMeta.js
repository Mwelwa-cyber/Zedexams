// Planned teaching metadata — pure helpers (no Firebase/DOM, unit-testable).
//
// Connects the active Teaching Profile assignment + School Calendar to a newly
// created Lesson Plan: it picks a valid planned teaching date and builds the
// planned-teaching metadata stored on the plan. Editing an existing plan never
// runs through here (the studio opens saved plans in the Library), so stored
// metadata is preserved.
//
// Run tests: npm run test:planned-teaching-meta

import { teachingDaysInWeek, isNonTeachingDay } from './calendarResolver.js'
import { studioLabelToKbGrade } from '../shared/utils/curriculumSelectorConstants.js'
import { toKbSubjectKey } from '../shared/utils/paperTaxonomy.js'

/**
 * Pick the active teaching assignment: the persisted last choice → the profile
 * default → the only/first active assignment. Pure; pass the active list.
 */
export function resolveActiveAssignment(activeAssignments, effectiveDefaultId, storedId) {
  const list = (Array.isArray(activeAssignments) ? activeAssignments : []).filter(
    (a) => a && a.isActive !== false,
  )
  if (!list.length) return null
  const byId = storedId ? list.find((a) => a.id === storedId) : null
  if (byId) return byId
  const byDefault = effectiveDefaultId ? list.find((a) => a.id === effectiveDefaultId) : null
  return byDefault || list[0]
}

/**
 * Convert a Teaching Profile grade code ('G4') to the Lesson Plan Studio's grade
 * value ('Grade 4'). ECE bands aren't offered by the studio, so they map to ''
 * (skip). Returns '' for anything unrecognised.
 */
export function gradeToStudioFormat(grade) {
  const m = String(grade || '').toUpperCase().match(/^G(\d{1,2})$/)
  return m ? `Grade ${m[1]}` : ''
}

function addDaysISO(iso, n) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  d.setDate(d.getDate() + n)
  const y = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${mo}-${day}`
}

/**
 * Choose a valid planned teaching date for a NEW lesson plan, in priority order
 * (section 3):
 *   1. explicitDate     — a date the teacher already set
 *   2. forecastDate     — a date carried from Weekly Forecast
 *   3. next teaching day in the current school week (>= today)
 *   4. next available teaching day from the calendar (bounded forward scan,
 *      within the term)
 *   5. '' — no safe date; the studio asks the teacher to choose one.
 * Never returns a weekend, public holiday, term break or out-of-term date.
 * `todayISO` is injectable for testing.
 */
export function pickPlannedDate({ explicitDate = '', forecastDate = '', context = null, todayISO = null } = {}) {
  if (explicitDate) return explicitDate
  if (forecastDate) return forecastDate
  if (!context || context.status !== 'ok') return ''

  // 3. Next teaching day in the current school week, not before today.
  if (context.weekBeginning) {
    const days = teachingDaysInWeek(context.weekBeginning).filter((d) => d.isTeachingDay)
    const inWeek = days.find((d) => !todayISO || d.date >= todayISO)
    if (inWeek) return inWeek.date
  }

  // 4. Next available teaching day from today, bounded to the current term.
  if (todayISO) {
    let cur = todayISO
    for (let i = 0; i < 21; i++) {
      if (context.termClose && cur > context.termClose) break
      if (!isNonTeachingDay(cur)) return cur
      cur = addDaysISO(cur, 1)
      if (!cur) break
    }
  }
  return ''
}

/**
 * Build the planned-teaching metadata stored on a new lesson plan. Nested under
 * the plan's `meta` (an allowlisted map in the aiGenerations rules), so it needs
 * no rules change. Calendar-derived fields are empty/null when the calendar
 * can't resolve — never guessed. Returns null when there's nothing to record.
 *
 * `plan` is the class the plan was really made for: the grade ('Grade 5'), the
 * subject NAME ('Integrated Science') and the curriculum on the studio's form.
 * It wins over the teacher's active class, which is only the default the form
 * opened on; the assignment's id and class name are kept when it is that class.
 */
export function buildPlannedTeachingMeta({ assignment = null, context = null, plannedDate = '', plan = null } = {}) {
  const date = plannedDate || ''
  const planGrade = plan?.grade ? studioLabelToKbGrade(String(plan.grade).trim()) : ''
  const planSubject = plan?.subject ? toKbSubjectKey(String(plan.subject).trim()) : ''
  const own = Boolean(assignment) &&
    (!planGrade || assignment.grade === planGrade) &&
    (!planSubject || toKbSubjectKey(assignment.subject || '') === planSubject)
  const planCurriculum = plan?.curriculum
    ? (plan.curriculum === 'previous' || plan.curriculum === 'obc' ? 'previous' : 'cbc')
    : ''
  if (!assignment && !date) return null
  const ok = context && context.status === 'ok'
  return {
    assignmentId: own ? assignment.id || '' : '',
    grade: planGrade || assignment?.grade || '',
    subject: own ? assignment.subject || '' : planSubject || assignment?.subject || '',
    className: own ? assignment.className || '' : '',
    curriculumType: planCurriculum || assignment?.curriculumType || '',
    academicYear: ok ? String(context.academicYear) : '',
    termId: ok ? context.termId : '',
    termNumber: ok ? context.termNumber : null,
    schoolWeek: ok ? context.weekNumber : null,
    plannedDate: date,
    weekStartDate: ok ? context.weekBeginning : '',
    weekEndDate: ok ? context.weekEnding : '',
    schoolCalendarId: context?.calendarId || '',
  }
}

/**
 * The term a NEW lesson plan files under in the library, as a string ('1'…'3'),
 * or null when there is honestly none to give.
 *
 * The planned term wins — it describes the date the lesson is taught. But
 * buildPlannedTeachingMeta records nothing at all for a teacher with no
 * teaching assignment who left the lesson date blank, and such a plan used to
 * be filed with no term: the library's "Unsorted" folder, beside the three
 * empty term folders. Filing still needs an answer there, and the calendar has
 * one — the term running today, or the next one during a holiday.
 *
 * This is for the library FOLDER only. It is deliberately not written into the
 * plan's `inputs.term` or `meta.planned`, which keep meaning "the term this
 * lesson was planned for" and stay empty when nobody planned one. A context
 * that did not resolve ('unavailable', 'out_of_range') still yields null.
 */
export function filingTermNumber(plannedMeta, context) {
  if (plannedMeta?.termNumber != null) return String(plannedMeta.termNumber)
  if (context && context.status === 'ok' && context.termNumber != null) return String(context.termNumber)
  return null
}

