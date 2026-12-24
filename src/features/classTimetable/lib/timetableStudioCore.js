/**
 * Class Timetable studio decisions that need no screen: which class and term a
 * new timetable starts with, whether a knock-off time was the teacher's own,
 * and how a saved timetable comes back into the studio.
 *
 * Pure, so plain node can test it:
 *   node src/features/classTimetable/lib/timetableStudioCore.test.js
 */

import {
  DEFAULT_DISPLAY_PREFERENCES, DEFAULT_TIMING, lessonPeriods, newSubject,
  normalizeTimetableArtifact, resolveTimingMode, standardBreaksOff,
} from '../../../shared/utils/classTimetable.js'
import { BLOCK_TYPES } from '../../../shared/utils/timetableBlocks.js'
import { gradeStructureModeFor } from '../../../utils/curriculumFramework.js'
import { isGradeInCurriculum } from '../../../config/teacherTaxonomy.js'
import { getActiveTerm, getNextTerm } from '../../../utils/moeCalendar.js'
import { deriveAbbreviation } from '../../../utils/subjectAbbreviations.js'
import { DEFAULT_ALLOCATION_STRATEGY } from './timetableCoverage.js'

/** What spare periods become until the teacher picks others. */
export const DEFAULT_ACTIVITIES = ['Remedial work', 'Library', 'Clubs']

/* ── the term ── */

/** The term a new timetable is for: the one running, or between terms the one
 * about to open. */
export function currentTimetableTerm(date) {
  const found = getActiveTerm(date) || getNextTerm(date)
  return found
    ? { term: String(found.term.number), year: String(found.year) }
    : { term: '', year: String((date || new Date()).getFullYear()) }
}

/* ── the class ── */

const NAMED_GRADES = { nursery: 'ECE_N', reception: 'ECE_R' }

/** A Class List grade ('4', 'form-1', 'nursery') as the studio's code, or ''. */
export function registerGradeCode(grade) {
  const g = String(grade ?? '').trim().toLowerCase()
  if (/^\d+$/.test(g)) return `G${g}`
  const form = g.match(/^form-(\d+)$/)
  if (form) return `G${Number(form[1]) + 7}`
  return NAMED_GRADES[g] || ''
}

/** The curriculum a grade is taught in: the one chosen, unless only another
 * one offers that grade (Grade 7 is only in the 2013 list). */
export function curriculumForGrade(grade, curriculumId) {
  const offers = (id) => isGradeInCurriculum(grade, gradeStructureModeFor(id))
  return [curriculumId, 'cbc-2023', 'obc-2013'].find(offers) || curriculumId
}

/**
 * What picking a class from the Class List fills in. A field the class does
 * not hold is left out, so nothing the teacher has is blanked.
 */
export function startFromClass(register, curriculumId, now) {
  const grade = registerGradeCode(register?.grade)
  const year = Number(register?.year)
  // A class made for next year is timetabled from its first term.
  const period = year > Number(now.year) ? { term: '1', year: String(year) } : now
  return {
    curriculumId: grade ? curriculumForGrade(grade, curriculumId) : curriculumId,
    header: {
      ...(grade ? { grade } : {}),
      className: register?.className || '',
      ...period,
      ...(register?.classTeacherName ? { teacherName: register.classTeacherName } : {}),
      ...(register?.school ? { school: register.school } : {}),
    },
  }
}

/* ── the language, remembered on this device ── */

const languageKey = (uid) => `zedexams:timetable-language:${uid}`

export function readLanguage(uid, storage) {
  try { return (uid && storage?.getItem(languageKey(uid))) || '' } catch { return '' }
}

export function rememberLanguage(uid, name, storage) {
  if (!uid) return
  try { storage?.setItem(languageKey(uid), String(name || '').trim()) } catch { /* private or full storage */ }
}

/* ── the knock-off time ── */

/** Whether the knock-off time is one the teacher chose. Every timetable starts
 * with a time nobody typed, and a day must not be called late against it. */
export function knockOffChosen(timing) {
  if (typeof timing?.endTimeSet === 'boolean') return timing.endTimeSet
  return Boolean(timing?.endTime) && timing.endTime !== DEFAULT_TIMING.endTime
}

/* ── the day a phone opens on ── */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Today, or the first teaching day when there is no school today. */
export function openingDay(days, date = new Date()) {
  const today = WEEKDAYS[date.getDay()]
  return days.includes(today) ? today : days[0] || 'all'
}

/* ── opening a saved timetable ── */

/** Period times written out one by one, for a timetable saved before its
 * timing was kept. */
const typedRows = (periods) => periods.map((r) => ({
  kind: r.kind === 'lesson' ? 'lesson' : 'break',
  event: r.kind === 'lesson' ? null : (r.event || 'break'),
  name: r.kind === 'lesson' ? '' : r.label,
  start: r.start,
  end: r.end,
}))

