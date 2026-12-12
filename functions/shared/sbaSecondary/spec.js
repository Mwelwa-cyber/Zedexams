/**
 * Secondary School Based Assessment (SBA) — the ECZ specification, as data.
 *
 * Source: "Assessment Schemes for the Examination for Certificate of Secondary
 * Education Ordinary Level (ECSEOL)", Examinations Council of Zambia, 2026 —
 * the language-subjects chapters (English Language, Literature in English,
 * French, Chinese, Zambian Languages, Literature in Zambian Languages). Each
 * chapter's "Test Design", "Structure", "Types of Tasks" and "Notes and
 * Guidelines" sections are what is encoded here.
 *
 * ── Why this lives in `functions/shared/` ────────────────────────────────
 *
 * The studio (browser) and the generator (Cloud Function) must agree on how
 * many tasks a form has, what each is worth and which marking style a task
 * type carries — a task the studio offers and the server refuses is a paid
 * generation lost. One copy, imported by both: the browser by relative path,
 * the function with `await import(...)` inside the handler. Same contract as
 * the other packages in this directory: plain ESM, no React / DOM / Firebase /
 * `src/` imports (guarded by spec.test.js).
 *
 * ── What the scheme does NOT say, and this file does not invent ──────────
 *
 * The scheme fixes the TOTAL per form (100, or 90 + a 20-mark project for
 * French and Chinese) and the NUMBER of tasks. It does not fix how those marks
 * divide between tasks, nor — for most subjects — which term each task falls
 * in; the scoring rubrics live in a separate ECZ document ("SBA Guidelines for
 * ECSEOL — Literature and Languages") that this package was not given. So:
 *   • `termsStated: false` marks a spread the scheme leaves to the teacher;
 *   • per-task marks default to an even split and are always editable;
 *   • `suggested` task rotations are suggestions, never requirements;
 *   • every generated rubric is a draft the teacher checks against the
 *     Guidelines — the studio says so.
 */

/* ── Forms, terms, cognitive levels ──────────────────────────────────── */

export const SEC_FORMS = [
  { value: 'F2', label: 'Form 2' },
  { value: 'F3', label: 'Form 3' },
]

export const SEC_FORM_VALUES = SEC_FORMS.map((f) => f.value)

export const SEC_TERMS = ['Term 1', 'Term 2', 'Term 3']

/** The REVISED Bloom's Taxonomy the secondary schemes use (not the primary
 *  Knowledge…Evaluation set in src/config/sba.js). */
export const SEC_BLOOM_LEVELS = [
  'Remembering', 'Understanding', 'Applying', 'Analysing', 'Evaluating', 'Creating',
]

/* ── How a task is marked ────────────────────────────────────────────── */
//
// A subset of the marking styles the SBA task schema already validates, so a
// secondary task renders and exports through the same views as a primary one.

export const SEC_MARKING = {
  ANSWER_KEY: 'answer_key',
  ORAL_OBSERVATION: 'oral_observation',
  CRITERIA_RUBRIC: 'criteria_rubric',
  PROJECT_RUBRIC: 'project_rubric',
}

const M = SEC_MARKING

/* ── Task types ──────────────────────────────────────────────────────── */
//
// `mode`: oral (performed/spoken — no written answers), written, project.
// Every type below is one the scheme names for at least one subject; the
// subject lists further down decide which a subject offers.

