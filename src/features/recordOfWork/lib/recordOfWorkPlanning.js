// Record of Work — planned-teaching integration (pure, unit-testable).
//
// The Record of Work is the statutory weekly log of what was ACTUALLY taught.
// These helpers seed it from the School Calendar (real week-ending dates) and
// pre-fill each week's planned topic from the teacher's LESSON PLANS for that
// term — joined on the planned school week (meta.planned.schoolWeek) that the
// Lesson Plan Studio already stamps. The teacher then records coverage/remarks
// against what was planned, instead of starting from a blank grid.
//
// No Firebase/DOM here — the studio passes in the generations + calendar week
// skeleton it already has. Row shape matches src/utils/recordOfWork.js exactly.
//
// Run tests: npm run test:record-of-work-planning

import { termNumberOf, genTerm, genYear } from '../../../utils/prepareThisWeek.js'
import { toKbSubjectKey } from '../../../shared/utils/paperTaxonomy.js'
import { studioLabelToKbGrade } from '../../../shared/utils/curriculumSelectorConstants.js'
import { schemeGradeOf, schemeSubjectKeyOf, schemeSavedMs } from '../../../shared/utils/schemePicker.js'
import { weekHasVariance } from './recordOfWorkVariance.js'

function toMs(t) {
  if (!t) return 0
  if (typeof t.toDate === 'function') return t.toDate().getTime()
  const n = new Date(t).getTime()
  return Number.isFinite(n) ? n : 0
}

/** 'G5' from 'Grade 5', '5', 'G5' or '5A'; '' when it names no level. */
function gradeKey(raw) {
  const v = String(raw ?? '').trim()
  if (!v) return ''
  const m = v.match(/^(?:g(?:rade)?\s*)?(\d{1,2})\s*[a-z]?$/i)
  return m ? `G${m[1]}` : studioLabelToKbGrade(v)
}

/** "Fractions: Equivalent fractions", or whichever half there is. */
const lessonLine = (e) => [e.topic, e.subtopic].filter(Boolean).join(': ')

/**
 * Index the teacher's lesson plans for one term by their planned school week.
 * Matching is scoped by grade + subject (the class printed on the plan first,
 * then meta.planned, which on older plans is the teacher's active class and can
 * be another one) + term + ACADEMIC YEAR — a 2025 plan never seeds a 2026 record. Only
 * meta.planned.schoolWeek attributes a plan to a week (never createdAt/
 * updatedAt/array position); legacy plans without it are simply not indexed —
 * their weeks stay blank for manual entry.
 *
 * When several plans land on the same week, the winner is deterministic per the
 * statutory-record rule: the EARLIEST planned lesson in that school week, tie-
 * broken by stable document id — never Firestore return order. A week whose
 * candidates carry genuinely different topics is flagged (`conflict: true`) so
 * the caller can tell the teacher to review it rather than trust a silent pick.
 *
 * The week's other plans come back as `others`, in the order they are taught.
 *
 * @returns {Map<number, {week, topic, subtopic, plannedDate, sourceLessonPlanId, conflict, others: string[]}>}
 */
