/**
 * earlyYearsPrint tests — an early-years paper prints big, round and lettered
 * a / b on every renderer, a teacher's own choice always wins, and every other
 * paper prints exactly as it did before.
 *
 * Run: node src/utils/earlyYearsPrint.test.js
 */

import assert from 'node:assert/strict'
import { applyEarlyYearsDefaults, resolveOptionLetterCase, isEarlyYearsLevel } from '../config/earlyYearsPrint.js'
import { buildAssessmentDocument } from './assessmentDocument.js'
import { BODY_SIZE_PT, DEFAULT_PAPER_LAYOUT } from '../config/paperLayoutTokens.js'

function teacherScriptBlocks(blocks) {
  const i = blocks.findIndex((b) => b.kind === 'question')
  return { question: blocks[i], check: blocks[i + 1]?.kind === 'teacherCheck' ? blocks[i + 1] : undefined }
}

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

const mcq = { id: 'q1', order: 1, type: 'mcq', text: 'Where does a car move?', options: ['In the sky', 'On the road'], correctAnswer: 1, marks: 1 }

test('Nursery and Reception are early years; Grade 1 and Form 1 are not', () => {
  for (const g of ['ECE_N', 'ECE_R', 'Reception', 'Nursery', 'Baby Class']) assert.equal(isEarlyYearsLevel(g), true, g)
  for (const g of ['1', '4', 'G8', '', null]) assert.equal(isEarlyYearsLevel(g), false, String(g))
})

test('an early-years paper with nothing chosen prints large, in Century Gothic', () => {
  const doc = buildAssessmentDocument({ grade: 'ECE_R', subject: 'Literacy' }, [mcq])
  assert.equal(doc.layout.typography.bodySizePt, BODY_SIZE_PT.large)
  assert.equal(doc.layout.typography.bodyFontWord, 'Century Gothic')
})

test('"auto" behaves exactly like a paper saved before the setting existed', () => {
  const auto = buildAssessmentDocument({ grade: 'ECE_N', layout: { bodySize: 'auto', bodyFont: 'auto' } }, [mcq])
  assert.equal(auto.layout.typography.bodySizePt, BODY_SIZE_PT.large)
  assert.equal(auto.layout.typography.bodyFontWord, 'Century Gothic')
})

test('every other paper is untouched — same size and face as the default layout', () => {
  for (const grade of ['1', '4', '7', 'G8']) {
    const doc = buildAssessmentDocument({ grade, layout: { bodySize: 'auto', bodyFont: 'auto' } }, [mcq])
    assert.equal(doc.layout.typography.bodySizePt, DEFAULT_PAPER_LAYOUT.typography.bodySizePt, grade)
    assert.equal(doc.layout.typography.bodyFontWord, DEFAULT_PAPER_LAYOUT.typography.bodyFontWord, grade)
  }
})

test("a teacher's own choice always wins over the early-years style", () => {
  const doc = buildAssessmentDocument({ grade: 'ECE_R', layout: { bodySize: 'normal', bodyFont: 'serif' } }, [mcq])
  assert.equal(doc.layout.typography.bodySizePt, BODY_SIZE_PT.normal)
  assert.equal(doc.layout.typography.bodyFontWord, 'Times New Roman')
  assert.deepEqual(applyEarlyYearsDefaults({ bodySize: 'xlarge' }, '4'), { bodySize: 'xlarge', bodyFont: undefined })
})

test('answer letters: a / b for early years, A / B otherwise, the teacher can switch either', () => {
  assert.equal(resolveOptionLetterCase({ grade: 'ECE_R' }), 'lower')
  assert.equal(resolveOptionLetterCase({ grade: '4' }), 'upper')
  assert.equal(resolveOptionLetterCase({ grade: 'ECE_R', optionLetterCase: 'upper' }), 'upper')
  assert.equal(resolveOptionLetterCase({ grade: '4', optionLetterCase: 'lower' }), 'lower')
  const block = buildAssessmentDocument({ grade: 'ECE_R' }, [mcq]).blocks.find((b) => b.kind === 'question')
  assert.equal(block.letterCase, 'lower')
})

test('an oral item prints a tick line for the teacher and no answer lines', () => {
  const oral = { id: 'q2', order: 1, type: 'short_answer', text: 'Sound out the alphabet.', marks: 2, oral: true }
  const blocks = teacherScriptBlocks(buildAssessmentDocument({ grade: 'ECE_R' }, [oral]).blocks)
  assert.equal(blocks.question.answerFormat, 'none')
  assert.equal(blocks.question.oral, true)
  assert.ok(blocks.check, 'a teacherCheck block follows the question')
  assert.match(blocks.check.text, /Can do/)
  const written = teacherScriptBlocks(buildAssessmentDocument({ grade: 'ECE_R' }, [{ ...oral, oral: false }]).blocks)
  assert.equal(written.check, undefined)
})

console.log(`earlyYearsPrint: ${passed} passed`)