export const SEC_TASK_TYPES = {
  // Listening & speaking
  listening_comprehension: { label: 'Listening comprehension', mode: 'written', marking: M.ANSWER_KEY },
  role_play: { label: 'Role play', mode: 'oral', marking: M.ORAL_OBSERVATION },
  debate: { label: 'Debate', mode: 'oral', marking: M.ORAL_OBSERVATION },
  group_discussion: { label: 'Group discussion', mode: 'oral', marking: M.ORAL_OBSERVATION },
  what_would_you_say: { label: 'What would you say? (situational response)', mode: 'oral', marking: M.ORAL_OBSERVATION },
  short_presentation: { label: 'Short oral presentation', mode: 'oral', marking: M.ORAL_OBSERVATION },
  oral_interview: { label: 'Oral interview', mode: 'oral', marking: M.ORAL_OBSERVATION },
  speech: { label: 'Speech', mode: 'oral', marking: M.ORAL_OBSERVATION },
  dialogue: { label: 'Dialogue', mode: 'oral', marking: M.ORAL_OBSERVATION },
  storytelling: { label: 'Storytelling', mode: 'oral', marking: M.ORAL_OBSERVATION },
  reading_aloud: { label: 'Reading fluency / reading aloud', mode: 'oral', marking: M.ORAL_OBSERVATION },
  // Reading & writing
  reading_comprehension: { label: 'Reading comprehension', mode: 'written', marking: M.ANSWER_KEY },
  summary_writing: { label: 'Summary writing', mode: 'written', marking: M.ANSWER_KEY },
  language_structure: { label: 'Language structure', mode: 'written', marking: M.ANSWER_KEY },
  dictation: { label: 'Dictation', mode: 'written', marking: M.ANSWER_KEY },
  translation: { label: 'Translation', mode: 'written', marking: M.ANSWER_KEY },
  composition: { label: 'Composition writing', mode: 'written', marking: M.CRITERIA_RUBRIC },
  // Generic school work
  class_test: { label: 'Class test', mode: 'written', marking: M.ANSWER_KEY },
  quiz: { label: 'Quiz', mode: 'written', marking: M.ANSWER_KEY },
  assignment: { label: 'Individual assignment', mode: 'written', marking: M.ANSWER_KEY },
  group_assignment: { label: 'Group assignment', mode: 'written', marking: M.CRITERIA_RUBRIC },
  // Literature in English
  literary_terms_task: { label: 'Literary terms, devices & Zambian literature history', mode: 'written', marking: M.ANSWER_KEY },
  composing_task: { label: 'Composing (poem, story or play)', mode: 'written', marking: M.CRITERIA_RUBRIC },
  recitation: { label: 'Reciting', mode: 'oral', marking: M.ORAL_OBSERVATION },
  retelling: { label: 'Retelling', mode: 'oral', marking: M.ORAL_OBSERVATION },
  performance: { label: 'Performing / acting', mode: 'oral', marking: M.ORAL_OBSERVATION },
  poetry_analysis: { label: 'Poetry analysis', mode: 'written', marking: M.ANSWER_KEY },
  drama_analysis: { label: 'Drama analysis', mode: 'written', marking: M.ANSWER_KEY },
  prose_essay: { label: 'Prose essay', mode: 'written', marking: M.CRITERIA_RUBRIC },
  // Literature in Zambian Languages
  oral_narrative: { label: 'Oral narrative (create and share)', mode: 'oral', marking: M.ORAL_OBSERVATION },
  compose_story: { label: 'Compose a story', mode: 'written', marking: M.CRITERIA_RUBRIC },
  analyse_story: { label: 'Analyse a story', mode: 'written', marking: M.ANSWER_KEY },
  compose_poem: { label: 'Compose a poem', mode: 'written', marking: M.CRITERIA_RUBRIC },
  present_poem: { label: 'Present a poem', mode: 'oral', marking: M.ORAL_OBSERVATION },
  analyse_poem: { label: 'Analyse a poem', mode: 'written', marking: M.ANSWER_KEY },
  pitch_presentation: { label: 'Pitch presentation', mode: 'oral', marking: M.ORAL_OBSERVATION },
  drama_script: { label: 'Write a drama script', mode: 'written', marking: M.CRITERIA_RUBRIC },
  stage_drama: { label: 'Produce and stage a drama', mode: 'oral', marking: M.ORAL_OBSERVATION },
  adjudicate_play: { label: 'Act, direct and adjudicate a play', mode: 'oral', marking: M.CRITERIA_RUBRIC },
  cross_cutting_task: { label: 'Address a cross-cutting issue through literature', mode: 'written', marking: M.CRITERIA_RUBRIC },
  // Any subject
  project: { label: 'Project', mode: 'project', marking: M.PROJECT_RUBRIC },
}

