/**
 * Mark Schedule studio decisions that need no screen: what a new schedule
 * starts with, which typed marks can be used, and how a saved schedule comes
 * back into the studio. The marks maths itself is shared/utils/markSchedule.js.
 *
 * Pure (dates are passed in or read from the calendar module) so plain node can
 * test it: node src/features/markSchedule/lib/markScheduleStudioCore.test.js
 */

import { commentToPrint, readMark, suggestComment } from '../../../shared/utils/markSchedule.js'
import { curriculumSubjectsForGrade } from '../../../shared/utils/classTimetable.js'
import {
  foldFormCodeToGrade, gradeValuesFor, kbGradeToStudioLabel,
} from '../../../shared/utils/curriculumSelectorConstants.js'
import { fmtDate, getMostRecentTerm, getTermByNumber } from '../../../utils/moeCalendar.js'

/** The out-of mark every subject starts with. One figure, so a class test out
 * of 50 is changed in one habit rather than five different numbers. */
export const DEFAULT_MAX = 100

/** Until a class is picked: the subjects every Zambian class is marked in. */
const START_LABELS = ['English', 'Mathematics', 'Science', 'Social Studies', 'CTS']
/** A schedule column for each subject stops fitting the page after this many. */
const MOST_SUBJECTS = 8
/** The Subject name box holds this many letters. */
const LABEL_LETTERS = 20

const columns = (labels, max) => labels.map((label, i) => ({ key: `s${i + 1}`, label: label.toUpperCase(), max }))

/** The subjects a class is marked in, all out of the same mark. */
export function subjectsForClass(grade, curriculumMode = 'cbc', max = DEFAULT_MAX) {
  const list = grade
    ? curriculumSubjectsForGrade(foldFormCodeToGrade(grade), curriculumMode === 'previous' ? 'obc-2013' : 'cbc-2023')
      .filter((s) => s.selected !== false)
    : []
  // Six or more columns are narrow on the printed page, where a word longer than
  // seven letters breaks in the middle ("MATHEM / ATICS").
  const narrow = list.length > 5
  const tooLong = (label) => label.length > LABEL_LETTERS || (narrow && label.split(/\s+/).some((w) => w.length > 7))
  const labels = list.map((s) => (s.shortName && tooLong(s.label) ? s.shortName : s.label))
  return columns((labels.length ? labels : START_LABELS).slice(0, MOST_SUBJECTS), max)
}

/* ── the list a teacher used last, per class level, on this device ── */

const listsKey = (uid) => `zedexams:mark-schedule-subjects:${uid}`

function readLists(uid, storage) {
  try { return JSON.parse(storage?.getItem(listsKey(uid)) || '{}') || {} } catch { return {} }
}

/** The columns this teacher last used for this grade, or null. */
export function lastSubjects(uid, grade, storage) {
  const list = uid && grade ? readLists(uid, storage)[grade] : null
  if (!Array.isArray(list) || !list.length) return null
  return list.map((s, i) => ({ key: `s${i + 1}`, label: String(s?.label || ''), max: Number(s?.max) || DEFAULT_MAX }))
}

export function rememberSubjects(uid, grade, subjects, storage) {
  if (!uid || !grade || !subjects?.length) return
  try {
    const lists = { ...readLists(uid, storage), [grade]: subjects.map(({ label, max }) => ({ label, max })) }
    storage?.setItem(listsKey(uid), JSON.stringify(lists))
  } catch { /* full or private storage: the list starts from the class next time */ }
}

/* ── the term, from the school calendar ── */

/** The term marks are being compiled for: the one running, or the one that
 * just closed. */
export function currentMarksTerm(date) {
  const recent = getMostRecentTerm(date)
  return recent
    ? { term: recent.term.number, year: String(recent.year) }
    : { term: 1, year: String((date || new Date()).getFullYear()) }
}

/** The day the term after this one opens, in words, or '' when the calendar
 * does not go that far. */
export function nextTermOpensFor(year, term) {
  const next = Number(term) >= 3 ? getTermByNumber(Number(year) + 1, 1) : getTermByNumber(Number(year), Number(term) + 1)
  return next ? fmtDate(next.open) : ''
}

/** A header with a new term or year. The opening date follows, unless the
 * teacher wrote another one. */
