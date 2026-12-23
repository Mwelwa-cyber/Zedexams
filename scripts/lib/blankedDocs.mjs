/**
 * Which quizzes and classes were blanked by one-field saves.
 *
 * Until patchSchema (src/shared/schemas/patchSchema.js), saving one field of a
 * quiz, class or learner also wrote the schema's default into every field that
 * was left out: publishing a quiz set `passages: []` and `questionCount: 0`,
 * archiving a class set `school: null` and `learnerCount: 0`.
 *
 * An empty field alone proves nothing, because many were never filled in. So
 * each rule here needs a contradiction: a quiz that says it has no questions
 * while its questions exist, or a question that belongs to a passage the quiz
 * no longer has. What cannot be proven is reported as "possible", never as
 * blanked.
 *
 * Pure: no Firestore. scripts/report-blanked-documents.mjs does the reading.
 */
import { normalizeLearnerStatus } from '../../src/utils/learnerStatus.js'

/** What the old update schemas wrote. test-blanked-docs.mjs checks these against the schemas. */
export const QUIZ_BLANKS = Object.freeze({
  term: '', description: '', passages: [], parts: [], passageCount: 0,
  totalMarks: 0, questionCount: 0, isPublished: false, status: 'draft',
})
export const CLASS_BLANKS = Object.freeze({
  term: '', school: null, stream: null, classTeacherName: null,
  classTeacherUid: null, curriculum: null, status: 'active', learnerCount: 0,
})
const CLASS_DETAILS = ['school', 'stream', 'classTeacherName', 'classTeacherUid', 'curriculum']
/** Fields of a learner's row worth asking the teacher for again. */
const LEARNER_DETAILS = ['admissionNumber', 'gender', 'dateOfBirth', 'parentPhone', 'admissionDate', 'previousSchool']

const isEmptyList = (v) => Array.isArray(v) && v.length === 0
const distinct = (rows, key) => new Set(rows.map((r) => r?.[key]).filter(Boolean)).size
const marksOf = (q) => (Number.isFinite(q?.marks) && q.marks > 0 ? q.marks : 1)

/** Does this quiz need its questions read? Everything else is certainly not blanked. */
export function quizNeedsQuestions(quiz) {
  return quiz?.questionCount === 0 || isEmptyList(quiz?.passages) || isEmptyList(quiz?.parts)
}

/**
 * @returns null when nothing is wrong, else
 *   { level: 'content' | 'counts', lostPassages, lostParts, questionCount,
 *     totalMarks, empty, draft }
 *   'content': passages or Parts are gone; only a backup has them.
 *   'counts':  the totals are wrong; the questions still give the right ones.
 */
export function judgeQuiz(quiz, questions) {
  const lostPassages = isEmptyList(quiz.passages) ? distinct(questions, 'passageId') : 0
  const lostParts = isEmptyList(quiz.parts) ? distinct(questions, 'partId') : 0
  const countReset = quiz.questionCount === 0 && questions.length > 0
  if (!lostPassages && !lostParts && !countReset) return null
  return {
    level: lostPassages || lostParts ? 'content' : 'counts',
    lostPassages,
    lostParts,
    countReset,
    questionCount: questions.length,
    totalMarks: questions.reduce((sum, q) => sum + marksOf(q), 0),
    empty: ['term', 'description'].filter((f) => quiz[f] === ''),
    draft: quiz.isPublished === false && quiz.status === 'draft',
  }
}

/**
 * A learner's row that was reset. Rows are always created with an order of 1
 * or more and a learnerId, and only the bug writes 0 and null over both.
 */
export function isResetLearner(row) {
  return row?.order === 0 && row?.learnerId === null
}

/**
 * @returns null when nothing is wrong, else
 *   { level: 'blanked' | 'learners' | 'possible' | 'counts', ... }
 *   'blanked':  the class details are gone.
 *   'learners': the class is fine but some learners' rows were reset.
 *   'possible': every detail is empty, with nothing to prove it was ever filled.
 *   'counts':   only the learner count is wrong; the class list gives the right one.
 */
export function judgeClass(reg, roster) {
  const active = roster.filter((r) => normalizeLearnerStatus(r?.status) === 'active').length
  const reset = roster.filter(isResetLearner)
  const countReset = reg.learnerCount === 0 && active > 0
  const detailsGone = CLASS_DETAILS.every((f) => reg[f] === null)
  if (!countReset && !reset.length && !detailsGone) return null

  const missing = {}
  for (const f of LEARNER_DETAILS) {
    const n = reset.filter((r) => r[f] === null).length
    if (n) missing[f] = n
  }
  let level = 'counts'
  if (detailsGone && countReset) level = 'blanked'
  else if (reset.length) level = 'learners'
  else if (detailsGone) level = 'possible'
  return {
    level,
    countReset,
    detailsGone,
    learners: roster.length,
    learnerCount: active,
    resetLearners: reset.length,
    missing,
  }
}

const cell = (v) => {
  let s = v == null ? '' : String(v)
  // A title starting with = + - @ would run as a formula in Excel.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv(rows) {
  const head = ['type', 'result', 'id', 'name', 'grade', 'owner', 'created', 'lastWritten', 'whatWasLost']
  return `${[head, ...rows.map((r) => head.map((k) => r[k]))].map((r) => r.map(cell).join(',')).join('\n')}\n`
}