export function getSecondaryTaskType(value) {
  const t = SEC_TASK_TYPES[value]
  return t ? { value, ...t } : null
}

/* ── Subjects ────────────────────────────────────────────────────────── */
//
// `eocs`            the Elements of Construct, verbatim titles from the scheme.
// `taskTypes`       [{ type, eoc }] — the types the subject offers, each with
//                   the EoC it most naturally assesses (a default; the teacher
//                   can pick another).
// `forms[F].terms`  tasks per term, or null when the scheme does not say.
// `forms[F].suggested`  a task-type rotation, one entry per task, in order.
// `project`         a project that sits OUTSIDE the per-form task budget
//                   (French and Chinese: one 20-mark project over Forms 2–3).
// `mcq`             'avoid' | 'allowed' — the scheme's rule for SBA items.
// `notes`           statements from the scheme's own Notes and Guidelines.
// `discrepancies`   places the scheme disagrees with itself, shown to the
//                   teacher rather than silently resolved.

const t = (type, eoc) => ({ type, eoc })

const FRENCH_CHINESE_EOCS = [
  { id: 'EoC1', title: 'Reads, interprets, summarises and translates continuous and non-continuous texts', skill: 'Reading' },
  { id: 'EoC2', title: 'Demonstrates mastery of written language conventions and transformations', skill: 'Writing' },
  { id: 'EoC3', title: 'Understands and interprets spoken information', skill: 'Listening' },
  { id: 'EoC4', title: 'Produces ideas, thoughts and opinions through spoken language', skill: 'Speaking' },
]

const FRENCH_CHINESE_TASKS = [
  t('reading_comprehension', 'EoC1'),
  t('translation', 'EoC1'),
  t('language_structure', 'EoC2'),
  t('composition', 'EoC2'),
  t('listening_comprehension', 'EoC3'),
  t('short_presentation', 'EoC4'),
  t('role_play', 'EoC4'),
  t('dialogue', 'EoC4'),
  t('class_test', 'EoC1'),
  t('quiz', 'EoC2'),
  t('assignment', 'EoC2'),
]

const FRENCH_CHINESE_FORMS = {
  F2: {
    tasks: 5, marks: 90, terms: null, termsStated: false,
    suggested: ['reading_comprehension', 'language_structure', 'listening_comprehension', 'short_presentation', 'class_test'],
  },
  F3: {
    tasks: 5, marks: 90, terms: null, termsStated: false,
    suggested: ['translation', 'composition', 'listening_comprehension', 'role_play', 'class_test'],
  },
}

const FRENCH_CHINESE_PROJECT = {
  label: 'Two-year project (Forms 2–3)',
  marks: 20,
  years: 'Form 2 – Form 3',
}

const ZAMBIAN_EOCS = [
  { id: 'EoC1', title: 'Demonstrates mastery of written language conventions', skill: 'Writing' },
  { id: 'EoC2', title: 'Interprets, summarises and translates continuous and non-continuous texts', skill: 'Reading' },
  { id: 'EoC3', title: 'Interprets and understands spoken information', skill: 'Listening' },
  { id: 'EoC4', title: 'Expresses ideas, thoughts and opinions through spoken language', skill: 'Speaking' },
]

