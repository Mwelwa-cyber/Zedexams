#!/usr/bin/env node
/**
 * Guards that the assessment shape allowlist (functions/teacherTools/
 * assessmentShapes.js — a CommonJS mirror the prompt + schema use) never
 * drifts from the real SVG catalog (src/curriculum/diagrams/diagramCatalog.js).
 * Every allowlisted key must exist in the catalog, every listed param must be a
 * real field on that catalog entry, and every key must render a valid SVG.
 * Run: node scripts/test-assessment-shapes.mjs
 */

import { createRequire } from 'node:module'
import assert from 'node:assert'

const require = createRequire(import.meta.url)
const { SHAPE_LIBRARY, EARLY_YEARS_SHAPES, isAllowedShape, earlyYearsDirective } = require('../functions/teacherTools/assessmentShapes.js')
const { validateAssessment } = require('../functions/teacherTools/assessmentSchema.js')
const { DIAGRAM_CATALOG, renderDiagramSvg } = await import('../src/curriculum/diagrams/diagramCatalog.js')

let passed = 0
function ok(name, cond) {
  assert.ok(cond, name)
  passed += 1
  console.log(`  ok  ${name}`)
}

console.log('assessmentShapes ↔ diagramCatalog')

for (const [key, { params }] of Object.entries(SHAPE_LIBRARY)) {
  const entry = DIAGRAM_CATALOG[key]
  assert.ok(entry, `allowlisted shape "${key}" must exist in the diagram catalog`)

  // Every param we advertise to the model must be a real field on the catalog
  // entry (its `fields` are [key, label] pairs) so the model can't be told to
  // set a param the renderer ignores.
  const fieldKeys = new Set(entry.fields.map(([f]) => f))
  for (const p of params) {
    assert.ok(fieldKeys.has(p), `shape "${key}" param "${p}" must be a catalog field`)
  }

  // And it must actually render.
  const svg = renderDiagramSvg(key, entry.defaults, '#1c1612')
  assert.ok(svg && svg.startsWith('<svg') && svg.endsWith('</svg>'), `shape "${key}" must render an SVG`)
}
ok(`all ${Object.keys(SHAPE_LIBRARY).length} allowlisted shapes exist, fields match, and render`, true)

// Early-years figures: same contract — every key the model is told about is a
// real catalogue entry with real fields, and renders.
for (const [key, { params }] of Object.entries(EARLY_YEARS_SHAPES)) {
  const entry = DIAGRAM_CATALOG[key]
  assert.ok(entry, `early-years shape "${key}" must exist in the diagram catalog`)
  assert.strictEqual(entry.cat, 'Early Years', `"${key}" is an Early Years figure`)
  const fieldKeys = new Set(entry.fields.map(([f]) => f))
  for (const p of params) assert.ok(fieldKeys.has(p), `early-years shape "${key}" param "${p}" must be a catalog field`)
  const svg = renderDiagramSvg(key, entry.defaults, '#1c1612')
  assert.ok(svg && svg.startsWith('<svg'), `early-years shape "${key}" must render`)
  assert.ok(isAllowedShape(key), `"${key}" is accepted by the schema`)
}
ok(`all ${Object.keys(EARLY_YEARS_SHAPES).length} early-years figures exist, fields match, and render`, true)

const catalogEarly = Object.entries(DIAGRAM_CATALOG).filter(([, e]) => e.cat === 'Early Years').map(([k]) => k).sort()
ok('every Early Years catalogue figure is offered to the generator', JSON.stringify(catalogEarly) === JSON.stringify(Object.keys(EARLY_YEARS_SHAPES).sort()))
ok('every Early Years figure key starts with early_ (aiPaperToSections relies on it)', catalogEarly.every((k) => k.startsWith('early_')))
ok('early-years figures are NOT in the reference every paper carries', !Object.keys(EARLY_YEARS_SHAPES).some((k) => k in SHAPE_LIBRARY))
const directive = earlyYearsDirective()
ok('the early-years directive names every figure', Object.keys(EARLY_YEARS_SHAPES).every((k) => directive.includes(k)))

{
  const raw = { header: { title: 'T', totalMarks: 3 }, sections: [{ questions: [
    { type: 'structured', prompt: 'Trace the letters.', marks: 2, answer: '', visual: { kind: 'shape', libraryKey: 'early_trace_text', params: { text: 'a b' } } },
    { type: 'short_answer', prompt: 'Count to 10.', marks: 1, answer: 'Counts 1-10', oral: true, teacherScript: 'Count aloud from 1 to 10.' },
  ] }] }
  const out = validateAssessment(raw).value
  const [q1, q2] = out.sections[0].questions
  ok('an early-years figure survives the schema as an exact shape', q1.visual && q1.visual.kind === 'shape' && q1.visual.libraryKey === 'early_trace_text')
  ok('an oral item and its script survive the schema', q2.oral === true && q2.teacherScript === 'Count aloud from 1 to 10.')
  ok('a non-oral item carries neither field', !('oral' in q1) && !('teacherScript' in q1))
}

console.log(`assessmentShapes: ${passed} checks passed`)
