/**
 * Which syllabus, and which grade of it, Syllabi Studio is showing. Pure.
 *
 * The address holds the place:
 *   /teacher/syllabi?era=2013&subject=mathematics-syllabus-grades-1-7-2013&level=grade-7
 * `era` is left out for the current (2023) syllabus. `subject` and `level` are
 * the names in the syllabus file, made address-safe by `toSlug`.
 */
import { sheetNameToGrade, studioSubjectToKbSubject } from '../../../utils/syllabusMapping.js'
import { STUDIO_SUBJECT_TO_KB_2013 } from '../../../utils/syllabus2013Topics.js'
import { gradeLabel, normalizeCurriculumType, subjectLabel } from '../../../utils/teachingProfileCore.js'

export function toSlug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export const syllabusName = (era) => (era === 'legacy' ? '2013 syllabus' : '2023 syllabus')

/**
 * The subject and level the address names, as keys of the loaded syllabi.
 * Nulls when it names nothing that exists. A 2013 primary subject is shown as
 * two cards (Grades 1–4 and 5–7), so its plain name goes to the card that
 * holds the asked level.
 */
export function resolvePlace(data, { subject, level } = {}) {
  const none = { subject: null, level: null }
  const want = toSlug(subject)
  if (!data || !want) return none
  const levelIn = (key) => Object.keys(data[key].sheets).find((n) => toSlug(n) === toSlug(level)) || null
  const keys = Object.keys(data)
  const exact = keys.find((k) => toSlug(k) === want)
  if (exact) return { subject: exact, level: levelIn(exact) }
  const parts = keys.filter((k) => k.includes('__') && toSlug(k.split('__')[0]) === want)
  const key = parts.find(levelIn) || parts[0]
  return key ? { subject: key, level: levelIn(key) } : none
}

/** The levels of the loaded syllabi that have `query` in a row, with the count. */
export function searchSyllabi(data, query, limit = 60) {
  const lq = String(query || '').trim().toLowerCase()
  if (!data || !lq) return []
  const results = []
  for (const [subj, meta] of Object.entries(data)) {
    for (const [sheetName, sheet] of Object.entries(meta.sheets)) {
      const count = (sheet.rows || []).filter((row) => row.type === 'data'
        && Object.values(row.cells || {}).some((c) => c && String(c).toLowerCase().includes(lq))).length
      if (!count) continue
      results.push({ subj, sheetName, count, icon: meta.icon, short: meta.short, cat: meta.cat })
      if (results.length >= limit) return results
    }
  }
  return results
}

// ── The teacher's own subjects ──────────────────────────────────────────────

// Grades each 2013 file holds, where its name does not say or says too much.
// `test:syllabi-place` compares this with the file itself.
const GRADES_2013 = {
  'Creative & Technology Studies Syllabus (2013)': [1, 2, 3, 4],
  'History Syllabus (Senior Secondary, 2013)': [10, 11, 12],
  'Physical Education Syllabus (Grades 8-9, 2013)': [8],
  'Social Studies Syllabus (Grades 1-7, 2013)': [1, 3, 5, 6, 7],
}

function has2013Grade(key, n) {
  if (GRADES_2013[key]) return GRADES_2013[key].includes(n)
  const m = /Grades (\d+)-(\d+)/.exec(key)
  return Boolean(m) && n >= Number(m[1]) && n <= Number(m[2])
}

// One 2023 document holds both of these subjects.
const SHARED_2023 = {
  commerce: 'commerce_and_principles_of_accounts',
  principles_of_accounts: 'commerce_and_principles_of_accounts',
}

// 'F1' and 'G8' are the same class.
function gradeCode(value) {
  const g = String(value || '').trim().toUpperCase()
  const form = /^F(\d)$/.exec(g)
  return form ? `G${Number(form[1]) + 7}` : g
}

function find2023(data, grade, subject) {
  const want = SHARED_2023[subject] || subject
  for (const [key, meta] of Object.entries(data || {})) {
    for (const level of Object.keys(meta.sheets)) {
      if (sheetNameToGrade(level) !== grade) continue
      if (studioSubjectToKbSubject(key, level) !== want) continue
      // "Grade 1 - English Language" already says the subject.
      const plain = !level.includes(' - ')
      return { era: 'current', subject: toSlug(key), level: toSlug(level), levelLabel: plain ? level : gradeLabel(grade) }
    }
  }
  return null
}

function find2013(grade, subject) {
  const n = Number(/^G(\d+)$/.exec(grade)?.[1])
  if (!n) return null
  const key = Object.keys(STUDIO_SUBJECT_TO_KB_2013)
    .find((k) => STUDIO_SUBJECT_TO_KB_2013[k] === subject && has2013Grade(k, n))
  return key
    ? { era: 'legacy', subject: toSlug(key), level: `grade-${n}`, levelLabel: `Grade ${n}` }
    : null
}

/**
 * The Teaching Profile's classes as places in Syllabi Studio, in profile
 * order. A class whose own curriculum has no such level (Grade 7 is only in
 * the 2013 set) opens in the other one; a class in neither is left out.
 * `current` is the loaded 2023 syllabi, null until they load.
 */
export function placesForClasses(assignments, current) {
  const seen = new Set()
  const places = []
  for (const a of Array.isArray(assignments) ? assignments : []) {
    if (!a || a.isActive === false || !a.grade || !a.subject) continue
    const grade = gradeCode(a.grade)
    const subject = String(a.subject)
    const in2023 = () => find2023(current, grade, subject)
    const in2013 = () => find2013(grade, subject)
    // Until the 2023 set has loaded, "not in it" is not known.
    if (!current && normalizeCurriculumType(a.curriculumType) !== 'previous') continue
    const place = normalizeCurriculumType(a.curriculumType) === 'previous'
      ? in2013() || in2023()
      : in2023() || in2013()
    if (!place) continue
    const id = `${place.era}|${place.subject}|${place.level}`
    if (seen.has(id)) continue
    seen.add(id)
    places.push({ ...place, id, label: subjectLabel(subject, grade) })
  }
  return places
}