export const SEC_SUBJECTS = [
  {
    value: 'english',
    label: 'English Language',
    code: '1021',
    language: 'English',
    sbaWeight: 30,
    examWeight: 70,
    mcq: 'avoid',
    eocs: [
      { id: 'EoC1', title: 'Interprets and understands spoken information', skill: 'Listening' },
      { id: 'EoC2', title: 'Produces ideas, thoughts and opinions through spoken language', skill: 'Speaking' },
      { id: 'EoC3', title: 'Reads, interprets and summarises continuous and non-continuous texts', skill: 'Reading' },
      { id: 'EoC4', title: 'Demonstrates mastery of written language conventions', skill: 'Writing' },
    ],
    taskTypes: [
      t('listening_comprehension', 'EoC1'),
      t('role_play', 'EoC2'),
      t('debate', 'EoC2'),
      t('group_discussion', 'EoC2'),
      t('what_would_you_say', 'EoC2'),
      t('reading_comprehension', 'EoC3'),
      t('summary_writing', 'EoC3'),
      t('language_structure', 'EoC4'),
      t('composition', 'EoC4'),
      t('class_test', 'EoC4'),
      t('assignment', 'EoC4'),
      t('group_assignment', 'EoC3'),
      t('project', 'EoC3'),
    ],
    forms: {
      F2: {
        tasks: 6, marks: 100, terms: [2, 2, 2], termsStated: false,
        suggested: ['listening_comprehension', 'language_structure', 'role_play', 'reading_comprehension', 'composition', 'debate'],
      },
      F3: {
        tasks: 6, marks: 100, terms: [2, 2, 2], termsStated: false,
        suggested: ['listening_comprehension', 'composition', 'group_discussion', 'summary_writing', 'debate', 'language_structure'],
      },
    },
    project: null,
    notes: [
      'Listening and Speaking (EoC 1 and 2) are assessed ONLY through SBA — the Final Examination tests Reading and Writing.',
      'SBA tasks use actual language in role plays, debates, "what would you say" situations, group discussions, class tests and individual and group assignments.',
      'British English throughout; American spelling is acceptable only if used consistently.',
    ],
    discrepancies: [],
  },
  {
    value: 'literature_english',
    label: 'Literature in English',
    code: '1025',
    language: 'English',
    sbaWeight: 30,
    examWeight: 70,
    mcq: 'avoid',
    eocs: [
      { id: 'EoC1', title: 'Acquires literary skills and uses them in everyday life', skill: 'Literary skills' },
      { id: 'EoC2', title: 'Analyses and applies the elements of the literary genre of poetry', skill: 'Poetry' },
      { id: 'EoC3', title: 'Analyses and applies the elements of the literary genre of drama', skill: 'Drama' },
      { id: 'EoC4', title: 'Analyses and applies elements of the literary genre of prose', skill: 'Prose' },
    ],
    taskTypes: [
      t('literary_terms_task', 'EoC1'),
      t('composing_task', 'EoC1'),
      t('recitation', 'EoC1'),
      t('retelling', 'EoC1'),
      t('poetry_analysis', 'EoC2'),
      t('drama_analysis', 'EoC3'),
      t('performance', 'EoC3'),
      t('prose_essay', 'EoC4'),
      t('class_test', 'EoC4'),
      t('assignment', 'EoC4'),
      t('project', 'EoC1'),
    ],
    forms: {
      F2: {
        tasks: 8, marks: 100, terms: [3, 3, 2], termsStated: true,
        suggested: ['literary_terms_task', 'recitation', 'poetry_analysis', 'composing_task', 'drama_analysis', 'performance', 'prose_essay', 'class_test'],
      },
      F3: {
        tasks: 7, marks: 100, terms: [3, 3, 1], termsStated: true,
        suggested: ['literary_terms_task', 'poetry_analysis', 'drama_analysis', 'composing_task', 'prose_essay', 'performance', 'prose_essay'],
      },
    },
    project: null,
    notes: [
      'Eight tasks in Form 2 and seven in Form 3: the first six are done in Terms 1–2 of each form; Term 3 carries two tasks in Form 2 and one in Form 3.',
      'All SBA tasks are semi-structured and subjective, and must engage learners in varied activities.',
      'Literary skills the Final Examination cannot assess — acting, composing and reciting — are assessed at school as SBA.',
    ],
    discrepancies: [],
  },
  {
    value: 'french',
    label: 'French Language',
    code: '1120',
    language: 'French',
    sbaWeight: 40,
    examWeight: 60,
    mcq: 'allowed',
    eocs: FRENCH_CHINESE_EOCS,
    taskTypes: FRENCH_CHINESE_TASKS,
    forms: FRENCH_CHINESE_FORMS,
    project: FRENCH_CHINESE_PROJECT,
    notes: [
      'SBA tasks draw on all four EoCs and include classwork, homework, assignments, oral presentations and projects.',
      'Multiple-choice, true/false, matching, short-response, essay and short-answer items are all permitted in SBA.',
      'Standard French is used in responses.',
    ],
    discrepancies: [],
  },
  {
    value: 'chinese',
    label: 'Chinese Language',
    code: '1125',
    language: 'Chinese (Mandarin)',
    sbaWeight: 40,
    examWeight: 60,
    mcq: 'allowed',
    eocs: FRENCH_CHINESE_EOCS,
    taskTypes: FRENCH_CHINESE_TASKS,
    forms: FRENCH_CHINESE_FORMS,
    project: FRENCH_CHINESE_PROJECT,
    notes: [
      'SBA tasks draw on all four EoCs and include classwork, homework, assignments, oral presentations and projects.',
      'Multiple-choice, true/false, matching, short-response, essay and short-answer items are all permitted in SBA.',
      'Writing tasks require Chinese characters written correctly.',
    ],
    discrepancies: [],
  },
  {
    value: 'zambian_languages',
    label: 'Zambian Languages',
    code: '1211–1217',
    language: '',
    sbaWeight: 30,
    examWeight: 70,
    mcq: 'avoid',
    variants: [
      { value: 'lunda', label: 'Lunda', code: '1211', language: 'Lunda' },
      { value: 'luvale', label: 'Luvale', code: '1212', language: 'Luvale' },
      { value: 'kiikaonde', label: 'Kiikaonde', code: '1213', language: 'Kiikaonde (Kaonde)' },
      { value: 'icibemba', label: 'Icibemba', code: '1214', language: 'Icibemba (Bemba)' },
      { value: 'chitonga', label: 'Chitonga', code: '1215', language: 'Chitonga (Tonga)' },
      { value: 'cinyanja', label: 'Cinyanja', code: '1216', language: 'Cinyanja (Nyanja)' },
      { value: 'silozi', label: 'Silozi', code: '1217', language: 'Silozi (Lozi)' },
    ],
    eocs: ZAMBIAN_EOCS,
    taskTypes: [
      t('language_structure', 'EoC1'),
      t('composition', 'EoC1'),
      t('dictation', 'EoC1'),
      t('reading_comprehension', 'EoC2'),
      t('summary_writing', 'EoC2'),
      t('translation', 'EoC2'),
      t('listening_comprehension', 'EoC3'),
      t('speech', 'EoC4'),
      t('role_play', 'EoC4'),
      t('group_discussion', 'EoC4'),
      t('short_presentation', 'EoC4'),
      t('oral_interview', 'EoC4'),
      t('debate', 'EoC4'),
      t('dialogue', 'EoC4'),
      t('storytelling', 'EoC4'),
      t('reading_aloud', 'EoC4'),
      t('class_test', 'EoC1'),
      t('quiz', 'EoC1'),
      t('project', 'EoC1'),
    ],
    forms: {
      F2: {
        tasks: 6, marks: 100, terms: [2, 2, 2], termsStated: true,
        suggested: ['language_structure', 'reading_comprehension', 'listening_comprehension', 'speech', 'composition', 'translation'],
      },
      F3: {
        tasks: 9, marks: 100, terms: [3, 3, 3], termsStated: true,
        suggested: ['language_structure', 'listening_comprehension', 'project', 'summary_writing', 'role_play', 'project', 'composition', 'translation', 'project'],
      },
    },
    project: null,
    notes: [
      'Fifteen tasks count for ECZ: six in Form 2 (two per term) and nine in Form 3 (three per term), 100 marks each year. A teacher may set more than fifteen tasks, but only fifteen results are submitted.',
      'Form 3 learners do one project in their target Zambian language, run across Terms 1–3 and assessed progressively; the final mark is compiled at the end of Term 3.',
      'Multiple-choice items should be avoided at secondary level — learners should show the depth of their understanding.',
      'Every task is scenario-based, depicting a real-life situation.',
      'Any task assessed in the Final Examination may also be assessed in SBA. Form 1 topics are assessed in Form 2.',
    ],
    discrepancies: [
      'The scheme says the Form 3 project runs across three terms but not how many of the nine tasks it counts as. The plan below treats it as one project stage per term (three of the nine) — change the slots if your SBA Guidelines say otherwise.',
    ],
  },
  {
    value: 'literature_zambian_languages',
    label: 'Literature in Zambian Languages',
    code: '1321–1327',
    language: '',
    sbaWeight: 40,
    examWeight: 60,
    mcq: 'avoid',
    variants: [
      { value: 'lunda', label: 'Lunda', code: '1321', language: 'Lunda' },
      { value: 'luvale', label: 'Luvale', code: '1322', language: 'Luvale' },
      { value: 'kiikaonde', label: 'Kiikaonde', code: '1323', language: 'Kiikaonde (Kaonde)' },
      { value: 'icibemba', label: 'Icibemba', code: '1324', language: 'Icibemba (Bemba)' },
      { value: 'chitonga', label: 'Chitonga', code: '1325', language: 'Chitonga (Tonga)' },
      { value: 'cinyanja', label: 'Cinyanja', code: '1326', language: 'Cinyanja (Nyanja)' },
      { value: 'silozi', label: 'Silozi', code: '1327', language: 'Silozi (Lozi)' },
    ],
    eocs: [
      { id: 'EoC1', title: 'Demonstrates understanding of types and functions of literature and literary skills, and uses them to educate, entertain, preserve culture and create entrepreneurial opportunities', skill: 'Literary skills' },
      { id: 'EoC2', title: 'Analyses or composes various types of poetry', skill: 'Poetry' },
      { id: 'EoC3', title: 'Analyses and composes prose', skill: 'Prose' },
      { id: 'EoC4', title: 'Analyses and composes various types of drama', skill: 'Drama' },
    ],
    taskTypes: [
      t('oral_narrative', 'EoC3'),
      t('compose_story', 'EoC3'),
      t('analyse_story', 'EoC3'),
      t('compose_poem', 'EoC2'),
      t('present_poem', 'EoC2'),
      t('analyse_poem', 'EoC2'),
      t('pitch_presentation', 'EoC1'),
      t('cross_cutting_task', 'EoC1'),
      t('drama_script', 'EoC4'),
      t('stage_drama', 'EoC4'),
      t('adjudicate_play', 'EoC4'),
      t('class_test', 'EoC1'),
      t('project', 'EoC1'),
    ],
    forms: {
      F2: {
        tasks: 6, marks: 100, terms: [2, 2, 2], termsStated: false,
        focus: 'Poetry and story (oral and written)',
        suggested: ['oral_narrative', 'compose_story', 'analyse_story', 'present_poem', 'compose_poem', 'analyse_poem'],
      },
      F3: {
        tasks: 6, marks: 100, terms: [2, 2, 2], termsStated: false,
        focus: 'Prose and drama',
        suggested: ['analyse_story', 'pitch_presentation', 'drama_script', 'stage_drama', 'cross_cutting_task', 'project'],
      },
    },
    project: null,
    notes: [
      'Form 2 focuses on poetry and story (oral and written); Form 3 on prose and drama.',
      'The Form 3 project is spread across three terms. For prose and poetry projects the group may not exceed five learners; a drama project depends on the cast.',
      'SBA tasks and tests incorporate all syllabus content, including key terms, terminologies, figures of speech and literary devices.',
      'Tasks are semi-structured or open-ended and require learner-produced text, speech or performance.',
    ],
    discrepancies: [
      'The scheme\'s summary table lists 15 SBA tasks at 30%, but this subject\'s own chapter sets 12 tasks (six per form) at 40:60. This plan follows the chapter; confirm against your SBA Guidelines.',
    ],
  },
]

