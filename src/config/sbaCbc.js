/**
 * School Based Assessment (SBA) — NEW CURRICULUM (2023 CBC) taxonomy, task
 * blueprints and mark conversion.
 *
 * Source: ECZ "School Based Assessment Guidelines for Examination for Primary
 * School Certificate 2026" + "Assessment Schemes … 2026". This is a SEPARATE
 * instrument from the old 2013 OBC SBA in ./sba.js — do not merge them:
 *
 *   OBC (sba.js)      Grades 5–7 · 10% banked per grade · 30% in total
 *   CBC (this file)   Grades 4–5 ONLY (no SBA in Grade 6, the exam year)
 *                     · raw marks per task, submitted by 31 January the
 *                     following year · SBA = 30% of the final mark
 *
 * Blueprints are transcribed from each subject's "Assessment Schedule" table.
 * A grade's maximum is the SUM of its tasks (the single source of truth the
 * tracker divides by) — it is not assumed to be 100, because the printed
 * tables are not always internally consistent (see SBA_CBC_SOURCE_NOTES).
 *
 * Side-effect free (no firebase / import.meta.env) so plain `node` tests can
 * import it directly. Mirrored server-side in functions/teacherTools/
 * sbaTaxonomy.js — keep the two in sync.
 */

import { SBA_MARKING_STYLES as M } from './sba.js'

/* ── Grades ──────────────────────────────────────────────────────────── */

export const SBA_CBC_GRADES = [
  { value: 'G4', label: 'Grade 4' },
  { value: 'G5', label: 'Grade 5' },
]

/** SBA share of the final mark under the new curriculum (guidelines 2.6). */
export const SBA_CBC_WEIGHT = 30

/* ── Subjects ────────────────────────────────────────────────────────── */
// `kind` mirrors sba.js so the studio/prompt strategy can branch the same way.
// Creative & Technology Studies is NOT a CBC primary subject — Technology
// Studies, Home Economics & Hospitality and Expressive Arts each carry their
// own SBA framework.

export const SBA_CBC_SUBJECTS = [
  { value: 'english',            label: 'English Language',                kind: 'language' },
  { value: 'zambian_language',   label: 'Zambian Languages',               kind: 'language' },
  { value: 'mathematics',        label: 'Mathematics',                     kind: 'maths' },
  { value: 'science',            label: 'Science',                         kind: 'science' },
  { value: 'social_studies',     label: 'Social Studies',                  kind: 'social' },
  { value: 'technology_studies', label: 'Technology Studies',              kind: 'technology' },
  { value: 'home_economics',     label: 'Home Economics & Hospitality',    kind: 'practical' },
  { value: 'expressive_arts',    label: 'Expressive Arts',                 kind: 'practical' },
]

export function getSbaCbcSubject(value) {
  return SBA_CBC_SUBJECTS.find((s) => s.value === value) || null
}

/* ── Task-type catalogue per subject ─────────────────────────────────── */
// [value, label, marking style]. A slot in a blueprint references a `value`
// and supplies the marks for that point in the schedule.

const cat = (...rows) => rows.map(([value, label, marking]) => ({ value, label, marking }))

