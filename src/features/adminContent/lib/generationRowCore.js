/**
 * What the admin AI Generations list shows for one aiGenerations row — pure,
 * Firebase-free, so it is unit-tested directly.
 *
 * Why it exists: the rows do not share one shape.
 *   • lesson_plan / worksheet / … keep `inputs.{grade, subject, topic}`, with
 *     the grade as a code ('G4', 'ECE_N') or a label ('Grade 2', 'Nursery').
 *   • scheme_of_work / weekly_forecast keep `inputs.{grade, subject, term}` —
 *     a whole term, so there is no topic — and the grade as 'G4' / 'F1'.
 *   • lesson_plan_studio wrote no `inputs` at all until the studio started
 *     recording them; its grade, subject and topic sit in the plan's own
 *     header, inside `output.text`.
 * The page used to read `inputs.grade` / `inputs.topic` only, so the studio's
 * rows and every scheme showed "—", and the grade filter missed 'Grade 2'
 * (it compared against 'G2').
 */

import {
  foldFormCodeToGrade, kbGradeToStudioLabel, studioLabelToKbGrade, subjectSlugOf,
} from '../../../shared/utils/curriculumSelectorConstants'

const str = (v) => (typeof v === 'string' ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''))

/** "Grade 4 B", "grade 4", "Form 1", "G4", "F1", "Nursery", "4" → its grade code part; '' if none. */
export function gradeCodeOf(value) {
  const raw = str(value)
  if (!raw) return ''
  const label = raw.match(/\b(grade|form)\s*(\d{1,2})\b/i)
  if (label) return `${label[1].toLowerCase() === 'form' ? 'F' : 'G'}${Number(label[2])}`
  if (/\bnursery\b/i.test(raw)) return 'ECE_N'
  if (/\breception\b/i.test(raw)) return 'ECE_R'
  const coded = raw.toUpperCase().match(/^(G|F)\s*(\d{1,2})$/)
  if (coded) return `${coded[1]}${Number(coded[2])}`
  const code = studioLabelToKbGrade(raw).toUpperCase()
  if (/^(G|F)\d{1,2}$/.test(code) || code === 'ECE_N' || code === 'ECE_R' || code === 'ECE') return code
  return ''
}

/** The TEACHER_GRADES value a row's grade belongs to ('F1' → 'G8'), for filtering. */
export function gradeFilterKey(value) {
  const code = gradeCodeOf(value)
  return code ? foldFormCodeToGrade(code).toUpperCase() : ''
}

/** 'G4' → 'Grade 4', 'F1' → 'Form 1', 'ECE_N' → 'Nursery'; an unknown value as written. */
export function gradeDisplay(value) {
  const code = gradeCodeOf(value)
  if (!code) return str(value)
  if (code === 'ECE') return 'Pre-primary'
  return kbGradeToStudioLabel(code) || str(value)
}

/** 'social_studies' → 'Social Studies'; a label stays as written. */
export function subjectDisplay(value) {
  const raw = str(value)
  if (!raw) return ''
  if (!/^[a-z0-9_]+$/.test(raw)) return raw
  return raw.split('_').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
}

/** The plan header a Lesson Plan Studio row keeps in output.text, or {}. */
export function studioPlanHeader(row) {
  const text = row && row.output && typeof row.output.text === 'string' ? row.output.text : ''
  if (!text || text.length > 400_000) return {}
  try {
    const plan = JSON.parse(text)
    return plan && typeof plan.header === 'object' && plan.header ? plan.header : {}
  } catch {
    return {}
  }
}

/**
 * { grade, gradeKey, subject, subjectKey, topic, subtopic } for one row, each
 * '' when the row truly does not say. `topic` falls back to the term (and
 * week) for the planning documents that cover a term rather than a topic.
 */
export function describeGeneration(row) {
  const inputs = (row && row.inputs) || {}
  const header = row && row.tool === 'lesson_plan_studio' && !str(inputs.grade) && !str(inputs.topic)
    ? studioPlanHeader(row)
    : {}

  const gradeRaw = str(inputs.grade) || str(header.class) || str(header.grade)
  const subjectRaw = str(inputs.subject) || str(header.subject)
  let topic = str(inputs.topic) || str(header.topic)
  const subtopic = str(inputs.subtopic) || str(header.subtopic)

  if (!topic) {
    const term = Number(inputs.term)
    const week = Number(inputs.week || inputs.weekNumber)
    if (Number.isFinite(term) && term > 0) {
      topic = `Term ${term}${Number.isFinite(week) && week > 0 ? ` · Week ${week}` : ''}`
    } else if (str(header.termAndWeek)) {
      topic = str(header.termAndWeek)
    }
  }

  return {
    grade: gradeDisplay(gradeRaw),
    gradeKey: gradeFilterKey(gradeRaw),
    subject: subjectDisplay(subjectRaw),
    subjectKey: subjectRaw ? subjectSlugOf(subjectRaw) : '',
    topic,
    subtopic,
  }
}

/** 'lesson_plan_studio' → 'Lesson plan studio' — for a tool no label table names. */
export function humanizeTool(tool) {
  const raw = str(tool)
  if (!raw) return 'Unknown tool'
  const words = raw.replace(/_/g, ' ').trim()
  return words[0].toUpperCase() + words.slice(1)
}