export const SEC_SUBJECT_VALUES = SEC_SUBJECTS.map((s) => s.value)

export function getSecondarySubject(value) {
  return SEC_SUBJECTS.find((s) => s.value === value) || null
}

export function getSecondaryVariants(subject) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  return (s && s.variants) || []
}

export function getSecondaryForm(value) {
  return SEC_FORMS.find((f) => f.value === value) || null
}

/** The language a task is written in. `variant` is only read for the two
 *  Zambian-language subjects; returns '' when a variant is still needed. */
export function secondaryLanguageFor(subject, variant) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  if (!s) return ''
  if (s.variants) {
    const v = s.variants.find((x) => x.value === variant)
    return v ? v.language : ''
  }
  return s.language
}

/** The ECZ subject code — the variant's own when the subject has variants. */
export function secondaryCodeFor(subject, variant) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  if (!s) return ''
  if (s.variants) {
    const v = s.variants.find((x) => x.value === variant)
    return v ? v.code : s.code
  }
  return s.code
}

/** Task types a subject offers, enriched with label, mode, marking and the
 *  default EoC. Order is the subject's own. */
export function secondaryTaskTypesFor(subject) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  if (!s) return []
  return s.taskTypes
    .map(({ type, eoc }) => {
      const base = getSecondaryTaskType(type)
      return base ? { ...base, eoc } : null
    })
    .filter(Boolean)
}