const SBA_CBC_CATALOGUE = {
  english: cat(
    ['reading_aloud', 'Reading Aloud', M.ORAL_OBSERVATION],
    ['listening_comprehension', 'Listening Comprehension', M.ANSWER_KEY],
    ['structure', 'Structure', M.ANSWER_KEY],
    ['dictation', 'Dictation', M.ANSWER_KEY],
    ['presentation', 'Presentation', M.ORAL_OBSERVATION],
    ['reading_comprehension', 'Reading Comprehension', M.ANSWER_KEY],
    ['sequencing', 'Sequencing', M.ANSWER_KEY],
    ['summary', 'Summary', M.ANSWER_KEY],
    ['composition', 'Composition', M.CRITERIA_RUBRIC],
    ['interpretation_of_information', 'Interpretation of Information', M.ANSWER_KEY],
    ['group_interaction', 'Group Interaction', M.ORAL_OBSERVATION],
    ['skimming_scanning', 'Skimming & Scanning', M.ANSWER_KEY],
    ['project_report', 'Project / Report', M.CRITERIA_RUBRIC],
  ),
  zambian_language: cat(
    ['group_work_debate', 'Group Work (Debate)', M.ORAL_OBSERVATION],
    ['class_test', 'Class Test (Structure / Translation / Summary / Comprehension)', M.ANSWER_KEY],
    ['role_play', 'Role Play', M.ORAL_OBSERVATION],
    ['assignment_composition', 'Assignment (Composition)', M.CRITERIA_RUBRIC],
    ['end_of_term_test', 'End of Term / Year Test', M.ANSWER_KEY],
    ['oral_presentation', 'Oral Presentation (Pair / Group)', M.ORAL_OBSERVATION],
    ['project_introduction', 'Introduction of Project', M.CRITERIA_RUBRIC],
    ['homework_composition', 'Homework (Composition)', M.CRITERIA_RUBRIC],
    ['reading_aloud', 'Individual Work (Reading Fluency / Reading Aloud)', M.ORAL_OBSERVATION],
    ['listening_comprehension', 'Listening Comprehension', M.ANSWER_KEY],
    ['project_development', 'Project Development', M.CRITERIA_RUBRIC],
    ['project_presentation', 'Finalisation & Presentation of Project', M.CRITERIA_RUBRIC],
  ),
  mathematics: cat(
    ['assignment', 'Assignment', M.METHOD_MARKS],
    ['practical_activity', 'Practical Activity', M.METHOD_MARKS],
    ['class_activity', 'Class Activity', M.METHOD_MARKS],
    ['project', 'Project', M.PROJECT_RUBRIC],
    ['end_of_year_test', 'End of Year Test', M.METHOD_MARKS],
  ),
  science: cat(
    ['experiment', 'Experiment', M.EXPERIMENT_RUBRIC],
    ['class_test', 'Class Test', M.ANSWER_KEY],
    ['assignment', 'Assignment', M.ANSWER_KEY],
    ['project', 'Project', M.PROJECT_RUBRIC],
    ['end_of_year_test', 'End of Year Test', M.ANSWER_KEY],
  ),
  social_studies: cat(
    ['group_discussion', 'Group Discussion / Debate / Quiz', M.CRITERIA_RUBRIC],
    ['class_test', 'Class / End of Topic Test', M.ANSWER_KEY],
    ['role_play', 'Role Play / Dramatise', M.CRITERIA_RUBRIC],
    ['homework_field_trip', 'Homework / Field Trip', M.CRITERIA_RUBRIC],
    ['end_of_month_test', 'End of Month Test', M.ANSWER_KEY],
    ['presentation', 'Presentation (Pair Work)', M.CRITERIA_RUBRIC],
    ['debate_quiz', 'Debate / Quiz', M.CRITERIA_RUBRIC],
    ['field_trip_project', 'Field Trip / Project', M.CRITERIA_RUBRIC],
    ['homework', 'Homework', M.CRITERIA_RUBRIC],
  ),
  technology_studies: cat(
    ['presentation', 'Presentation (Individual / Group)', M.COMPETENCE_RUBRIC],
    ['class_exercise', 'Class Exercise', M.ANSWER_KEY],
    ['experiment', 'Experiment (Individual / Group)', M.COMPETENCE_RUBRIC],
    ['project', 'Project (Individual / Group)', M.PROJECT_RUBRIC],
    ['termly_test', 'Termly Test', M.ANSWER_KEY],
  ),
  home_economics: cat(
    ['written_assessment', 'Written Assessment', M.ANSWER_KEY],
    ['practical_assessment', 'Practical Assessment', M.COMPETENCE_RUBRIC],
    ['project', 'Project', M.PROJECT_RUBRIC],
  ),
  expressive_arts: cat(
    ['artwork_activity', 'Artwork Activity (Group / Pair / Individual)', M.COMPETENCE_RUBRIC],
    ['sports_activity', 'Sports Activity (Group / Pair / Individual)', M.COMPETENCE_RUBRIC],
    ['class_test', 'Class Test', M.ANSWER_KEY],
    ['assignment_musical', 'Assignment (Musical Activities)', M.CRITERIA_RUBRIC],
    ['end_of_year_test', 'End of Year Test', M.ANSWER_KEY],
    ['project_artwork', 'Project (Artwork Activities)', M.PROJECT_RUBRIC],
    ['quiz', 'Quiz', M.ANSWER_KEY],
    ['presentation', 'Presentation (Individual / Pair / Group)', M.COMPETENCE_RUBRIC],
    ['homework_musical', 'Homework (Musical Activities)', M.CRITERIA_RUBRIC],
    ['assignment_sports', 'Assignment (Sports)', M.CRITERIA_RUBRIC],
  ),
}

/* ── Blueprints (the "Assessment Schedule" tables) ───────────────────── */

const s = (type, max, label) => ({ type, max, label })

function buildBlueprint(subject, terms) {
  const known = new Map(SBA_CBC_CATALOGUE[subject].map((t) => [t.value, t]))
  const columns = []
  let total = 0
  let seq = 0
  terms.forEach((tasks, i) => {
    for (const tk of tasks) {
      if (!known.has(tk.type)) throw new Error(`sbaCbc: unknown task type "${tk.type}" for ${subject}`)
      seq += 1
      total += tk.max
      columns.push({
        key: `c${seq}`,
        type: tk.type,
        component: null,
        label: tk.label || known.get(tk.type).label,
        max: tk.max,
        group: `Term ${i + 1}`,
      })
    }
  })
  return { columns, total }
}

