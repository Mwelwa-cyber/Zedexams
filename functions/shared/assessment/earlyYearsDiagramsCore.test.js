/**
 * earlyYearsDiagramsCore tests — every early-years figure draws, draws in black
 * line art, escapes what a teacher types, and cannot be made enormous by a typo.
 *
 * Run: node functions/shared/assessment/earlyYearsDiagramsCore.test.js
 */

import assert from 'node:assert/strict'
import {
  EARLY_YEARS_DIAGRAMS, EARLY_PICTURE_NAMES, pictureKey, normalizeLineKind,
} from './earlyYearsDiagramsCore.js'
import {
  getDiagram, renderDiagramSvg, validateDiagramParams, resolveFigureForExport, getCategories,
} from './diagramCatalogCore.js'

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

const KEYS = Object.keys(EARLY_YEARS_DIAGRAMS)
const closed = (svg) => typeof svg === 'string' && svg.startsWith('<svg') && svg.trim().endsWith('</svg>')

test('every early-years figure is in THE catalogue, under its own category', () => {
  assert.ok(KEYS.length >= 9)
  for (const key of KEYS) {
    const entry = getDiagram(key)
    assert.ok(entry, `${key} missing from DIAGRAM_CATALOG`)
    assert.equal(entry.cat, 'Early Years')
    assert.ok(Array.isArray(entry.fields) && entry.fields.length)
  }
  assert.ok(getCategories().includes('Early Years'))
})

test('every figure draws a closed SVG from its defaults and passes the export gate', () => {
  for (const key of KEYS) {
    const svg = renderDiagramSvg(key, {})
    assert.ok(closed(svg), `${key} did not render`)
    assert.ok(closed(resolveFigureForExport(key, {})), `${key} refused by the export gate`)
  }
})

test('the figures ignore the brand tint — black line art for the photocopier', () => {
  for (const key of KEYS) {
    const svg = renderDiagramSvg(key, {}, '#ff0000')
    assert.ok(!svg.toLowerCase().includes('#ff0000'), `${key} picked up the brand colour`)
  }
})

test('what a teacher types is escaped', () => {
  const hostile = '<script>x</script>'
  for (const [key, field] of [['early_trace_text', 'text'], ['early_draw_boxes', 'labels'], ['early_picture', 'label'], ['early_pattern', 'items'], ['early_count', 'picture']]) {
    const svg = renderDiagramSvg(key, { [field]: hostile })
    assert.ok(!svg.includes('<script>'), `${key}.${field} was not escaped`)
  }
})

test('a typo cannot produce a giant figure', () => {
  const chart = renderDiagramSvg('early_number_chart', { from: '1', to: '99999' })
  assert.ok((chart.match(/<rect/g) || []).length <= 120)
  const count = renderDiagramSvg('early_count', { picture: 'star', count: '5000' })
  assert.ok((count.match(/<g transform/g) || []).length <= 20)
  const sum = renderDiagramSvg('early_picture_sum', { first: '400', second: '-3' })
  assert.ok((sum.match(/<g transform/g) || []).length <= 20)
})

test('a backwards number chart is refused for export with a reason the teacher can act on', () => {
  const problems = validateDiagramParams('early_number_chart', { from: '20', to: '1' })
  assert.equal(problems.length, 1)
  assert.match(problems[0].message, /Swap the two numbers/)
  assert.throws(() => resolveFigureForExport('early_number_chart', { from: '20', to: '1' }))
})

test('a number chart leaves out exactly the numbers it is told to', () => {
  const svg = renderDiagramSvg('early_number_chart', { from: '1', to: '20', hide: '3, 12-14' })
  for (const n of [3, 12, 13, 14]) assert.ok(!svg.includes(`>${n}</text>`), `${n} should be blank`)
  for (const n of [1, 2, 4, 11, 15, 20]) assert.ok(svg.includes(`>${n}</text>`), `${n} should print`)
  const empty = renderDiagramSvg('early_number_chart', { from: '1', to: '10', hide: 'all' })
  assert.ok(!/<text/.test(empty), 'an "all" chart is an empty grid to fill')
})

test('tracing draws dotted strokes, and each line kind its own shape', () => {
  const text = renderDiagramSvg('early_trace_text', { text: 'a b' })
  assert.ok(text.includes('stroke-dasharray'), 'letters are dotted')
  assert.ok(text.includes('fill="none"'), 'letters are outlines to trace over, not solid')
  const kinds = ['straight', 'zigzag', 'wavy', 'curves', 'loops', 'steps', 'slant']
  const paths = new Set(kinds.map((k) => (renderDiagramSvg('early_trace_lines', { kinds: k }).match(/ d="([^"]+)"/) || [])[1]))
  assert.equal(paths.size, kinds.length, 'every line kind draws a different path')
  assert.equal(normalizeLineKind('Zig-zag'), 'zigzag')
  assert.equal(normalizeLineKind('waves'), 'wavy')
  assert.equal(normalizeLineKind('nonsense'), null)
})

test('pictures resolve by name and plural; an unknown one prints as the word', () => {
  assert.ok(EARLY_PICTURE_NAMES.includes('apple'))
  assert.equal(pictureKey('Apples'), 'apple')
  assert.equal(pictureKey('mango'), null)
  const svg = renderDiagramSvg('early_picture', { picture: 'mango' })
  assert.ok(svg.includes('>mango</text>'))
})

test('a picture sum shows the sign it was given and an answer box', () => {
  const minus = renderDiagramSvg('early_picture_sum', { first: '5', sign: 'minus', second: '2' })
  assert.ok(minus.includes('>−</text>'))
  assert.ok(minus.includes('>=</text>'))
  assert.ok(renderDiagramSvg('early_picture_sum', {}).includes('>+</text>'))
})

test('a picture row draws the same picture big and small', () => {
  const svg = renderDiagramSvg('early_picture_row', { pictures: 'ball:big, ball:small', letters: 'no' })
  const scales = [...svg.matchAll(/scale\(([\d.]+)\)/g)].map((m) => Number(m[1]))
  assert.equal(scales.length, 2)
  assert.ok(scales[0] > scales[1] * 2)
})

console.log(`earlyYearsDiagramsCore: ${passed} passed`)
