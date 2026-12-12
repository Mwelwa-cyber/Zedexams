/**
 * earlyYearsBlocks tests — every preset points at a figure the catalogue can
 * draw, prints no ruled lines, and hands out a fresh copy each time.
 *
 * Run: node src/features/assessmentStudio/lib/earlyYearsBlocks.test.js
 */

import assert from 'node:assert/strict'
import { EARLY_YEARS_BLOCKS, earlyYearsQuestion, isEarlyYearsBlockKey } from './earlyYearsBlocks.js'
import { renderDiagramSvg, validateDiagramParams } from '../../../curriculum/diagrams/diagramCatalog.js'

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

test('every preset is a structured question with no ruled lines', () => {
  for (const b of EARLY_YEARS_BLOCKS) {
    const q = earlyYearsQuestion(b.key)
    assert.equal(q.type, 'diagram', b.key)
    assert.equal(q.answerFormat, 'none', b.key)
    assert.ok(q.text && q.marks > 0, b.key)
  }
})

test("every preset's figure draws and passes its own checks", () => {
  for (const b of EARLY_YEARS_BLOCKS) {
    const q = earlyYearsQuestion(b.key)
    if (!q.imageDiagram) continue
    const svg = renderDiagramSvg(q.imageDiagram.libraryKey, q.imageDiagram.params)
    assert.ok(svg && svg.startsWith('<svg'), `${b.key} figure did not draw`)
    assert.deepEqual(validateDiagramParams(q.imageDiagram.libraryKey, q.imageDiagram.params), [], b.key)
  }
})

test('oral presets are marked oral', () => {
  assert.equal(earlyYearsQuestion('early_count_chart').oral, true)
  assert.equal(earlyYearsQuestion('early_oral').oral, true)
  assert.equal(earlyYearsQuestion('early_trace_lines').oral, undefined)
})

test('each call is a fresh copy — editing one inserted block cannot change the next', () => {
  const a = earlyYearsQuestion('early_picture_sum')
  a.imageDiagram.params.first = '9'
  assert.equal(earlyYearsQuestion('early_picture_sum').imageDiagram.params.first, '3')
})

test('keys are recognised, others are not', () => {
  assert.equal(isEarlyYearsBlockKey('early_pattern'), true)
  assert.equal(isEarlyYearsBlockKey('mcq'), false)
  assert.equal(earlyYearsQuestion('nope'), null)
})

console.log(`earlyYearsBlocks: ${passed} passed`)