export function resolveSecondaryTaskType(subject, type) {
  return secondaryTaskTypesFor(subject).find((x) => x.value === type) || null
}

/* ── The per-form blueprint ──────────────────────────────────────────── */

/** Split `total` marks over `n` tasks as evenly as whole numbers allow, the
 *  remainder going to the earliest tasks: 100 over 6 → 17,17,17,17,16,16. */
export function evenMarkSplit(total, n) {
  const count = Math.max(0, Math.floor(n))
  if (count === 0) return []
  const base = Math.floor(total / count)
  const extra = total - base * count
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0))
}

/** Which term each task falls in, given tasks-per-term. When the scheme does
 *  not state a spread, `termsStated` is false and the spread is a suggestion. */
function termsForSlots(terms, tasks) {
  const spread = Array.isArray(terms) ? terms : evenMarkSplit(tasks, SEC_TERMS.length)
  const out = []
  spread.forEach((n, i) => { for (let k = 0; k < n; k += 1) out.push(SEC_TERMS[i]) })
  while (out.length < tasks) out.push(SEC_TERMS[SEC_TERMS.length - 1])
  return out.slice(0, tasks)
}

/**
 * The plan for one subject and form: one column per task, with a stable key, a
 * term, a suggested task type + EoC and a default mark. `total` is what the
 * columns must add up to (the scheme's figure for the form).
 */
