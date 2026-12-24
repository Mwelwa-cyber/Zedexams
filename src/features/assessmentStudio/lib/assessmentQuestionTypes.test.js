// Plain-node regression test for assessmentQuestionTypes.js.
// Run with: node src/components/teacher/assessmentQuestionTypes.test.js
//
// Guards:
//  - STUDIO_QUESTION_TYPE_OPTIONS is exactly 9 entries with valid values/labels.
//  - typeSelectValue folds legacy aliases correctly.
//  - patchForTypeChange seeds the right fields for each type, never overwrites
//    existing content, and always returns type + detectedType.

import assert from 'node:assert/strict'
import {
  STUDIO_QUESTION_TYPE_OPTIONS,
  typeSelectValue,
  patchForTypeChange,
  answerFieldText,
} from './assessmentQuestionTypes.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

/* ── STUDIO_QUESTION_TYPE_OPTIONS ── */
console.log('STUDIO_QUESTION_TYPE_OPTIONS')

const EXPECTED_VALUES = ['mcq', 'tf', 'short_answer', 'diagram', 'essay', 'numeric', 'matching', 'sequence', 'fill_blanks']
const EXPECTED_LABELS = ['Multiple choice', 'True / False', 'Short answer', 'Structured / diagram', 'Essay', 'Numeric / calculation', 'Matching', 'Sequence / ordering', 'Fill in the blanks']

test('exports exactly 9 options', () => {
  assert.equal(STUDIO_QUESTION_TYPE_OPTIONS.length, 9)
})

test('all expected type values are present', () => {
  const values = STUDIO_QUESTION_TYPE_OPTIONS.map(o => o.value)
  for (const v of EXPECTED_VALUES) {
    assert.ok(values.includes(v), `Missing value: ${v}`)
  }
})

test('all expected labels are present', () => {
  const labels = STUDIO_QUESTION_TYPE_OPTIONS.map(o => o.label)
  for (const l of EXPECTED_LABELS) {
    assert.ok(labels.includes(l), `Missing label: ${l}`)
  }
})

test('each option has a non-empty value and label', () => {
  for (const opt of STUDIO_QUESTION_TYPE_OPTIONS) {
    assert.ok(typeof opt.value === 'string' && opt.value.length > 0, 'Empty value')
    assert.ok(typeof opt.label === 'string' && opt.label.length > 0, 'Empty label')
  }
})

test('no duplicate values', () => {
  const values = STUDIO_QUESTION_TYPE_OPTIONS.map(o => o.value)
  const unique = new Set(values)
  assert.equal(unique.size, values.length, 'Duplicate values found')
})

/* ── typeSelectValue ── */
console.log('typeSelectValue')

test('passes through canonical types unchanged', () => {
  for (const v of EXPECTED_VALUES) {
    assert.equal(typeSelectValue(v), v)
  }
})

test('folds legacy "fill" → "fill_blanks"', () => {
  assert.equal(typeSelectValue('fill'), 'fill_blanks')
})

test('folds legacy "fill_blank" → "fill_blanks"', () => {
  assert.equal(typeSelectValue('fill_blank'), 'fill_blanks')
})

test('folds legacy "fill_in_blank" → "fill_blanks"', () => {
  assert.equal(typeSelectValue('fill_in_blank'), 'fill_blanks')
})

test('folds legacy "short" → "short_answer"', () => {
  assert.equal(typeSelectValue('short'), 'short_answer')
})

test('defaults null/undefined to "mcq"', () => {
  assert.equal(typeSelectValue(null), 'mcq')
  assert.equal(typeSelectValue(undefined), 'mcq')
  assert.equal(typeSelectValue(''), 'mcq')
})

/* ── patchForTypeChange ── */
console.log('patchForTypeChange')

test('always sets type and detectedType', () => {
  const patch = patchForTypeChange({}, 'essay')
  assert.equal(patch.type, 'essay')
  assert.equal(patch.detectedType, 'essay')
})

test('mcq: seeds options + correctAnswer when missing', () => {
  const patch = patchForTypeChange({}, 'mcq')
  assert.deepEqual(patch.options, ['', '', '', ''])
  assert.equal(patch.correctAnswer, 0)
})

test('mcq: does NOT overwrite existing options', () => {
  const patch = patchForTypeChange({ options: ['A', 'B'] }, 'mcq')
  assert.equal(patch.options, undefined)
})

test('mcq: does NOT overwrite existing correctAnswer index', () => {
  const patch = patchForTypeChange({ correctAnswer: 2 }, 'mcq')
  assert.equal(patch.correctAnswer, undefined)
})

test('tf: two choices only, and a "False" answer is kept', () => {
  const patch = patchForTypeChange({ type: 'mcq', options: ['True', 'False', '', ''], correctAnswer: 1, optionMedia: [{ imageUrl: 'u' }] }, 'tf')
  assert.equal(patch.type, 'tf')
  assert.deepEqual(patch.options, ['True', 'False'])
  assert.notEqual(patch.correctAnswer, 0)
})

