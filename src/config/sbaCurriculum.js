/**
 * SBA curriculum switch — one facade over the two SBA instruments so the
 * Studio, Mark Tracker and Year Planner can serve both without forking.
 *
 *   cbc → NEW curriculum (2023 CBC): Grades 4–5, ECZ 2026 SBA guidelines
 *   obc → OLD curriculum (2013 OBC): Grades 5–7, 2020 SBA guidelines
 *
 * The two configs stay separate (./sbaCbc.js, ./sba.js); this module only
 * routes to them. Side-effect free so plain `node` tests can import it.
 */

import {
  SBA_GRADES,
  SBA_SUBJECTS,
  getSbaSubject,
  getSbaTaskTypes,
  getSbaTaskType,
  getSbaBlueprint,
  convertSbaMark,
} from './sba.js'
import {
  SBA_CBC_GRADES,
  SBA_CBC_SUBJECTS,
  getSbaCbcSubject,
  getSbaCbcTaskTypes,
  getSbaCbcTaskTypesForGrade,
  getSbaCbcTaskType,
  getSbaCbcBlueprint,
} from './sbaCbc.js'

export const SBA_CURRICULUM_CBC = 'cbc'
export const SBA_CURRICULUM_OBC = 'obc'
export const DEFAULT_SBA_CURRICULUM = SBA_CURRICULUM_CBC

export const SBA_CURRICULA = [
  {
    value: SBA_CURRICULUM_CBC,
    label: 'New curriculum (CBC) · Grades 4–5',
    short: 'New curriculum',
    framework: '2023',
    libraryHint: 'CBC',
    blurb: 'ECZ 2026 guidelines — SBA in Grades 4 and 5 only (none in Grade 6). Counts for 30% of the final mark.',
  },
  {
    value: SBA_CURRICULUM_OBC,
    label: 'Old curriculum (2013 OBC) · Grades 5–7',
    short: 'Old curriculum',
    framework: '2013',
    libraryHint: 'OBC',
    blurb: 'ECZ 2020 guidelines — SBA in Grades 5, 6 and 7, banked at 10% per grade (30% in total).',
  },
]

export function normalizeSbaCurriculum(value) {
  return value === SBA_CURRICULUM_OBC ? SBA_CURRICULUM_OBC : value === SBA_CURRICULUM_CBC ? SBA_CURRICULUM_CBC : null
}

const CBC_API = {
  grades: SBA_CBC_GRADES,
  subjects: SBA_CBC_SUBJECTS,
  getSubject: getSbaCbcSubject,
  // Optional grade: only the task types that grade's schedule has.
  getTaskTypes: (subject, grade) => (grade ? getSbaCbcTaskTypesForGrade(subject, grade) : getSbaCbcTaskTypes(subject)),
  getTaskType: getSbaCbcTaskType,
  getBlueprint: getSbaCbcBlueprint,
  defaultGrade: 'G4',
  usesCtsComponents: false,
}

const OBC_API = {
  grades: SBA_GRADES,
  subjects: SBA_SUBJECTS,
  getSubject: getSbaSubject,
  getTaskTypes: getSbaTaskTypes,
  getTaskType: getSbaTaskType,
  getBlueprint: getSbaBlueprint,
  defaultGrade: 'G5',
  usesCtsComponents: true,
}

/**
 * Draft id for a per-(subject, grade) SBA sheet (Mark Tracker / Year Planner).
 * Old-curriculum drafts keep their original id so existing sheets survive; the
 * new curriculum adds a `cbc-` segment (its Grade 5 is a different sheet).
 */
export function sbaComboDraftId(studioId, curriculum, subject, grade) {
  return curriculum === SBA_CURRICULUM_CBC ?
    `${studioId}-cbc-${subject}-${grade}` :
    `${studioId}-${subject}-${grade}`
}

/** The config API for a curriculum (unknown values fall back to the default). */
export function getSbaCurriculum(value) {
  const id = normalizeSbaCurriculum(value) || DEFAULT_SBA_CURRICULUM
  const meta = SBA_CURRICULA.find((c) => c.value === id)
  return { ...meta, ...(id === SBA_CURRICULUM_CBC ? CBC_API : OBC_API) }
}

/* ── Per-grade mark-sheet conversion ─────────────────────────────────── */
// OBC converts a grade's raw total to a banked /10 mark. CBC submits RAW task
// marks to ECZ (the 30% weighting is applied to the Grade 4 + 5 combined
// total), so a per-grade sheet shows the raw total and a percentage.

export function sheetConversion(curriculum) {
  return curriculum === SBA_CURRICULUM_OBC ?
    { column: 'SBA /10', outOf: '10', note: 'converted to 10%' } :
    { column: 'Percent', outOf: '100', note: 'raw marks are submitted to ECZ; SBA counts for 30% of the final mark' }
}

/** The converted per-pupil figure for a mark sheet row. */
export function convertSheetMark(curriculum, obtained, total) {
  if (curriculum === SBA_CURRICULUM_OBC) return convertSbaMark(obtained, total).rounded
  const o = Number(obtained)
  const t = Number(total)
  if (!Number.isFinite(o) || !Number.isFinite(t) || t <= 0) return 0
  // numerator first: 23/40*100 is 57.49999… in floating point, 23*100/40 is exactly 57.5
  return Math.max(0, Math.min(100, Math.round((o * 100) / t)))
}

/** Excel formula (no leading "=") for the converted column. */
export function sheetFormula(curriculum, totalRef, total) {
  if (!(total > 0)) return '0'
  return curriculum === SBA_CURRICULUM_OBC ?
    `IFERROR(MIN(10,ROUND(${totalRef}/${total}*10,0)),0)` :
    `IFERROR(MIN(100,ROUND(${totalRef}/${total}*100,0)),0)`
}