export function withPeriod(header, patch) {
  const next = { ...header, ...patch }
  const followed = (header.nextTermOpens || '') === nextTermOpensFor(header.year, header.term)
  return followed ? { ...next, nextTermOpens: nextTermOpensFor(next.year, next.term) } : next
}

/**
 * The term for a class brought in from the Class List. The calendar already
 * knows this year's term; a class from another year brings its own, because a
 * class keeps the term it was made in.
 */
export function periodFromClass(register, now) {
  const year = Number(register?.year)
  if (!year || String(year) === now.year) return now
  const own = Number(String(register.term || '').match(/[123]/)?.[0])
  return { year: String(year), term: own || (year > Number(now.year) ? 1 : 3) }
}

/* ── the class ── */

/** What the class picker opens on for a grade: its label and a curriculum that
 * offers it (Grade 7 is only in the 2013 list). */
export function classPickerSeed(grade, curriculum) {
  const gradeLabel = kbGradeToStudioLabel(grade)
  const wanted = curriculum === 'previous' ? 'previous' : 'cbc'
  const other = wanted === 'cbc' ? 'previous' : 'cbc'
  const offers = (mode) => gradeValuesFor(mode).has(gradeLabel)
  return { curriculumMode: !gradeLabel || offers(wanted) || !offers(other) ? wanted : other, gradeLabel }
}

/* ── typed marks ── */

/**
 * The marks that can be counted, and the boxes still to correct. The studio
 * holds what was typed, letter for letter; readMark says what it is worth. A
 * mark that cannot be right stays in its box and out of the totals, the saved
 * schedule and the downloads.
 */
export function usableMarks(pupils, subjects) {
  const toFix = []
  const usable = pupils.map((p) => {
    const marks = {}
    for (const s of subjects) {
      const { value, error } = readMark(p.marks?.[s.key], s.max)
      if (error) toFix.push({ pupilId: p.id, subjectKey: s.key, typed: String(p.marks[s.key]) })
      else if (value !== undefined) marks[s.key] = value
    }
    return { ...p, marks }
  })
  return { usable, toFix }
}

/* ── opening a saved schedule ── */

/** Whether a saved comment is one the studio suggested, at any place in class.
 * Then it goes back to being a suggestion and keeps following the marks. */
function isSuggested(pupil, subjects, classSize) {
  const comment = commentToPrint(pupil, subjects).trim()
  if (!comment) return true
  // Twelve, not the class size alone: at ten the bottom places all give one of
  // the two bottom wordings, and the other would read as the teacher's own.
  const last = Math.max(classSize, 12)
  for (let position = 1; position <= last; position += 1) {
    if (comment === suggestComment({ ...pupil, position }, subjects, last)) return true
  }
  return false
}

/** The studio's working state for a schedule saved in My Library. */
export function scheduleFromSaved(output) {
  const subjects = (output?.subjects || []).map((s, i) => ({
    key: s.key || `s${i + 1}`, label: s.label || '', max: Number(s.max) || DEFAULT_MAX,
  }))
  const toFix = output?.marksToFix || []
  const saved = output?.pupils || []
  const pupils = saved.map((p, i) => {
    const id = p.id || `p-saved-${i + 1}`
    const marks = Object.fromEntries(subjects
      .filter((s) => p.marks?.[s.key] !== undefined && p.marks[s.key] !== null && p.marks[s.key] !== '')
      .map((s) => [s.key, Number(p.marks[s.key])]))
    const suggested = isSuggested({ name: p.name, marks, comment: p.comment }, subjects, saved.length)
    for (const f of toFix) if (f.pupilId === id) marks[f.subjectKey] = f.typed
    return { id, name: p.name || '', marks, comment: suggested ? '' : p.comment || '' }
  })
  const header = output?.header || {}
  // Filled in exactly as the class picker reports them, so opening a schedule
  // is not a change to it.
  const picked = classPickerSeed(header.grade, header.curriculum)
  return {
    header: {
      ...header,
      school: header.school || '',
      grade: header.grade || '',
      gradeLabel: header.gradeLabel || picked.gradeLabel,
      curriculum: picked.curriculumMode,
      nextTermOpens: header.nextTermOpens || '',
    },
    subjects: subjects.length ? subjects : subjectsForClass(header.grade),
    pupils,
  }
}