test('tf to multiple choice: four empty choices to fill in', () => {
  const patch = patchForTypeChange({ type: 'tf', options: ['True', 'False'], correctAnswer: 1 }, 'mcq')
  assert.deepEqual(patch.options, ['', '', '', ''])
  assert.equal(patch.correctAnswer, 0)
})

test('folds "true_false" → "tf"', () => {
  assert.equal(typeSelectValue('true_false'), 'tf')
})

test('short_answer: coerces numeric correctAnswer to string', () => {
  const patch = patchForTypeChange({ correctAnswer: 5 }, 'short_answer')
  assert.equal(patch.correctAnswer, '5')
})

test('short_answer: keeps existing string correctAnswer', () => {
  const patch = patchForTypeChange({ correctAnswer: 'Paris' }, 'short_answer')
  assert.equal(patch.correctAnswer, undefined)
})

test('numeric: seeds tolerance and unit when missing', () => {
  const patch = patchForTypeChange({}, 'numeric')
  assert.equal(patch.numericTolerance, 0)
  assert.equal(patch.numericUnit, '')
})

test('numeric: does NOT overwrite existing tolerance', () => {
  const patch = patchForTypeChange({ numericTolerance: 0.5, numericUnit: 'kg' }, 'numeric')
  assert.equal(patch.numericTolerance, undefined)
  assert.equal(patch.numericUnit, undefined)
})

test('matching: seeds left/right/answer arrays when missing', () => {
  const patch = patchForTypeChange({}, 'matching')
  assert.deepEqual(patch.matchingLeft, ['', '', ''])
  assert.deepEqual(patch.matchingRight, ['', '', ''])
  assert.deepEqual(patch.matchingAnswer, [-1, -1, -1])
})

test('matching: does NOT overwrite existing arrays', () => {
  const patch = patchForTypeChange({
    matchingLeft: ['X'], matchingRight: ['Y'], matchingAnswer: [0],
  }, 'matching')
  assert.equal(patch.matchingLeft, undefined)
  assert.equal(patch.matchingRight, undefined)
  assert.equal(patch.matchingAnswer, undefined)
})

test('sequence: seeds items and answer when missing', () => {
  const patch = patchForTypeChange({}, 'sequence')
  assert.deepEqual(patch.sequenceItems, ['', '', '', ''])
  assert.deepEqual(patch.sequenceAnswer, [0, 0, 0, 0])
})

test('fill_blanks: seeds statements and wordBank when missing', () => {
  const patch = patchForTypeChange({}, 'fill_blanks')
  assert.equal(patch.statements.length, 4)
  assert.deepEqual(patch.wordBank, [])
})

test('fill_blanks: does NOT overwrite existing statements', () => {
  const patch = patchForTypeChange({ statements: [{ text: 'X', answers: ['Y'] }] }, 'fill_blanks')
  assert.equal(patch.statements, undefined)
})

test('leaving multiple choice writes the correct option, never its index', () => {
  const mcq = { type: 'mcq', options: ['Lusaka', 'Ndola'], correctAnswer: 1 }
  for (const next of ['short_answer', 'diagram', 'essay', 'numeric']) {
    assert.equal(patchForTypeChange(mcq, next).correctAnswer, 'Ndola', next)
  }
  // A new block has no choices written yet, so there is no answer to carry.
  const blank = { type: 'mcq', options: ['', '', '', ''], correctAnswer: 0 }
  assert.equal(patchForTypeChange(blank, 'essay').correctAnswer, '')
  assert.equal(patchForTypeChange(blank, 'numeric').correctAnswer, '')
})

test('a written answer that names a choice keeps the key on the way back', () => {
  const back = patchForTypeChange({ type: 'short_answer', options: ['Lusaka', 'Ndola'], correctAnswer: 'Ndola' }, 'mcq')
  assert.equal(back.correctAnswer, 1)
})

test('a formatted answer never becomes "[object Object]"', () => {
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'mathInline', attrs: { latex: 'x^{2}' } }, { type: 'text', text: ' + 1' },
  ] }] }
  assert.equal(answerFieldText(doc), 'x² + 1')
  assert.equal(answerFieldText(JSON.stringify(doc)), 'x² + 1')
  assert.equal(answerFieldText('a_b {x}'), 'a_b {x}')
  assert.equal(patchForTypeChange({ type: 'short_answer', correctAnswer: doc }, 'essay').correctAnswer, 'x² + 1')
  assert.equal(patchForTypeChange({ type: 'short_answer', correctAnswer: doc }, 'diagram').correctAnswer, undefined)
})

/* ── done ── */
console.log(`\nAll ${passed} tests passed.`)
