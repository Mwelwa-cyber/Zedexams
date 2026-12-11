/**
 * Questions whose wording promises a picture the paper does not carry, and
 * early-years questions that ask a child to write words. The fixture is the
 * Reception paper that found both (2026-12).
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import {
  figureMentionIssues, figureMentionWarnings, mentionsFigure, asksToWriteWords, questionHasFigure,
} from './paperFigureMentions.js'
import { computeSmartWarnings } from './assessmentPaperLayout.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

const receptionPaper = [
  { text: 'Look at the pictures below. Write the name of each body part.' },
  { text: 'Which part of the body do we use to smell?', optionMedia: [{ imageUrl: 'https://x.test/nose.png' }] },
  { text: 'Trace the shapes below.', imageDiagram: { libraryKey: 'early_trace_lines' } },
  { text: 'Colour the circle RED and the square BLUE.' },
  { text: 'Count the suns below. Write the number in the box.', imageDiagram: { libraryKey: 'early_count' } },
  { text: 'Look at the picture below. Write its name on the line.', imageDiagram: { libraryKey: 'early_picture' } },
]

test('the Reception paper: Q1 and Q4 mention a picture they do not have', () => {
  assert.deepEqual(figureMentionIssues({ grade: 'ECE_R' }, receptionPaper).missingFigure, [1, 4])
})

test('the Reception paper: Q1 and Q6 ask the child to write words', () => {
  assert.deepEqual(figureMentionIssues({ grade: 'ECE_R' }, receptionPaper).writingAtEarlyYears, [1, 6])
})

test('writing words is only flagged on an early-years paper', () => {
  assert.deepEqual(figureMentionIssues({ grade: '4' }, receptionPaper).writingAtEarlyYears, [])
})

test('an oral item may ask for a name — the teacher hears it', () => {
  const oral = [{ text: 'Write the name of the animal.', oral: true }]
  assert.deepEqual(figureMentionIssues({ grade: 'ECE_R' }, oral).writingAtEarlyYears, [])
})

test('a picture on the question, its options or its passage counts', () => {
  assert.equal(questionHasFigure({ imageUrl: 'x' }), true)
  assert.equal(questionHasFigure({ images: [{ url: 'x' }] }), true)
  assert.equal(questionHasFigure({ passageId: 'p1' }), true)
  assert.equal(questionHasFigure({ diagramBrief: 'a cow' }), true)
  assert.equal(questionHasFigure({}), false)
})

test('wording that is not about a figure is left alone', () => {
  assert.equal(mentionsFigure('Explain how plants make their food.'), false)
  assert.equal(mentionsFigure('Write a sentence about your school.'), false)
  assert.equal(asksToWriteWords('Write the number in the box.'), false)
  assert.equal(asksToWriteWords('Write your name at the top.'), true)
})

test('the warnings name the questions and reach the smart warnings panel', () => {
  const keys = figureMentionWarnings({ grade: 'ECE_R' }, receptionPaper).map((w) => w.key)
  assert.deepEqual(keys, ['figure-mentioned-missing', 'early-years-writing'])
  const panel = computeSmartWarnings({ grade: 'ECE_R', subject: 'x', schoolName: 'y' }, receptionPaper.map((q) => ({ ...q, marks: 2 })))
  const missing = panel.find((w) => w.key === 'figure-mentioned-missing')
  assert.match(missing.message, /Questions 1 and 4/)
})

console.log(`\n✓ paper figure mentions — ${passed} tests passed`)