export function plannedLessonsForTerm(
  generations,
  { grade = '', subject = '', termNumber = null, academicYear = '' } = {},
) {
  const wantGrade = gradeKey(grade)
  const wantSubject = toKbSubjectKey(String(subject || '').trim())
  const wantYear = String(academicYear || '').trim()
  const candidates = new Map() // week → [{ plan fields }]

  for (const g of Array.isArray(generations) ? generations : []) {
    if (!g || g.tool !== 'lesson_plan') continue
    const planned = g.meta && typeof g.meta.planned === 'object' ? g.meta.planned : {}
    const gGrade = gradeKey(g.inputs?.grade) || gradeKey(planned.grade)
    const gSubject = toKbSubjectKey(String(g.inputs?.subject || planned.subject || '').trim())
    if (wantGrade && gGrade !== wantGrade) continue
    if (wantSubject && gSubject !== wantSubject) continue
    const gTerm = termNumberOf(planned.termNumber ?? g.inputs?.term)
    if (termNumber != null && gTerm !== termNumber) continue
    // Year boundary: modern planned metadata always carries academicYear
    // alongside schoolWeek; a plan that can't prove its year must not seed.
    if (wantYear && String(planned.academicYear || '').trim() !== wantYear) continue

    const week = Number(planned.schoolWeek)
    if (!Number.isInteger(week) || week < 1) continue

    const entry = {
      week,
      topic: String(g.inputs?.topic || '').trim(),
      subtopic: String(g.inputs?.subtopic || '').trim(),
      plannedDate: planned.plannedDate || '',
      sourceLessonPlanId: g.id || '',
      createdMs: toMs(g.createdAt),
    }
    if (!candidates.has(week)) candidates.set(week, [])
    candidates.get(week).push(entry)
  }

  const byWeek = new Map()
  for (const [week, list] of candidates) {
    // Earliest planned lesson in the week wins; '' (no date) sorts last;
    // stable document-id tie-breaker.
    const sorted = [...list].sort((a, b) =>
      (a.plannedDate || '9999-99-99').localeCompare(b.plannedDate || '9999-99-99') ||
      String(a.sourceLessonPlanId).localeCompare(String(b.sourceLessonPlanId)),
    )
    const winner = sorted[0]
    const topics = new Set(list.map((e) => e.topic).filter(Boolean))
    byWeek.set(week, {
      week,
      topic: winner.topic,
      subtopic: winner.subtopic,
      plannedDate: winner.plannedDate,
      sourceLessonPlanId: winner.sourceLessonPlanId,
      conflict: topics.size > 1,
      others: [...new Set(sorted.slice(1).map(lessonLine))]
        .filter((line) => line && line !== lessonLine(winner)),
    })
  }
  return byWeek
}

/**
 * What the teacher's Weekly Forecasts say about each week of the term, for the
 * weeks that have no lesson plan. Same scope rules as the plans; the newest
 * forecast wins when a week has two.
 *
 * @returns {Map<number, {week, topic, subtopic, others: string[]}>}
 */
export function forecastWeeksForTerm(
  generations,
  { grade = '', subject = '', termNumber = null, academicYear = '' } = {},
) {
  const wantGrade = gradeKey(grade)
  const wantSubject = toKbSubjectKey(String(subject || '').trim())
  const byWeek = new Map()
  const rows = (Array.isArray(generations) ? generations : [])
    .filter((g) => g?.tool === 'weekly_forecast' && Array.isArray(g.output?.days))
    .sort((a, b) => schemeSavedMs(b) - schemeSavedMs(a))
  for (const g of rows) {
    if (wantGrade && schemeGradeOf(g) !== wantGrade) continue
    if (wantSubject && schemeSubjectKeyOf(g) !== wantSubject) continue
    if (termNumber != null && genTerm(g) !== termNumber) continue
    if (academicYear && String(genYear(g) ?? '') !== String(academicYear).trim()) continue
    const week = Number(g.output.header?.weekNumber)
    if (!Number.isInteger(week) || week < 1 || byWeek.has(week)) continue
    const distinct = (key) => [...new Set(g.output.days.flatMap((d) => d?.[key] || []).map((v) => String(v).trim()).filter(Boolean))]
    const topic = distinct('topic').join('; ')
    if (!topic) continue
    byWeek.set(week, {
      week,
      topic,
      subtopic: distinct('subtopic').join('; '),
      others: distinct('learningActivities'),
    })
  }
  return byWeek
}

/**
 * Restore studio state from a SAVED Record of Work generation (opened by id).
 * The stored document is authoritative: header and weeks come from it verbatim
 * (normalized to the studio's shapes) — never from the Teaching Profile or the
 * Dashboard's active assignment. Returns null for anything that isn't a loadable
 * record (wrong tool, missing output/weeks) so the caller can show a safe
 * not-found state instead of hydrating garbage.
 */
