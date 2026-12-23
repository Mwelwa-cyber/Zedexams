/**
 * Labels for a saved item's card in My Library.
 *
 * Two lesson plans on the same subtopic used to show the same title and a
 * relative time ("09:31 am", "1d ago"), so a teacher could not tell them apart.
 * Each card now shows the class, subject and the saved date and time in 24-hour
 * form ("Grade 4 Integrated Science · 20 Dec, 09:31"), and a later item whose
 * title repeats an earlier one in the same list gets " (2)", " (3)", … after it.
 *
 * The numbering is display-only: nothing is renamed in the database, and a
 * teacher who renames a plan simply stops sharing the title.
 */

import { paperGradeLabel } from '../../../shared/utils/paperTaxonomy.js'
import { subjectLabel } from '../../../utils/downloadFilename.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Firestore Timestamp | Date | ISO string | millis → Date, or null. */
export function toDate(ts) {
  if (!ts) return null
  if (typeof ts.toDate === 'function') return ts.toDate()
  if (typeof ts.seconds === 'number') return new Date(ts.seconds * 1000)
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Milliseconds since the epoch, 0 when unknown (sorts first). */
export function toMillis(ts) {
  const d = toDate(ts)
  return d ? d.getTime() : 0
}

const pad2 = (n) => String(n).padStart(2, '0')

/**
 * "20 Dec, 09:31" — 24-hour clock, year added only when it is not this year.
 * @param {*} ts
 * @param {Date} [now]
 * @returns {string}
 */
export function formatSavedStamp(ts, now = new Date()) {
  const d = toDate(ts)
  if (!d) return ''
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

// A stored grade code ('4', 'G8', 'F1', 'ECE_R') rather than a printed label.
const GRADE_CODE = /^(?:[GF]?\d+|ECE(?:_\w+)?)$/i
// A stored subject key ('integrated_science') rather than a printed label.
const SUBJECT_KEY = /^[a-z0-9_]+$/

/**
 * "Grade 4 Integrated Science" for a saved generation, from the plan's own
 * header first (what the printed plan says), then the studio inputs. A bare
 * code is shown as the folder it files under ("Grade 8" on the 2013 syllabus,
 * "Form 1" on the new one), or its ordinary label when it has no folder.
 * @param {object} gen
 * @returns {string}
 */
export function classSubjectLabel(gen) {
  if (!gen) return ''
  const header = (gen.output && gen.output.header) || {}
  const grade = header.class || header.grade || gen.inputs?.grade || gen.meta?.klass || ''
  const subject = header.subject || gen.meta?.subject || gen.inputs?.subject || ''
  const gradeText = String(grade).trim()
  const subjectText = String(subject).trim()
  return [
    GRADE_CODE.test(gradeText) ? (gen.library?.gradeForm || paperGradeLabel(gradeText)) : gradeText,
    SUBJECT_KEY.test(subjectText) ? (gen.library?.subject || subjectLabel(subjectText)) : subjectText,
  ].filter(Boolean).join(' ')
}

/**
 * The card's second line: "Grade 4 Integrated Science · 20 Dec, 09:31".
 * @param {object} gen
 * @param {Date} [now]
 * @returns {string}
 */
export function cardMetaLine(gen, now) {
  return [classSubjectLabel(gen), formatSavedStamp(gen && gen.createdAt, now)]
    .filter(Boolean)
    .join(' · ')
}

/**
 * id → display title, numbering repeats oldest-first: the first keeps its
 * title, later ones get " (2)", " (3)", … Titles match ignoring case and
 * surrounding spaces.
 * @param {object[]} items
 * @param {(item: object) => string} titleOf
 * @returns {Map<string, string>}
 */
export function numberedTitles(items, titleOf) {
  const out = new Map()
  const seen = new Map()
  const ordered = [...(items || [])].sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt))
  for (const item of ordered) {
    const title = String(titleOf(item) || '')
    const key = title.trim().toLowerCase()
    const n = (seen.get(key) || 0) + 1
    seen.set(key, n)
    out.set(item.id, n === 1 || !key ? title : `${title.trim()} (${n})`)
  }
  return out
}
