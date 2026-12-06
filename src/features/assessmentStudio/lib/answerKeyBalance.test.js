/**
 * answerKeyBalance tests — the key is checked, and the one-tap fix only ever
 * SWAPS two options, never touches a question whose letters mean something,
 * and leaves a balanced paper exactly as it was.
 *
 * Run: node src/features/assessmentStudio/lib/answerKeyBalance.test.js
 */

import assert from 'node:assert/strict'
import {
  analyseAnswerKey,
  answerKeyWarnings,
  planAnswerSpread,
  describeKeyedQuestion,
  describeSpreadResult,
  moveKeyTo,
  listPaperQuestions,
  MAX_SAME_LETTER_RUN,
  SPREAD_SKIP_REASONS,
} from './answerKeyBalance.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
  } catch (err) {
    console.error(`✗ ${name}\n  ${err.message}`)
    process.exitCode = 1
  }
}

let seq = 0
function mcq(correct, extra = {}) {
  seq += 1
  return {
    localId: `q${seq}`,
    type: 'mcq',
    text: `Question ${seq}`,
    options: [`a${seq}`, `b${seq}`, `c${seq}`, `d${seq}`],
    correctAnswer: correct,
    explanation: '',
    topic: '',
    ...extra,
  }
}
const standalone = (question) => ({ id: `s-${question.localId}`, kind: 'standalone', question })
const paper = (...questions) => questions.map(standalone)
const letters = (sections) => listPaperQuestions(sections)
  .filter((e) => (e.question.type || 'mcq') === 'mcq')
  .map((e) => 'ABCDE'[e.question.correctAnswer])
  .join('')

function longestRun(str) {
  let best = 0
  let cur = 0
  for (let i = 0; i < str.length; i += 1) {
    cur = i > 0 && str[i] === str[i - 1] ? cur + 1 : 1
    best = Math.max(best, cur)
  }
  return best
}

test('a run of three of one letter is reported with its question numbers', () => {
  const sections = paper(mcq(0), mcq(1), mcq(1), mcq(1), mcq(2), mcq(3))
  const a = analyseAnswerKey(sections, { choiceCount: 4 })
  assert.equal(a.runs.length, 1)
  assert.deepEqual(a.runs[0], { letter: 'B', numbers: [2, 3, 4] })
  const w = answerKeyWarnings(a)
  assert.equal(w[0].key, 'answer-key-run')
  assert.match(w[0].message, /Questions 2–4 all have answer B/)
})

test('two in a row is within the rule', () => {
  assert.equal(MAX_SAME_LETTER_RUN, 2)
  const a = analyseAnswerKey(paper(mcq(0), mcq(0), mcq(1), mcq(1), mcq(2), mcq(3)), { choiceCount: 4 })
  assert.equal(a.runs.length, 0)
  assert.equal(a.balanced, true)
  assert.deepEqual(answerKeyWarnings(a), [])
})

test('one letter carrying far more than its share is reported', () => {
  // 12 questions, 4 letters: fair share 3; B on 8 is well past it.
  const keys = [1, 0, 1, 2, 1, 1, 3, 1, 0, 1, 2, 1]
  const a = analyseAnswerKey(paper(...keys.map((k) => mcq(k))), { choiceCount: 4 })
  assert.deepEqual(a.overused, [{ letter: 'B', count: 7 }])
  assert.ok(answerKeyWarnings(a).some((w) => /B is the answer in 7 of 12/.test(w.message)))
})

test('a short paper is never called unbalanced on counts alone', () => {
  const a = analyseAnswerKey(paper(mcq(1), mcq(0), mcq(1)), { choiceCount: 4 })
  assert.deepEqual(a.overused, [])
  assert.deepEqual(a.unused, [])
})

test('non-MCQ questions do not break or join a run, but do take a number', () => {
  const short = { localId: 'sa', type: 'short_answer', text: 'Explain.', options: [], correctAnswer: '' }
  const sections = [standalone(mcq(1)), standalone(short), standalone(mcq(1)), standalone(mcq(1))]
  const a = analyseAnswerKey(sections, { choiceCount: 4 })
  assert.deepEqual(a.runs[0].numbers, [1, 3, 4])
})

test('passage sub-questions are numbered inline and counted', () => {
  const passage = {
    id: 'p1', kind: 'passage', partId: null,
    passage: { id: 'pp1', questions: [mcq(2), mcq(2)] },
  }
  const sections = [standalone(mcq(2)), passage, standalone(mcq(0))]
  const a = analyseAnswerKey(sections, { choiceCount: 4 })
  assert.deepEqual(a.sequence.map((s) => s.number), [1, 2, 3, 4])
  assert.deepEqual(a.runs[0], { letter: 'C', numbers: [1, 2, 3] })
})

test('the fix breaks every run and keeps the counts close', () => {
  const keys = [1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 2, 2, 2, 2, 3, 3, 3, 3]
  const sections = paper(...keys.map((k) => mcq(k)))
  const result = planAnswerSpread(sections, { choiceCount: 4 })
  const after = letters(result.sections)
  assert.ok(longestRun(after) <= MAX_SAME_LETTER_RUN, `still runs: ${after}`)
  const counts = [...'ABCD'].map((l) => [...after].filter((c) => c === l).length)
  // Within two, not one: a question keeps its own letter when that letter is at
  // most one ahead of the least used, which is what keeps the swaps few.
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 2, `counts ${counts}`)
  assert.equal(result.after.balanced, true)
})

test('the fix swaps exactly two options and carries the right answer with it', () => {
  const q = mcq(1, { options: ['red', 'green', 'blue', 'yellow'] })
  const moved = moveKeyTo(q, 3)
  assert.deepEqual(moved.options, ['red', 'yellow', 'blue', 'green'])
  assert.equal(moved.correctAnswer, 3)
  assert.equal(moved.options[moved.correctAnswer], 'green')
  assert.equal(moveKeyTo(q, 1), q, 'moving to its own letter is the same object')
})