// English: 10 tasks × 5 marks per grade (guidelines §5, English table).
const e = (type) => s(type, 5)

const RAW_BLUEPRINTS = {
  english: {
    G4: [
      [e('reading_aloud'), e('listening_comprehension'), e('structure'), e('dictation')],
      [e('presentation'), e('reading_comprehension'), e('sequencing'), e('structure')],
      [e('summary'), e('composition')],
    ],
    G5: [
      [e('summary'), e('reading_comprehension'), e('dictation'), e('interpretation_of_information')],
      [e('structure'), e('group_interaction'), e('skimming_scanning'), e('presentation')],
      [e('project_report'), e('composition')],
    ],
  },
  zambian_language: {
    G4: [
      [s('group_work_debate', 10), s('class_test', 5)],
      [s('role_play', 10), s('assignment_composition', 5)],
      [s('end_of_term_test', 10)],
    ],
    G5: [
      [s('class_test', 5), s('oral_presentation', 10), s('project_introduction', 5)],
      [s('homework_composition', 5), s('reading_aloud', 5), s('listening_comprehension', 5), s('project_development', 10)],
      [s('end_of_term_test', 10), s('project_presentation', 5)],
    ],
  },
  mathematics: {
    G4: [
      [s('assignment', 20, 'Assignment (Individually)'), s('practical_activity', 20, 'Practical Activity (In groups)')],
      [s('practical_activity', 20, 'Practical Activity (Individually)'), s('class_activity', 10)],
      [s('assignment', 10, 'Assignment (In groups)'), s('end_of_year_test', 20)],
    ],
    G5: [
      [s('class_activity', 10), s('project', 20, 'Project (In groups)')],
      [s('assignment', 10, 'Assignment (Individually)'), s('practical_activity', 20, 'Practical Activity (Individually)')],
      [s('assignment', 20, 'Assignment (In groups)'), s('end_of_year_test', 20)],
    ],
  },
  science: {
    G4: [
      [s('experiment', 20), s('class_test', 10)],
      [s('experiment', 20), s('assignment', 20)],
      [s('end_of_year_test', 20)],
    ],
    G5: [
      [s('assignment', 20), s('experiment', 20)],
      [s('experiment', 20), s('class_test', 10), s('project', 20)],
      [s('end_of_year_test', 20)],
    ],
  },
  social_studies: {
    G4: [
      [s('group_discussion', 20), s('class_test', 20)],
      [s('role_play', 20), s('homework_field_trip', 20)],
      [s('end_of_month_test', 20)],
    ],
    G5: [
      [s('presentation', 20), s('debate_quiz', 20)],
      [s('field_trip_project', 20), s('homework', 20)],
      [s('end_of_month_test', 20)],
    ],
  },
  technology_studies: {
    // From the "Number of Marks per term" table — the task-count table above
    // it disagrees (23 vs 26 tasks) but only the marks table sums to 100/grade.
    G4: [
      [s('presentation', 5), s('class_exercise', 5), s('experiment', 5), s('project', 15), s('termly_test', 10)],
      [s('presentation', 5), s('class_exercise', 5), s('experiment', 5), s('termly_test', 10)],
      [s('presentation', 10), s('class_exercise', 5), s('experiment', 10), s('termly_test', 10)],
    ],
    G5: [
      [s('presentation', 5), s('class_exercise', 5), s('experiment', 5), s('project', 15), s('termly_test', 10)],
      [s('presentation', 5), s('class_exercise', 5), s('experiment', 5), s('termly_test', 10)],
      [s('presentation', 10), s('class_exercise', 5), s('experiment', 10), s('termly_test', 10)],
    ],
  },
  home_economics: {
    G4: [
      [s('written_assessment', 10), s('practical_assessment', 25)],
      [s('written_assessment', 10), s('project', 20)],
      [s('written_assessment', 10), s('practical_assessment', 25)],
    ],
    G5: [
      [s('written_assessment', 10), s('practical_assessment', 25)],
      [s('written_assessment', 10), s('project', 20)],
      [s('written_assessment', 10), s('practical_assessment', 25)],
    ],
  },
  expressive_arts: {
    G4: [
      [s('artwork_activity', 10), s('sports_activity', 15)],
      [s('class_test', 15), s('assignment_musical', 20)],
      [s('end_of_year_test', 20), s('project_artwork', 20)],
    ],
    G5: [
      [s('quiz', 15), s('presentation', 10)],
      [s('homework_musical', 15), s('assignment_sports', 20)],
      [s('project_artwork', 20), s('end_of_year_test', 20)],
    ],
  },
}