export function restoreRecordFromGeneration(gen) {
  if (!gen || typeof gen !== 'object') return null
  if (gen.tool !== 'record_of_work') return null
  const out = gen.output && typeof gen.output === 'object' ? gen.output : null
  if (!out || !Array.isArray(out.weeks) || !out.weeks.length) return null
  const h = out.header && typeof out.header === 'object' ? out.header : {}
  const header = {
    school: String(h.school || ''),
    teacherName: String(h.teacherName || ''),
    // The grade picker holds codes ('G5'); older records may say 'Grade 5' or '5'.
    grade: gradeKey(h.grade) || gradeKey(gen.inputs?.grade),
    subject: String(h.subject || ''),
    term: Number(h.term) >= 1 && Number(h.term) <= 3 ? Number(h.term) : 1,
    year: String(h.year || ''),
  }
  // Preserve every stored row field (incl. sourceLessonPlanId) while guaranteeing
  // the studio's editable shape.
  const weeks = out.weeks.map((w) => ({
    ...(w && typeof w === 'object' ? w : {}),
    week: String(w?.week ?? ''),
    weekEnding: String(w?.weekEnding ?? ''),
    topic: String(w?.topic ?? ''),
    subtopic: String(w?.subtopic ?? ''),
    workDone: Array.isArray(w?.workDone) ? w.workDone : [],
    coverage: String(w?.coverage ?? ''),
    remarks: String(w?.remarks ?? ''),
  }))
  return { header, weeks }
}

/** True when a record week row carries any teacher content worth preserving. */
export function recordWeekHasContent(w) {
  if (!w || typeof w !== 'object') return false
  return Boolean(
    String(w.topic || '').trim() ||
    String(w.subtopic || '').trim() ||
    (Array.isArray(w.workDone) && w.workDone.length) ||
    String(w.coverage || '').trim() ||
    String(w.remarks || '').trim() ||
    weekHasVariance(w),
  )
}

/**
 * Build Record of Work week rows from a calendar week skeleton, pre-filling the
 * planned topic/subtopic for weeks that have a lesson plan or a forecast; the
 * week's other plans are listed under "work done". Coverage/remarks are left blank for the teacher to record. Row shape = blankRecordWeek's shape,
 * plus `sourceLessonPlanId` on seeded rows (a reference only — the row stays
 * fully editable, and a later-deleted plan never erases record content).
 *
 * Seeding NEVER overwrites teacher content: an `existingWeeks` row with any
 * content keeps every teacher value; only its blank topic/subtopic/weekEnding
 * are filled in. A second filled row for the same week is kept beside the first,
 * and a filled row that matches no calendar week (week 14 of a 13-week term,
 * "3-4") is kept at the end — no typed week is ever dropped.
 *
 * @param termWeeks     getTermWeeks() → [{ weekNumber, ending, endingLabel }]
 * @param plannedByWeek plannedLessonsForTerm() result
 * @param existingWeeks the studio's current week rows (may hold typed work)
 */
export function buildRecordWeeksFromCalendar({ termWeeks = [], plannedByWeek = new Map(), existingWeeks = [] } = {}) {
  const calendarWeeks = Array.isArray(termWeeks) ? termWeeks : []
  const calendarNumbers = new Set(calendarWeeks.map((w) => w.weekNumber))
  const existingByWeek = new Map() // week number → every filled row for it
  const outsideTerm = []
  for (const row of Array.isArray(existingWeeks) ? existingWeeks : []) {
    if (!recordWeekHasContent(row)) continue
    const n = Number(row.week)
    if (!calendarNumbers.has(n)) outsideTerm.push(row)
    else if (existingByWeek.has(n)) existingByWeek.get(n).push(row)
    else existingByWeek.set(n, [row])
  }
  const rows = calendarWeeks.flatMap((w) => {
    const planned = plannedByWeek instanceof Map ? plannedByWeek.get(w.weekNumber) : null
    const [existing, ...sameWeek] = existingByWeek.get(w.weekNumber) || []
    if (existing) {
      // Teacher-entered content wins; fill only the blanks.
      const topicFromPlan = !String(existing.topic || '').trim() && planned?.topic
      return [{
        ...existing,
        week: String(w.weekNumber),
        weekEnding: String(existing.weekEnding || '').trim() || w.endingLabel || w.ending || '',
        topic: String(existing.topic || '').trim() || (planned ? planned.topic : ''),
        subtopic: String(existing.subtopic || '').trim() || (planned ? planned.subtopic : ''),
        ...(topicFromPlan && planned.sourceLessonPlanId ? { sourceLessonPlanId: planned.sourceLessonPlanId } : {}),
      }, ...sameWeek]
    }
    return {
      week: String(w.weekNumber),
      weekEnding: w.endingLabel || w.ending || '',
      topic: planned ? planned.topic : '',
      subtopic: planned ? planned.subtopic : '',
      workDone: planned?.others ? [...planned.others] : [],
      coverage: '',
      remarks: '',
      ...(planned?.others?.length ? { planned: true } : {}),
      ...(planned?.topic && planned.sourceLessonPlanId ? { sourceLessonPlanId: planned.sourceLessonPlanId } : {}),
    }
  })
  return [...rows, ...outsideTerm]
}