test('option pictures travel with their option', () => {
  const media = [{ imageUrl: 'a.png', alt: 'A' }, { imageUrl: 'b.png', alt: 'B' }, null, null]
  const q = mcq(0, { optionMedia: media })
  const moved = moveKeyTo(q, 2)
  assert.equal(moved.optionMedia[2].imageUrl, 'a.png')
  assert.equal(moved.optionMedia[0], null)
  assert.equal(media[0].imageUrl, 'a.png', 'the original array is not mutated')
})

test('a balanced paper comes back as the same array', () => {
  const sections = paper(mcq(0), mcq(1), mcq(2), mcq(3), mcq(0), mcq(2))
  const result = planAnswerSpread(sections, { choiceCount: 4 })
  assert.equal(result.sections, sections)
  assert.equal(result.changes.length, 0)
  assert.match(describeSpreadResult(result), /already spread/)
})

test('untouched questions keep their identity', () => {
  const sections = paper(mcq(0), mcq(0), mcq(0), mcq(1), mcq(2), mcq(3))
  const result = planAnswerSpread(sections, { choiceCount: 4 })
  const changed = new Set(result.changes.map((c) => c.key))
  assert.ok(changed.size > 0)
  result.sections.forEach((s, i) => {
    if (!changed.has(s.question.localId)) assert.equal(s, sections[i])
  })
})

test('the same paper always gets the same fix', () => {
  const build = () => { seq = 100; return paper(...[1, 1, 1, 1, 1, 1, 0, 2].map((k) => mcq(k))) }
  const a = letters(planAnswerSpread(build(), { choiceCount: 4 }).sections)
  const b = letters(planAnswerSpread(build(), { choiceCount: 4 }).sections)
  assert.equal(a, b)
})

test('locked and scanned questions are left alone and named', () => {
  const sections = paper(
    mcq(1, { locked: true }), mcq(1, { sourcePage: 3 }), mcq(1), mcq(1), mcq(1), mcq(1),
  )
  const result = planAnswerSpread(sections, { choiceCount: 4 })
  assert.equal(result.sections[0], sections[0])
  assert.equal(result.sections[1], sections[1])
  const reasons = result.skipped.map((s) => s.reason)
  assert.ok(reasons.includes(SPREAD_SKIP_REASONS.LOCKED))
  assert.ok(reasons.includes(SPREAD_SKIP_REASONS.SCANNED))
  assert.ok(longestRun(letters(result.sections)) <= MAX_SAME_LETTER_RUN)
})

test('questions whose letters mean something are never moved', () => {
  const cases = [
    [mcq(3, { options: ['Lusaka', 'Ndola', 'Kitwe', 'All of the above'] }), SPREAD_SKIP_REASONS.CROSS_REFERENCE],
    [mcq(2, { options: ['A only', 'B only', 'A and B', 'Neither'] }), SPREAD_SKIP_REASONS.CROSS_REFERENCE],
    [mcq(1, { options: ['2', '4', '6', '8'] }), SPREAD_SKIP_REASONS.ORDERED],
    [mcq(1, { explanation: 'Option B is correct because plants make food.' }), SPREAD_SKIP_REASONS.NAMES_LETTER],
    [mcq(0, { options: ['True', 'False', '', ''] }), SPREAD_SKIP_REASONS.TRUE_FALSE],
  ]
  for (const [question, reason] of cases) {
    const d = describeKeyedQuestion(question, { choiceCount: 4 })
    assert.equal(d.movable ?? false, false, `${question.options.join('/')} should not move`)
    assert.equal(d.reason, reason)
  }
})

test('ordinary English is not mistaken for a letter reference', () => {
  const q = mcq(1, {
    options: ['a cat or a dog', 'vitamins', 'an apple', 'a, e, i, o and u'],
    explanation: 'Answer a question about vowels: a learner should know them.',
  })
  assert.equal(describeKeyedQuestion(q, { choiceCount: 4 }).movable, true)
})

test('the key is never moved onto an option the paper does not print', () => {
  // A–C paper; the D option exists but is hidden by the answer-choice count.
  const sections = paper(...[0, 0, 0, 0, 0, 0].map((k) => mcq(k)))
  const result = planAnswerSpread(sections, { choiceCount: 3 })
  for (const s of result.sections) assert.ok(s.question.correctAnswer < 3)
  assert.equal(result.after.letters.join(''), 'ABC')
})

test('a section’s own choice count wins over the paper’s', () => {
  // Paper is A–D but Part "p3" prints A–C only: its keys must stay within A–C.
  const inPart = (k) => mcq(k, { partId: 'p3' })
  const sections = paper(...[0, 0, 0, 0, 0, 0].map(inPart))
  const choiceCountFor = (question, partId) => (partId === 'p3' ? 3 : null)
  const result = planAnswerSpread(sections, { choiceCount: 4, choiceCountFor })
  for (const s of result.sections) assert.ok(s.question.correctAnswer < 3)
})

test('blank options are never the target', () => {
  const sections = paper(...[0, 0, 0, 0].map((k) => mcq(k, { options: ['x', 'y', '', ''] })))
  const result = planAnswerSpread(sections, { choiceCount: 4 })
  for (const s of result.sections) assert.ok(s.question.correctAnswer <= 1)
})

test('a question with no key set is not counted', () => {
  const a = analyseAnswerKey(paper(mcq(null), mcq(9)), { choiceCount: 4 })
  assert.equal(a.total, 0)
})

console.log(`answerKeyBalance: ${passed} passed`)