export function buildSecondaryBlueprint(subject, form) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  const f = s && s.forms ? s.forms[form] : null
  if (!s || !f) return null
  const marks = evenMarkSplit(f.marks, f.tasks)
  const terms = termsForSlots(f.terms, f.tasks)
  const eocByType = Object.fromEntries(s.taskTypes.map((x) => [x.type, x.eoc]))
  const columns = Array.from({ length: f.tasks }, (_, i) => {
    const type = f.suggested[i] || s.taskTypes[i % s.taskTypes.length].type
    return {
      key: `${form}-${i + 1}`,
      number: i + 1,
      term: terms[i],
      type,
      eoc: eocByType[type] || s.eocs[0].id,
      marks: marks[i],
    }
  })
  return {
    subject: s.value,
    form,
    total: f.marks,
    taskCount: f.tasks,
    termsStated: f.termsStated,
    focus: f.focus || '',
    columns,
    project: s.project || null,
    sbaWeight: s.sbaWeight,
    examWeight: s.examWeight,
  }
}

/**
 * Does the teacher's per-task marks add up to the form's total? `marksByKey`
 * overrides the blueprint defaults for any column it names.
 *
 * Over/under are reported as numbers rather than a boolean, because "you are
 * 4 marks short" is the sentence a teacher can act on.
 */
export function checkMarkBudget(blueprint, marksByKey = {}) {
  if (!blueprint) return { sum: 0, total: 0, diff: 0, status: 'exact' }
  const sum = blueprint.columns.reduce((acc, c) => {
    const v = Number(marksByKey[c.key])
    return acc + (Number.isFinite(v) && v >= 0 ? Math.round(v) : c.marks)
  }, 0)
  const diff = sum - blueprint.total
  return { sum, total: blueprint.total, diff, status: diff === 0 ? 'exact' : diff > 0 ? 'over' : 'under' }
}