/**
 * One call for the studio: calendar week skeleton + lesson-plan topics → record
 * week rows. Also reports how many weeks were pre-filled from a plan, how many
 * kept teacher-entered content, and which weeks had MORE than one distinct
 * planned topic (the teacher should review those — never silently trusted).
 */
export function buildRecordOfWorkFromPlan({
  generations = [], forecasts = [], termWeeks = [], existingWeeks = [],
  grade = '', subject = '', termNumber = null, academicYear = '',
} = {}) {
  const scope = { grade, subject, termNumber, academicYear }
  const plannedByWeek = plannedLessonsForTerm(generations, scope)
  // A lesson plan says more than a forecast, so the forecast only fills gaps.
  const sources = new Map([...forecastWeeksForTerm(forecasts, scope), ...plannedByWeek])
  const weeks = buildRecordWeeksFromCalendar({ termWeeks, plannedByWeek: sources, existingWeeks })
  // Every filled row survives the build, so this counts rows, not week numbers.
  const kept = (Array.isArray(existingWeeks) ? existingWeeks : []).filter((w) => recordWeekHasContent(w))
  const preservedWeeks = new Set(kept.map((w) => Number(w.week)))
  const plannedCount = weeks.filter((w) => w.topic && !kept.includes(w) && !preservedWeeks.has(Number(w.week))).length
  const conflictWeeks = [...plannedByWeek.values()].filter((p) => p.conflict).map((p) => p.week).sort((a, b) => a - b)
  return { weeks, plannedCount, preservedCount: kept.length, conflictWeeks }
}

/**
 * Fill each row's blank "Week ending" from the School Calendar week with the
 * same week number (the scheme build carries none). A date the teacher already
 * typed is kept; rows whose week falls outside the term stay blank.
 *
 * @param weeks      record week rows
 * @param termWeeks  getTermWeeks() → [{ weekNumber, ending, endingLabel }]
 * @returns new rows (the input is not mutated)
 */
export function fillWeekEndingsFromCalendar(weeks = [], termWeeks = []) {
  const byNumber = new Map(
    (Array.isArray(termWeeks) ? termWeeks : []).map((w) => [Number(w.weekNumber), w]),
  )
  return (Array.isArray(weeks) ? weeks : []).map((row) => {
    if (String(row?.weekEnding || '').trim()) return row
    const cal = byNumber.get(Number(row?.week))
    const ending = cal ? (cal.endingLabel || cal.ending || '') : ''
    return ending ? { ...row, weekEnding: ending } : row
  })
}

/**
 * The example shown in an empty "Week ending" box: that week's own Friday from
 * the School Calendar when the term is known, else the term's first Friday,
 * else a neutral example with no year.
 */
export function weekEndingPlaceholder(termWeeks = [], weekNumber) {
  const list = Array.isArray(termWeeks) ? termWeeks : []
  const own = list.find((w) => Number(w.weekNumber) === Number(weekNumber))
  const pick = own || list[0]
  const label = pick ? (pick.endingLabel || pick.ending || '') : ''
  return label ? `e.g. ${label}` : 'e.g. Friday’s date'
}
