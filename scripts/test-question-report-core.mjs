#!/usr/bin/env node
/**
 * "Report a mistake" (src/shared/utils/questionReportCore.js and the learner
 * snapshot in src/features/questionReports/lib/questionSnapshot.js): where a
 * report points, its id, the daily quota, the document it writes, the admin
 * grouping — and that every value firestore.rules also checks is the same
 * value here, so the button can never send a report the rules refuse.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DAILY_REPORT_LIMIT,
  DAY_MS,
  GAME_QUESTION_KEY_MAX,
  REPORT_CONTEXT_MAX,
  REPORT_NOTE_MAX,
  REPORT_OPTIONS_MAX,
  REPORT_REASONS,
  REPORT_SURFACES,
  REPORT_TEXT_MAX,
  buildReport,
  countByStatus,
  editHrefFor,
  gameQuestionKey,
  gameQuestionPathFor,
  groupReports,
  nextQuota,
  parseQuestionPath,
  questionPathFor,
  reportDay,
  reportIdFor,
} from '../src/shared/utils/questionReportCore.js'
import { questionSnapshot } from '../src/features/questionReports/lib/questionSnapshot.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

console.log('question report core')

test('a runner question points at its quiz', () => {
  assert.equal(questionPathFor({ quizId: 'qz1', question: { id: 'q7' } }), 'quizzes/qz1/questions/q7')
})

test('a topic-quiz question points at the quiz it came from, not the topic', () => {
  const q = { id: 'qzA~q3', sourceQuizId: 'qzA', sourceQuestionId: 'q3' }
  assert.equal(questionPathFor({ quizId: null, question: q }), 'quizzes/qzA/questions/q3')
})

test("a Daily Quiz past-paper id is unpacked; anything else there is the bank", () => {
  assert.equal(questionPathFor({ question: { id: 'pp~paperQ~q9' }, bank: false }), 'quizzes/paperQ/questions/q9')
  assert.equal(questionPathFor({ question: { id: 'bank123' }, bank: true }), 'questionBank/bank123')
})

test('no path, no button: missing quiz, missing id, or an id that would break the path', () => {
  assert.equal(questionPathFor({ question: { id: 'q1' } }), '')
  assert.equal(questionPathFor({ quizId: 'qz', question: {} }), '')
  assert.equal(questionPathFor({ quizId: 'qz', question: { id: 'a/b' } }), '')
  assert.equal(questionPathFor({ quizId: 'qz', question: { id: 'a|b' } }), '')
  assert.equal(questionPathFor({ quizId: 'qz', question: { id: 'x'.repeat(201) } }), '')
  assert.equal(questionPathFor({ quizId: 'qz', question: null }), '')
})

test('paths read back, and only quiz questions get an Edit link', () => {
  assert.deepEqual(parseQuestionPath('quizzes/a/questions/b'), { kind: 'quiz', quizId: 'a', questionId: 'b' })
  assert.deepEqual(parseQuestionPath('questionBank/z'), { kind: 'bank', quizId: '', questionId: 'z' })
  assert.equal(parseQuestionPath('users/x'), null)
  assert.equal(editHrefFor('quizzes/a/questions/b'), '/admin/quizzes/a/edit?question=b')
  assert.equal(editHrefFor('questionBank/z'), '')
})

test('a game question is filed under its game, by a tidy key', () => {
  assert.equal(gameQuestionKey('Stage 3 · Q2'), 'stage-3-q2')
  assert.equal(gameQuestionKey('  Where is the bus going?  '), 'where-is-the-bus-going')
  assert.equal(gameQuestionKey('généreux'), 'genereux')
  assert.equal(gameQuestionKey('···'), '')
  assert.equal(gameQuestionKey('a'.repeat(200)).length, 80)
  assert.ok(!gameQuestionKey(`${'a'.repeat(79)} b`).endsWith('-'))
  assert.equal(
    gameQuestionPathFor({ gameId: 'english_story_trail_g7', key: 'stage-3-q2' }),
    'games/english_story_trail_g7/questions/stage-3-q2',
  )
  assert.equal(gameQuestionPathFor({ gameId: '', key: 'x' }), '')
  assert.equal(gameQuestionPathFor({ gameId: 'g', key: '' }), '')
  assert.equal(gameQuestionPathFor({ gameId: 'a/b', key: 'x' }), '')
  assert.deepEqual(
    parseQuestionPath('games/g1/questions/stage-3-q2'),
    { kind: 'game', quizId: '', gameId: 'g1', questionId: 'stage-3-q2' },
  )
  assert.equal(editHrefFor('games/g1/questions/stage-3-q2'), '')
  assert.equal(reportIdFor('u1', 'games/g1/questions/k'), 'u1__games|g1|questions|k')
  assert.equal(buildReport({ uid: 'u', surface: 'game', questionPath: 'games/g1/questions/k', reason: 'unclear' }).surface, 'game')
})


test('one report per learner per question: the id is derived from both', () => {
  assert.equal(reportIdFor('u1', 'quizzes/a/questions/b'), 'u1__quizzes|a|questions|b')
  assert.equal(reportIdFor('u1', 'questionBank/z'), 'u1__questionBank|z')
  assert.notEqual(reportIdFor('u1', 'questionBank/z'), reportIdFor('u2', 'questionBank/z'))
})

test('the quota counts up within a day and starts again the next', () => {
  const now = 20000 * DAY_MS + 5000
  assert.equal(reportDay(now), 20000)
  assert.deepEqual(nextQuota(null, now), { day: 20000, count: 1 })
  assert.deepEqual(nextQuota({ day: 20000, count: 4 }, now), { day: 20000, count: 5 })
  assert.deepEqual(nextQuota({ day: 19999, count: 20 }, now), { day: 20000, count: 1 })
  assert.equal(nextQuota({ day: 20000, count: DAILY_REPORT_LIMIT }, now), null)
  // A stored day ahead of this clock is kept, never moved back.
  assert.deepEqual(nextQuota({ day: 20001, count: 2 }, now), { day: 20001, count: 3 })
})

test('the report document: only allowed values, clipped to the rules\' sizes', () => {
  const doc = buildReport({
    uid: 'u1',
    surface: 'nope',
    questionPath: 'quizzes/a/questions/b',
    reason: 'bogus',
    note: '  x  '.repeat(200),
    questionNumber: 3,
    questionText: 'q'.repeat(900),
    options: ['A', '', 'C'],
    chosenIndex: 1,
    context: 'c'.repeat(300),
  })
  assert.equal(doc.surface, 'quiz')
  assert.equal(doc.reason, 'other')
  assert.equal(doc.status, 'open')
  assert.ok(doc.note.length <= REPORT_NOTE_MAX)
  assert.ok(doc.questionText.length <= REPORT_TEXT_MAX)
  assert.ok(doc.context.length <= REPORT_CONTEXT_MAX)
  // Line N is option N, so chosenIndex still lines up.
  assert.equal(doc.optionsText, 'A\n—\nC')
  assert.equal(doc.chosenIndex, 1)
  assert.equal(doc.questionNumber, 3)
  assert.equal('createdAt' in doc, false)
})

test('optional fields are left out rather than written empty or out of range', () => {
  const doc = buildReport({ uid: 'u', surface: 'daily_quiz', questionPath: 'questionBank/z', reason: 'spelling' })
  for (const k of ['note', 'questionNumber', 'chosenIndex', 'context']) assert.equal(k in doc, false, k)
  const bad = buildReport({ uid: 'u', questionPath: 'questionBank/z', reason: 'spelling', questionNumber: 0, chosenIndex: 12 })
  assert.equal('questionNumber' in bad, false)
  assert.equal('chosenIndex' in bad, false)
  const many = buildReport({ uid: 'u', questionPath: 'questionBank/z', reason: 'other', options: Array(40).fill('o'.repeat(200)) })
  assert.ok(many.optionsText.length <= REPORT_OPTIONS_MAX)
})

test('admin grouping: one card per question, most reports first, counted by status', () => {
  const ts = (s) => ({ seconds: s })
  const reports = [
    { id: '1', questionPath: 'quizzes/a/questions/b', reason: 'wrong_answer', status: 'open', createdAt: ts(10), questionText: 'old' },
    { id: '2', questionPath: 'quizzes/a/questions/b', reason: 'wrong_answer', status: 'open', createdAt: ts(30), questionText: 'new' },
    { id: '3', questionPath: 'quizzes/a/questions/b', reason: 'spelling', status: 'open', createdAt: ts(20) },
    { id: '4', questionPath: 'questionBank/z', reason: 'unclear', status: 'open', createdAt: ts(99) },
    { id: '5', questionPath: 'questionBank/y', reason: 'unclear', status: 'fixed', createdAt: ts(5) },
  ]
  const open = groupReports(reports)
  assert.deepEqual(open.map((g) => g.questionPath), ['quizzes/a/questions/b', 'questionBank/z'])
  assert.equal(open[0].count, 3)
  assert.equal(open[0].questionText, 'new')
  assert.deepEqual(open[0].reports.map((r) => r.id), ['2', '3', '1'])
  assert.deepEqual(open[0].reasonList.map((r) => [r.reason, r.n]), [['wrong_answer', 2], ['spelling', 1]])
  assert.equal(groupReports(reports, { status: 'fixed' }).length, 1)
  assert.deepEqual(countByStatus(reports), { open: 4, fixed: 1, dismissed: 0 })
})

test('the snapshot is plain text from every question shape', () => {
  const snap = questionSnapshot({ text: '<p>What is <b>2+2</b></p>', options: ['3', { text: '4' }, null] })
  assert.equal(snap.questionText, 'What is 2+2')
  assert.deepEqual(snap.options, ['3', '4', ''])
  assert.deepEqual(questionSnapshot(undefined), { questionText: '', options: [] })
})

// ── firestore.rules mirrors ─────────────────────────────────────────────
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const start = rules.indexOf('match /questionReports/{reportId}')
const end = rules.indexOf('match /newsletterSubscribers/')
assert.ok(start > 0 && end > start, 'questionReports block not found in firestore.rules')
const block = rules.slice(rules.lastIndexOf('function reportDayNow', start), end)

const listIn = (field) => {
  const m = new RegExp(`incoming\\(\\)\\.${field} in \\[([^\\]]+)\\]`).exec(block)
  assert.ok(m, `no ${field} allowlist in the rules`)
  return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
}

test('rules: the reason and surface allowlists match', () => {
  assert.deepEqual(listIn('reason'), [...REPORT_REASONS])
  assert.deepEqual(listIn('surface'), [...REPORT_SURFACES])
})

test('rules: a game path is allowed, with the same key shape the app writes', () => {
  assert.ok(block.includes("|games/[^/|]{1,200}/questions/[a-z0-9-]{1,80}')"), 'game path in the rules')
  assert.equal(GAME_QUESTION_KEY_MAX, 80)
  assert.match(gameQuestionKey('Any Key at ALL, 123!'), /^[a-z0-9-]{1,80}$/)
})

test('rules: the size limits and daily cap match', () => {
  assert.ok(block.includes(`incoming().note.size() <= ${REPORT_NOTE_MAX}`), 'note size')
  assert.ok(block.includes(`incoming().questionText.size() <= ${REPORT_TEXT_MAX}`), 'questionText size')
  assert.ok(block.includes(`incoming().optionsText.size() <= ${REPORT_OPTIONS_MAX}`), 'optionsText size')
  assert.ok(block.includes(`incoming().context.size() <= ${REPORT_CONTEXT_MAX}`), 'context size')
  assert.ok(block.includes(`incoming().count <= ${DAILY_REPORT_LIMIT}`), 'daily cap')
  assert.ok(block.includes(`/ ${DAY_MS})`), 'day length')
})

test('rules: the report id is derived the same way', () => {
  assert.ok(block.includes("reportId == request.auth.uid + '__' + incoming().questionPath.replace('/', '|')"))
})

console.log(`\n${passed} passed`)
