// Run: npm run test:hub-terms  (also via npm run test:all)
//
// Which term each note sits under on the Notes hub (subject → term → notes).

import assert from 'node:assert/strict'
import { assignNoteTerms, parseTerm, topicNumberOf } from './hubTerms.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

// Stand-in for the subject screen's order (features/learnerHome, reached
// only through its front door): it places exactly the notes in `placed`.
const orderPlacing = (placed) => ({
  subjectIdOf: (s) => String(s || '').toLowerCase(),
  orderSubjectNotes: ({ notes = [] }) => notes
    .filter((n) => placed[n.id] != null)
    .map((n) => ({ id: n.id, term: placed[n.id] })),
})
const row = (id, title, subject, term) => ({ id, title, subject, term })

console.log('\nhub terms')

test('parseTerm reads the stored shapes and nothing else', () => {
  assert.equal(parseTerm('2'), 2)
  assert.equal(parseTerm(3), 3)
  assert.equal(parseTerm('Term 1'), 1)
  assert.equal(parseTerm(''), null)
  assert.equal(parseTerm('4'), null)
  assert.equal(parseTerm(null), null)
})

test('topicNumberOf reads the topic number off a numbered title', () => {
  assert.equal(topicNumberOf('1.2 How Government Works'), '1')
  assert.equal(topicNumberOf('12.3 Something'), '12')
  assert.equal(topicNumberOf('How to Study'), null)
})

test('a note’s own term wins over the order', () => {
  const m = assignNoteTerms({ rows: [row('a', '1.4 Nouns', 'english', '3')], grade: 7, order: orderPlacing({ a: 1 }) })
  assert.equal(m.get('a'), 3)
})

test('otherwise the term comes from the subject screen’s order', () => {
  const m = assignNoteTerms({
    rows: [row('s1', '2.2 Fruits', 'Integrated Science'), row('s2', '4.3 Fruits and Seeds', 'Integrated Science')],
    grade: '7',
    order: orderPlacing({ s1: 1, s2: 2 }),
  })
  assert.deepEqual(Object.fromEntries(m), { s1: 1, s2: 2 })
})

test('an unplaced numbered note joins its topic when that topic sits in one term', () => {
  // As with Grade 7 Social Studies today: the derived plan places 1.4 and
  // 1.5 in Term 1 and cannot place 1.1.
  const m = assignNoteTerms({
    rows: [
      row('g1', '1.1 What is Democracy?', 'Social Studies'),
      row('g4', '1.4 Government Ministries', 'Social Studies'),
      row('g5', '1.5 The Constitution', 'Social Studies'),
    ],
    grade: '7',
    order: orderPlacing({ g4: 1, g5: 1 }),
  })
  assert.deepEqual(Object.fromEntries(m), { g1: 1, g4: 1, g5: 1 })
})

test('no guess when the topic is split across terms', () => {
  const m = assignNoteTerms({
    rows: [row('a', '4.1 A', 'X'), row('b', '4.2 B', 'X'), row('c', '4.3 C', 'X')],
    grade: '7',
    order: orderPlacing({ a: 2, b: 3 }),
  })
  assert.equal(m.get('c'), null)
})

test('a note with nothing to go on stays unplaced, and no order still works', () => {
  const m = assignNoteTerms({
    rows: [row('t', 'How to Study & Exam Tips', 'Science'), row('x', '1.1 A', 'Science', '1'), row('y', '1.2 B', 'Science')],
    grade: '7',
    order: null,
  })
  assert.equal(m.get('t'), null)
  assert.equal(m.get('x'), 1)
  assert.equal(m.get('y'), 1)
})

test('an order that throws is ignored, not fatal', () => {
  const m = assignNoteTerms({
    rows: [row('a', '1.1 A', 'X')],
    grade: '7',
    order: { subjectIdOf: () => 'x', orderSubjectNotes: () => { throw new Error('boom') } },
  })
  assert.equal(m.get('a'), null)
})

console.log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`)
