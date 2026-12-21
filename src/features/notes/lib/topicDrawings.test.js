// Run: npm run test:notes-topic-drawings  (also via npm run test:all)
//
// Which small drawing each topic on the Notes subject page shows, and which
// subject cards carry the faint drawings behind them (Maths only, 2026-12-21).

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { TOPIC_DRAWING_KINDS, hasSubjectCardArt, titleKey, topicDrawingKind } from './topicDrawings.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

const seed = JSON.parse(fs.readFileSync(new URL('../seed/grade7Seed.json', import.meta.url), 'utf8'))
const mathsNotes = seed.notes.filter((n) => /math/i.test(String(n.subject)))

test('every Grade 7 Maths note in the bundle has a drawing, by seed key and by title alone', () => {
  assert.ok(mathsNotes.length >= 8, 'the bundle still holds the Maths notes')
  for (const n of mathsNotes) {
    assert.ok(topicDrawingKind('mathematics', n), `no drawing for ${n.seedKey}`)
    assert.ok(topicDrawingKind('mathematics', { title: n.title }), `no drawing for the title "${n.title}"`)
  }
})

test('a fraction topic gets its fraction, a proportion topic its graph', () => {
  assert.equal(topicDrawingKind('mathematics', { title: 'Addition of Fractions' }), 'add')
  assert.equal(topicDrawingKind('mathematics', { title: '1.3 Subtraction of Fractions' }), 'sub')
  assert.equal(topicDrawingKind('mathematics', { title: 'Inverse / Indirect Proportion' }), 'inverse')
  assert.equal(topicDrawingKind('mathematics', { seedKey: 'g7math_n_4_3', title: 'Renamed' }), 'graphs')
})

test('every drawing named is one the component draws', () => {
  for (const n of mathsNotes) assert.ok(TOPIC_DRAWING_KINDS.includes(topicDrawingKind('mathematics', n)))
  const src = fs.readFileSync(new URL('../components/TopicDrawings.jsx', import.meta.url), 'utf8')
  for (const kind of TOPIC_DRAWING_KINDS) assert.match(src, new RegExp(`\\n  ${kind}: <>`), `TopicDrawings.jsx draws ${kind}`)
})

test('other subjects keep their number badge, and only Maths gets the card drawings', () => {
  assert.equal(topicDrawingKind('english', { title: 'Addition of Fractions' }), null)
  assert.equal(topicDrawingKind('science', { title: '1.1 The Digestive System' }), null)
  assert.equal(topicDrawingKind('mathematics', { title: 'A topic with no drawing yet' }), null)
  assert.equal(hasSubjectCardArt('mathematics'), true)
  assert.equal(hasSubjectCardArt('science'), false)
})

test('a title is matched without its number or punctuation', () => {
  assert.equal(titleKey('  4.2 Inverse / Indirect Proportion '), 'inverse indirect proportion')
})

console.log(`\n${pass} passed${process.exitCode ? ' — FAILURES above' : ''}`)
