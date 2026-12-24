/**
 * How the admin Content Library (/admin/content) classifies a quiz.
 *
 * The publish and unpublish rules are NOT written here. They live once, in
 * `utils/quizClassification.js`, which the Quiz Editor and Create quiz use
 * too. This module only adds the fields a Content Library write carries beside
 * them (`isPublished`, `status`) and the library's own views of a quiz: its
 * type pill, the type filter, the "needs classification" banner and the
 * Practice / Exam-only classify action.
 *
 * Why it exists. The Content Library used to keep its own copy of the rule:
 * Publish wrote `quizType: long ? null : 'practice'` and Unpublish wrote
 * `quizType: null`. A past paper's quiz carries `quizType: 'past_paper'` (set
 * by the Past Paper Studio), and that type is the only thing that tells a
 * paper attempt from any other quiz in a learner's results. Both writes wiped
 * it, so a paper's quiz published from here came back as an ordinary practice
 * or exam-only quiz. The Quiz Editor had the same bug and was fixed first.
 *
 * Pure — no React, no Firebase — so the plain-node test imports it directly.
 */
import {
  classifyOnPublish,
  classifyOnUnpublish,
  isExamOnly,
  PAST_PAPER_QUIZ_TYPE,
} from '../../../utils/quizClassification.js'

/** True for a quiz the Past Paper Studio made for a paper. */
export function isPastPaperQuiz(quiz) {
  return quiz?.quizType === PAST_PAPER_QUIZ_TYPE
}

/** The patch Publish writes. Classification comes from the shared rule. */
export function contentPublishPatch(quiz) {
  return {
    isPublished: true,
    status: 'published',
    ...classifyOnPublish({
      currentQuizType: quiz?.quizType,
      examOnly: quiz?.examOnly,
      questionCount: quiz?.questionCount,
    }),
  }
}

/** The patch Unassign (unpublish) writes. Classification comes from the shared rule. */
export function contentUnpublishPatch(quiz) {
  return {
    isPublished: false,
    status: 'draft',
    ...classifyOnUnpublish({ currentQuizType: quiz?.quizType }),
  }
}

/** The toast shown after Publish, worded for what the patch actually did. */
export function publishToast(patch) {
  if (patch?.quizType === PAST_PAPER_QUIZ_TYPE) return "Published as the past paper's quiz."
  if (patch?.examOnly) return 'Published as exam-only. It is not in the practice list.'
  return 'Published. Learners can practise it now.'
}

/**
 * Exam-only as the library lists it: a long published quiz that is not a
 * Daily Exam and not a past paper's quiz. A past paper's quiz is long too,
 * but it is the paper's quiz, not an exam-only practice quiz.
 */
export function isListedExamOnly(quiz) {
  if (!quiz?.isPublished) return false
  if (quiz.quizType === 'daily_exam' || isPastPaperQuiz(quiz)) return false
  return isExamOnly(quiz)
}

/**
 * A published quiz with no type at all, which no learner list shows. A long
 * quiz already marked exam-only has no type on purpose and is left alone, and
 * so is a quiz that has its type but not the newer `examOnly` flag: learners
 * find it, so there is nothing for an admin to do.
 */
export function needsClassification(quiz) {
  if (!quiz?.isPublished || isPastPaperQuiz(quiz)) return false
  return !quiz.quizType && quiz.examOnly !== true
}

/** The patch "Classify all" writes to one quiz from `needsClassification`. */
export function legacyClassificationPatch(quiz) {
  const long = isExamOnly(quiz)
  const patch = { examOnly: long }
  if (!quiz?.quizType) patch.quizType = long ? null : 'practice'
  return patch
}

/** The patch the Practice / Exam-only classify action writes. */
export function classifyPatch(type) {
  return type === 'practice'
    ? { quizType: 'practice', examOnly: false }
    : { quizType: null, examOnly: true }
}

/**
 * Split a selection for the Practice / Exam-only classify action. A past
 * paper's quiz is skipped, never re-typed: turning it into practice would cut
 * it off from its paper in every learner's results.
 */
export function splitForClassify(quizzes, selectedIds) {
  const ids = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const targets = []
  const skipped = []
  for (const quiz of Array.isArray(quizzes) ? quizzes : []) {
    if (!ids.has(quiz?.id)) continue
    if (isPastPaperQuiz(quiz)) skipped.push(quiz)
    else targets.push(quiz)
  }
  return { targets, skipped }
}

/** The toast shown after the classify action. */
export function classifyToast({ classified, skipped, type }) {
  const label = type === 'practice' ? 'Practice' : 'Exam-only'
  const kept = skipped === 1
    ? "1 past paper's quiz kept its type"
    : `${skipped} past papers' quizzes kept their type`
  if (!classified) return `Nothing changed: ${kept}.`
  const done = `${classified} marked as ${label}`
  return skipped ? `${done}. ${kept}.` : `${done}.`
}

/** The state shown on a quiz row: published, waiting for approval, sent back, or draft. */
export function quizListStatus(quiz) {
  if (quiz?.isPublished) return 'published'
  const status = quiz?.status
  return status === 'pending' || status === 'rejected' || status === 'archived' ? status : 'draft'
}

/** Whether a quiz matches the Content Library's type filter. */
export function matchesQuizTypeFilter(quiz, filter) {
  if (!filter) return true
  const qt = quiz?.quizType ?? ''
  if (filter === 'unpublished') return !quiz?.isPublished
  if (filter === 'draft' || filter === 'pending') return quizListStatus(quiz) === filter
  if (filter === 'unclassified') return needsClassification(quiz)
  if (filter === 'exam_only') return isListedExamOnly(quiz)
  if (filter === 'practice') return qt === 'practice' && !isExamOnly(quiz)
  if (filter === 'from_past_paper') return Boolean(quiz?.sourcePastPaperId) || isPastPaperQuiz(quiz)
  return qt === filter
}