/** Which of the subject's EoCs a set of planned tasks touches. Coverage is an
 *  advisory: the scheme asks SBA to draw on every EoC across the two years, not
 *  within each form. */
export function eocCoverage(subject, taskEocs = []) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  if (!s) return { covered: [], missing: [] }
  const seen = new Set(taskEocs)
  return {
    covered: s.eocs.filter((e) => seen.has(e.id)).map((e) => e.id),
    missing: s.eocs.filter((e) => !seen.has(e.id)).map((e) => e.id),
  }
}

/** "30:70" — the SBA : Final Examination weighting, as the scheme prints it. */
export function secondaryWeightingLabel(subject) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  return s ? `${s.sbaWeight}:${s.examWeight}` : ''
}

/** The marks ECZ receives for a subject across Forms 2 and 3, project included. */
export function secondaryYearsTotal(subject) {
  const s = typeof subject === 'string' ? getSecondarySubject(subject) : subject
  if (!s) return 0
  const forms = Object.values(s.forms).reduce((acc, f) => acc + f.marks, 0)
  return forms + (s.project ? s.project.marks : 0)
}

/* ── Request resolution (the one gate both ends run) ─────────────────── */

export const SEC_MIN_TASK_MARKS = 1
export const SEC_MAX_TASK_MARKS = 60

/**
 * Resolve a raw studio request into the values the generator prompts from, or
 * the reasons it cannot. Pure: the browser runs it before enabling Generate and
 * the Cloud Function runs it again before reserving a generation.
 *
 * Returns `{ ok, errors, value }`; `value` is only meaningful when `ok`.
 */
export function resolveSecondaryRequest(raw = {}) {
  const errors = []
  const subject = getSecondarySubject(raw.subject)
  if (!subject) errors.push('Choose one of the language subjects.')

  const form = getSecondaryForm(raw.form)
  if (!form) errors.push('Secondary SBA is set in Form 2 and Form 3.')

  let variant = ''
  if (subject && subject.variants) {
    const v = subject.variants.find((x) => x.value === raw.variant)
    if (v) variant = v.value
    else errors.push('Choose the Zambian language.')
  }

  const taskType = subject ? resolveSecondaryTaskType(subject, raw.taskType) : null
  if (subject && !taskType) errors.push('That task type is not one of this subject\'s SBA tasks.')

  let eoc = ''
  if (subject) {
    const wanted = typeof raw.eoc === 'string' ? raw.eoc : ''
    if (wanted && subject.eocs.some((e) => e.id === wanted)) eoc = wanted
    else if (taskType) eoc = taskType.eoc
  }

  const marksNum = Number(raw.marks)
  const marks = Number.isFinite(marksNum) ? Math.round(marksNum) : 0
  if (marks < SEC_MIN_TASK_MARKS || marks > SEC_MAX_TASK_MARKS) {
    errors.push(`A task carries between ${SEC_MIN_TASK_MARKS} and ${SEC_MAX_TASK_MARKS} marks.`)
  }

  const term = SEC_TERMS.includes(raw.term) ? raw.term : ''
  const bloomLevels = Array.isArray(raw.bloomLevels)
    ? raw.bloomLevels.filter((b) => SEC_BLOOM_LEVELS.includes(b)).slice(0, 3)
    : []

  const value = errors.length === 0 ? {
    subject: subject.value,
    subjectLabel: subject.label,
    variant,
    form: form.value,
    formLabel: form.label,
    taskType: taskType.value,
    taskTypeLabel: taskType.label,
    mode: taskType.mode,
    marking: taskType.marking,
    eoc,
    eocTitle: (subject.eocs.find((e) => e.id === eoc) || {}).title || '',
    term,
    marks,
    bloomLevels,
    language: secondaryLanguageFor(subject, variant),
    code: secondaryCodeFor(subject, variant),
    mcq: subject.mcq,
  } : null

  return { ok: errors.length === 0, errors, value }
}
