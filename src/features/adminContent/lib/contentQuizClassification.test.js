/**
 * How the admin Content Library classifies a quiz on Publish, Unassign,
 * "Classify all" and the Practice / Exam-only action — above all, that a
 * past paper's quiz stays a past paper's quiz through every one of them.
 *
 * Run: node src/features/adminContent/lib/contentQuizClassification.test.js
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  classifyPatch,
  classifyToast,
  contentPublishPatch,
  contentUnpublishPatch,
  isListedExamOnly,
  isPastPaperQuiz,
  legacyClassificationPatch,
  matchesQuizTypeFilter,
  needsClassification,
  publishToast,
  quizListStatus,
  splitForClassify,
} from './contentQuizClassification.js'
import { EXAM_ONLY_QUESTION_THRESHOLD } from '../../../utils/quizClassification.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const LONG = EXAM_ONLY_QUESTION_THRESHOLD
const SHORT = EXAM_ONLY_QUESTION_THRESHOLD - 1

// What the Past Paper Studio writes on a paper's quiz: a type and no examOnly.
const PAPER_QUIZ = { id: 'pq', quizType: 'past_paper', questionCount: 60, sourcePastPaperId: 'p1', linkedPaperId: 'p1' }

// ── Publish ────────────────────────────────────────────────────────────────

test("publishing a past paper's quiz keeps it a past paper's quiz", () => {
  for (const questionCount of [LONG, SHORT]) {
    assert.deepEqual(
      contentPublishPatch({ ...PAPER_QUIZ, isPublished: false, questionCount }),
      { isPublished: true, status: 'published', quizType: 'past_paper' },
      `${questionCount} questions`,
    )
  }
})

test('publishing a short ordinary quiz still makes it practice (unchanged)', () => {
  assert.deepEqual(
    contentPublishPatch({ id: 'a', questionCount: SHORT }),
    { isPublished: true, status: 'published', examOnly: false, quizType: 'practice', isDailyExam: false, dailyExamDate: null },
  )
})

test('publishing a long ordinary quiz still makes it exam-only (unchanged)', () => {
  assert.deepEqual(
    contentPublishPatch({ id: 'b', quizType: null, questionCount: LONG }),
    { isPublished: true, status: 'published', examOnly: true, quizType: null, isDailyExam: false, dailyExamDate: null },
  )
})

test("an admin's explicit examOnly flag still outranks the question count", () => {
  assert.equal(contentPublishPatch({ examOnly: true, questionCount: 5 }).quizType, null)
  assert.equal(contentPublishPatch({ examOnly: false, questionCount: LONG }).quizType, 'practice')
})

test('the publish toast names what happened', () => {
  assert.match(publishToast(contentPublishPatch(PAPER_QUIZ)), /past paper/)
  assert.match(publishToast(contentPublishPatch({ questionCount: LONG })), /exam-only/)
  assert.match(publishToast(contentPublishPatch({ questionCount: SHORT })), /practise/)
})

// ── Unassign ───────────────────────────────────────────────────────────────

test("unassigning a past paper's quiz keeps its type", () => {
  assert.deepEqual(
    contentUnpublishPatch({ ...PAPER_QUIZ, isPublished: true }),
    { isPublished: false, status: 'draft', quizType: 'past_paper', isDailyExam: false, dailyExamDate: null },
  )
})

test('unassigning a practice quiz still clears its type (unchanged)', () => {
  assert.deepEqual(
    contentUnpublishPatch({ quizType: 'practice', isPublished: true }),
    { isPublished: false, status: 'draft', quizType: null, isDailyExam: false, dailyExamDate: null },
  )
})

test('unassigning a Daily Exam still clears the pin (unchanged)', () => {
  assert.deepEqual(
    contentUnpublishPatch({ quizType: 'daily_exam', isDailyExam: true, dailyExamDate: '2026-07-01' }),
    { isPublished: false, status: 'draft', quizType: null, isDailyExam: false, dailyExamDate: null },
  )
})

test("unassign then publish brings a paper's quiz back as the paper's quiz", () => {
  const unassigned = { ...PAPER_QUIZ, isPublished: true, ...contentUnpublishPatch(PAPER_QUIZ) }
  const republished = { ...unassigned, ...contentPublishPatch(unassigned) }
  assert.equal(republished.quizType, 'past_paper')
  assert.equal(republished.isPublished, true)
})

// ── "Needs classification" banner ─────────────────────────────────────────

test("a published past paper's quiz is not 'needs classification'", () => {
  assert.equal(needsClassification({ ...PAPER_QUIZ, isPublished: true }), false)
  assert.equal(matchesQuizTypeFilter({ ...PAPER_QUIZ, isPublished: true }, 'unclassified'), false)
})

test('only a published quiz with no type needs classification', () => {
  assert.equal(needsClassification({ isPublished: true, questionCount: 5 }), true)
  assert.equal(needsClassification({ isPublished: true, examOnly: false }), true)
  // It has its type, so learners find it: a missing examOnly flag is not work for anyone.
  assert.equal(needsClassification({ isPublished: true, quizType: 'practice' }), false)
  // Marked exam-only on purpose: asking again after "Classify all" would never end.
  assert.equal(needsClassification({ isPublished: true, examOnly: true, quizType: null }), false)
  assert.equal(needsClassification({ isPublished: true, quizType: 'practice', examOnly: false }), false)
  assert.equal(needsClassification({ isPublished: false }), false)
})

test("'Classify all' writes the same patch as before", () => {
  assert.deepEqual(legacyClassificationPatch({ questionCount: SHORT }), { examOnly: false, quizType: 'practice' })
  assert.deepEqual(legacyClassificationPatch({ questionCount: LONG }), { examOnly: true, quizType: null })
  assert.deepEqual(legacyClassificationPatch({ quizType: 'practice', questionCount: SHORT }), { examOnly: false })
})

// ── Practice / Exam-only classify action ──────────────────────────────────

test("the classify action skips a past paper's quiz rather than re-typing it", () => {
  const plain = { id: 'a', quizType: 'practice' }
  const other = { id: 'b' }
  const { targets, skipped } = splitForClassify([plain, PAPER_QUIZ, other], new Set(['a', 'pq']))
  assert.deepEqual(targets, [plain])
  assert.deepEqual(skipped, [PAPER_QUIZ])
})

test('the classify patches are unchanged', () => {
  assert.deepEqual(classifyPatch('practice'), { quizType: 'practice', examOnly: false })
  assert.deepEqual(classifyPatch('exam'), { quizType: null, examOnly: true })
})

test('the classify toast says when past papers were kept', () => {
  assert.equal(classifyToast({ classified: 2, skipped: 0, type: 'practice' }), '2 marked as Practice.')
  assert.match(classifyToast({ classified: 2, skipped: 1, type: 'exam' }), /Exam-only\. 1 past paper's quiz kept its type/)
  assert.match(classifyToast({ classified: 0, skipped: 3, type: 'practice' }), /Nothing changed: 3 past papers' quizzes kept their type/)
})

// ── Pills, tiles, filter ───────────────────────────────────────────────────

test("a long published past paper's quiz is not listed as Exam-only", () => {
  const published = { ...PAPER_QUIZ, isPublished: true }
  assert.equal(isListedExamOnly(published), false)
  assert.equal(matchesQuizTypeFilter(published, 'exam_only'), false)
  assert.equal(isListedExamOnly({ isPublished: true, questionCount: LONG }), true)
  assert.equal(isListedExamOnly({ isPublished: true, quizType: 'daily_exam', questionCount: LONG }), false)
})

test("'From past paper' finds a paper's quiz by its type as well as its source field", () => {
  assert.equal(matchesQuizTypeFilter({ quizType: 'past_paper' }, 'from_past_paper'), true)
  assert.equal(matchesQuizTypeFilter({ sourcePastPaperId: 'p9', quizType: 'practice' }, 'from_past_paper'), true)
  assert.equal(matchesQuizTypeFilter({ quizType: 'practice' }, 'from_past_paper'), false)
})

test('the other filters behave as before', () => {
  assert.equal(matchesQuizTypeFilter({ quizType: 'practice', questionCount: 5 }, ''), true)
  assert.equal(matchesQuizTypeFilter({ isPublished: false }, 'unpublished'), true)
  assert.equal(matchesQuizTypeFilter({ quizType: 'practice', questionCount: 5 }, 'practice'), true)
  assert.equal(matchesQuizTypeFilter({ quizType: 'practice', questionCount: LONG }, 'practice'), false)
})

test('a row says whether learners can see it, and the filter finds drafts and waiting quizzes', () => {
  assert.equal(quizListStatus({ isPublished: true, status: 'draft' }), 'published')
  assert.equal(quizListStatus({ isPublished: false, status: 'published' }), 'draft')
  assert.equal(quizListStatus({ status: 'pending' }), 'pending')
  assert.equal(quizListStatus({ status: 'rejected' }), 'rejected')
  assert.equal(quizListStatus({}), 'draft')
  assert.equal(matchesQuizTypeFilter({ status: 'pending' }, 'pending'), true)
  assert.equal(matchesQuizTypeFilter({ status: 'pending' }, 'draft'), false)
  assert.equal(matchesQuizTypeFilter({ isPublished: true, status: 'draft' }, 'draft'), false)
})

test('isPastPaperQuiz reads the type alone', () => {
  assert.equal(isPastPaperQuiz(PAPER_QUIZ), true)
  assert.equal(isPastPaperQuiz({ sourcePastPaperId: 'p1', quizType: 'practice' }), false)
  assert.equal(isPastPaperQuiz(null), false)
})

// ── Wiring: the page uses this module, not its own copy of the rule ───────

test('ManageContent writes no quizType of its own on publish or unassign', () => {
  const src = readFileSync(new URL('../pages/ManageContent.jsx', import.meta.url), 'utf8')
  // assert.ok, not assert.match: a failure should print the reason, not the whole page.
  assert.ok(/contentPublishPatch\(/.test(src), 'Publish goes through contentPublishPatch')
  assert.ok(/contentUnpublishPatch\(/.test(src), 'Unassign goes through contentUnpublishPatch')
  assert.ok(!/quizType:\s*long\s*\?/.test(src), 'no local copy of the publish rule')
  assert.ok(!/quizType:\s*null\s*,\s*isPublished:\s*false/.test(src), 'no local copy of the unpublish rule')
})

console.log(`\n${passed} passed`)