const SBA_CBC_BLUEPRINTS = Object.fromEntries(
  Object.entries(RAW_BLUEPRINTS).map(([subject, byGrade]) => [
    subject,
    Object.fromEntries(Object.entries(byGrade).map(([g, terms]) => [g, buildBlueprint(subject, terms)])),
  ]),
)

/** Where the printed guidelines disagree with themselves (shown to teachers). */
export const SBA_CBC_SOURCE_NOTES = [
  'English: two task tables are printed; the language-specific one (Reading Aloud, Dictation, …) is used. English totals 100 marks across Grades 4 and 5 (50 each).',
  'Zambian Languages: the schedule table says 100 marks per grade, but the task table sums to 40 (Grade 4) + 60 (Grade 5) = 100 in total. The task table is used.',
  'Science: the task table sums to 90 (Grade 4) + 110 (Grade 5) = 200 in total.',
  'Technology Studies: the marks-per-term table (26 tasks, 100 per grade) is used; the task-count table lists 23.',
]

/* ── Lookups ─────────────────────────────────────────────────────────── */

export function getSbaCbcTaskTypes(subject) {
  return SBA_CBC_CATALOGUE[subject] || []
}

/** Task types a grade's schedule actually has (e.g. no project in Grade 4 Maths). */
export function getSbaCbcTaskTypesForGrade(subject, grade) {
  const bp = getSbaCbcBlueprint(subject, grade)
  if (!bp) return getSbaCbcTaskTypes(subject)
  const inGrade = new Set(bp.columns.map((c) => c.type))
  return getSbaCbcTaskTypes(subject).filter((t) => inGrade.has(t.value))
}

export function getSbaCbcTaskType(subject, value) {
  return getSbaCbcTaskTypes(subject).find((t) => t.value === value) || null
}

/** The official task blueprint for a subject + grade, or null. */
export function getSbaCbcBlueprint(subject, grade) {
  return SBA_CBC_BLUEPRINTS[subject]?.[grade] || null
}

/** Marks available for a task type at a grade (distinct, schedule order). */
export function getSbaCbcMarkOptions(subject, grade, taskType) {
  const bp = getSbaCbcBlueprint(subject, grade)
  if (!bp) return []
  const seen = []
  for (const c of bp.columns) {
    if (c.type === taskType && !seen.includes(c.max)) seen.push(c.max)
  }
  return seen
}

/** The maximum raw SBA mark for one grade (the conversion divisor). */
export function getSbaCbcGradeTotal(subject, grade) {
  return getSbaCbcBlueprint(subject, grade)?.total || 0
}

/** The maximum raw SBA mark across Grades 4 + 5 (200 for most subjects). */
export function getSbaCbcCombinedTotal(subject) {
  return SBA_CBC_GRADES.reduce((sum, g) => sum + getSbaCbcGradeTotal(subject, g.value), 0)
}

/* ── Mark conversion ─────────────────────────────────────────────────── */

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/**
 * Weighted score for a task marked with a raw rubric/guide:
 *   (raw obtained ÷ rubric total) × computed marks for the task
 * e.g. 15/20 on the oral-presentation rubric, task worth 10 → 7.5 (guidelines
 * ch. 3, note 1). Result is capped at the task's computed marks.
 */
export function weightTaskScore(rawObtained, rubricTotal, taskMarks) {
  const o = num(rawObtained)
  const r = num(rubricTotal)
  const t = num(taskMarks)
  if (r <= 0 || t <= 0) return 0
  return Math.round(Math.max(0, Math.min(t, (o / r) * t)) * 100) / 100
}

/**
 * Convert raw SBA marks to the 30% share of the final mark.
 * `obtained / total × 30`, clamped to 0–30, to 2 d.p.
 */
export function convertSbaCbcMark(obtained, total) {
  const o = num(obtained)
  const t = num(total)
  if (t <= 0) return 0
  const v = Math.max(0, Math.min(SBA_CBC_WEIGHT, (o / t) * SBA_CBC_WEIGHT))
  return Math.round(v * 100) / 100
}

/**
 * Combined Grade 4 + Grade 5 result for a subject: the raw total submitted to
 * ECZ (sum of the two grades' task marks) and its 30% weighted value.
 */
export function combineSbaCbcMarks(subject, { g4 = 0, g5 = 0 } = {}) {
  const raw = num(g4) + num(g5)
  const max = getSbaCbcCombinedTotal(subject)
  return { raw, max, weighted: convertSbaCbcMark(raw, max) }
}