function timingFromSaved(saved) {
  if (saved.timing) return saved.timing
  const lessons = lessonPeriods(saved.periods)
  return {
    timingMode: 'custom',
    fitToEndTime: false,
    startTime: saved.periods[0]?.start || DEFAULT_TIMING.startTime,
    endTime: lessons.at(-1)?.end || DEFAULT_TIMING.endTime,
    endTimeSet: false,
    lessonPeriods: lessons.length,
    customRows: typedRows(saved.periods),
    breaks: standardBreaksOff(),
  }
}

/** The subject rows, with what the curriculum knows about each one put back.
 * `seeds` is the curriculum's own list for this class. */
function subjectsFromSaved(allocations, seeds) {
  return allocations.map((a) => {
    const seed = seeds.find((s) => s.subjectId && s.subjectId === a.subjectId)
      || seeds.find((s) => !s.subjectId && s.label === a.label)
    const own = {
      label: a.label,
      displayLabel: a.displayLabel || null,
      abbreviation: a.abbreviation || null,
      shortName: a.shortName || null,
      schoolSubject: Boolean(a.schoolSubject),
      periodsPerWeek: Number(a.periodsPerWeek) || 0,
      weeklyMinutes: a.weeklyMinutes ?? null,
      selected: a.selected !== false,
    }
    if (seed) return { ...seed, ...own }
    const added = newSubject(a.label, own)
    return a.subjectId ? { ...added, id: a.subjectId } : added
  })
}

/**
 * The subjects of a timetable saved before the list was kept: the class's own,
 * and any others on its grid. "English" on the grid is the class's "English
 * Language", so it counts as that subject and goes on printing as "English".
 */
function subjectsFromGrid(blocks, seeds) {
  const placed = [...new Set(blocks.filter((b) => b.type !== BLOCK_TYPES.ACTIVITY).map((b) => b.label))]
  const official = new Map(placed.filter((l) => seeds.some((s) => s.label === l)).map((l) => [l, l]))
  const others = []
  for (const label of placed.filter((l) => !official.has(l))) {
    const same = seeds.find((s) => !official.has(s.label) && deriveAbbreviation(s.label) === deriveAbbreviation(label))
    if (same) official.set(same.label, label)
    else others.push(label)
  }
  const officialName = new Map([...official].map(([name, label]) => [label, name]))
  return {
    subjects: [
      ...seeds.map((s) => (official.has(s.label) && official.get(s.label) !== s.label ? { ...s, displayLabel: official.get(s.label) } : s)),
      ...others.map((l) => newSubject(l)),
    ],
    blocks: blocks.map((b) => (b.type !== BLOCK_TYPES.ACTIVITY && officialName.has(b.label) ? { ...b, label: officialName.get(b.label) } : b)),
  }
}

/**
 * The studio's working state for a timetable saved in My Library, in the shape
 * its draft has. Every field is given, so nothing is left over from the
 * timetable that was open before.
 *
 * @param {object} output
 * @param {(grade, curriculumId, selectedOptions) => object[]} seedSubjects
 */
export function timetableFromSaved(output, seedSubjects) {
  const saved = normalizeTimetableArtifact(output)
  const { header, days, dayStructure, displayPreferences } = saved
  const curriculumId = saved.curriculumId || curriculumForGrade(header.grade, 'cbc-2023')
  const selectedOptions = saved.selectedOptions || {}
  const seeds = seedSubjects(header.grade, curriculumId, selectedOptions)
  const timing = { ...DEFAULT_TIMING, ...timingFromSaved(saved) }
  const setup = saved.setup || {}
  const { subjects, blocks } = saved.subjectAllocations?.length
    ? { subjects: subjectsFromSaved(saved.subjectAllocations, seeds), blocks: saved.blocks }
    : subjectsFromGrid(saved.blocks, seeds)
  return {
    header: {
      school: '', className: '', teacherName: '', preparedBy: '', approvedBy: '',
      ...header,
      grade: header.grade || '',
      term: header.term ? String(header.term) : '',
      year: String(header.year || ''),
    },
    days,
    timing: {
      ...timing,
      timingMode: resolveTimingMode(timing),
      breaks: timing.breaks?.length ? timing.breaks : standardBreaksOff(),
    },
    subjects,
    blocks,
    curriculumId,
    selectedOptions,
    weekMode: setup.weekMode || (dayStructure?.periodsPerDay ? 'exact' : 'activities'),
    dayCounts: setup.dayCounts || dayStructure?.periodsPerDay || {},
    activities: setup.activities || DEFAULT_ACTIVITIES,
    dayTemplate: setup.dayTemplate || 'custom',
    daySchedules: dayStructure?.daySchedules || {},
    calendarOverrides: saved.calendarOverrides,
    displayPreferences: { ...DEFAULT_DISPLAY_PREFERENCES, ...displayPreferences },
    languageName: saved.languageName || '',
    allocationStrategy: saved.allocationStrategy || DEFAULT_ALLOCATION_STRATEGY,
    entryMode: 'generate',
  }
}
