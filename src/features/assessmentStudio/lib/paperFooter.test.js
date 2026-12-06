/**
 * paperFooter tests — a typed footer is printed and survives a reopen; an
 * automatic one keeps following the paper.
 *
 * Run: node src/features/assessmentStudio/lib/paperFooter.test.js
 */

import assert from 'node:assert/strict'
import {
  resolveFooterCode,
  footerCodeSource,
  fullStyleFooterCode,
  footerFormFields,
  cleanFooterCode,
  FOOTER_CODE_MAX_LENGTH,
} from './paperFooter.js'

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

const form = { grade: '4', subject: 'Integrated Science', term: '3', year: 2026 }

test('with nothing typed the automatic code prints', () => {
  assert.equal(resolveFooterCode(form), 'G4/Integrated Science/Term 3/2026')
  assert.equal(footerCodeSource(form), 'auto')
})

test('a typed footer prints instead, tidied', () => {
  const typed = { ...form, customFooterCode: '  GRADE 4 /  SCIENCE  ' }
  assert.equal(resolveFooterCode(typed), 'GRADE 4 / SCIENCE')
  assert.equal(footerCodeSource(typed), 'manual')
})

test('the full-word style is the one schools print', () => {
  assert.equal(fullStyleFooterCode(form), 'GRADE 4/INTEGRATED SCIENCE/TERM 3/2026')
})

test('the full-word style names a secondary level as a Form', () => {
  assert.equal(fullStyleFooterCode({ ...form, grade: 'G8', subject: 'Biology' }), 'FORM 1/BIOLOGY/TERM 3/2026')
})

test('a part the paper does not state is left out, not printed blank', () => {
  assert.equal(fullStyleFooterCode({ grade: '4', subject: 'English', term: '' , year: 2026 }), 'GRADE 4/ENGLISH/2026')
})

test('a typed footer comes back on reopen; an automatic one does not', () => {
  assert.deepEqual(footerFormFields({ footerCode: 'GRADE 4/ENGLISH', footerCodeSource: 'manual' }),
    { customFooterCode: 'GRADE 4/ENGLISH' })
  assert.deepEqual(footerFormFields({ footerCode: 'G4/English/Term 1/2026', footerCodeSource: 'auto' }), {})
  // Papers saved before the field existed carry no source: their stored code was
  // generated, so it must keep following the paper.
  assert.deepEqual(footerFormFields({ footerCode: 'G4/English/Term 1/2026' }), {})
})

test('a pasted paragraph cannot become the footer', () => {
  assert.equal(cleanFooterCode('x'.repeat(500)).length, FOOTER_CODE_MAX_LENGTH)
})

console.log(`paperFooter: ${passed} passed`)
