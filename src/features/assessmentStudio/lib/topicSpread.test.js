/**
 * topicSpread tests — neighbouring questions on one topic are reported, and
 * the fix re-orders only standalone questions of one kind inside one section,
 * around every fixed point.
 *
 * Run: node src/features/assessmentStudio/lib/topicSpread.test.js
 */

import assert from 'node:assert/strict'
import {
  analyseTopicSpread,
  topicSpreadWarnings,
  planTopicMix,
  describeTopicMixResult,
} from './topicSpread.js'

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
function q(topic, extra = {}) {
  seq += 1
  return { id: `s${seq}`, kind: 'standalone', question: { localId: `q${seq}`, type: 'mcq', topic, partId: null, ...extra } }
}
const topics = (sections) => sections
  .filter((s) => s.question)
  .map((s) => s.question.topic)

function adjacentRepeats(list) {
  let n = 0
  for (let i = 1; i < list.length; i += 1) if (list[i] && list[i] === list[i - 1]) n += 1
  return n
}

test('a run of neighbours on one topic is reported', () => {
  const sections = [q('Fractions'), q('Fractions'), q('Fractions'), q('Decimals'), q('Shapes')]
  const a = analyseTopicSpread(sections)
  assert.deepEqual(a.runs, [{ topic: 'Fractions', numbers: [1, 2, 3] }])
  const [w] = topicSpreadWarnings(a)
  assert.equal(w.severity, 'info')
  assert.match(w.message, /Questions 1–3 are all on Fractions/)
})

test('topic names are compared without case or spacing differences', () => {
  const a = analyseTopicSpread([q('Fractions'), q(' fractions '), q('Shapes')])
  assert.equal(a.runs.length, 1)
})

test('an untagged paper makes no claim either way', () => {
  const a = analyseTopicSpread([q(''), q(''), q('')])
  assert.equal(a.checkable, false)
  assert.deepEqual(topicSpreadWarnings(a), [])
})

test('questions inside one passage are never a run', () => {
  const passage = {
    id: 'p', kind: 'passage',
    passage: { id: 'pp', questions: [{ localId: 'a', topic: 'Reading' }, { localId: 'b', topic: 'Reading' }] },
  }
  const a = analyseTopicSpread([q('Grammar'), passage, q('Spelling')])
  assert.equal(a.mixed, true)
})

test('neighbours in different sections are not a run', () => {
  const a = analyseTopicSpread([q('Fractions', { partId: 'A' }), q('Fractions', { partId: 'B' })])
  assert.equal(a.mixed, true)
})

test('the fix separates topics wherever the counts allow', () => {
  const sections = ['F', 'F', 'F', 'D', 'D', 'S'].map((t) => q(t))
  const result = planTopicMix(sections)
  const after = topics(result.sections)
  assert.equal(adjacentRepeats(after), 0, after.join(''))
  assert.deepEqual([...after].sort(), ['D', 'D', 'F', 'F', 'F', 'S'], 'nothing gained or lost')
  assert.equal(result.after.mixed, true)
  assert.match(describeTopicMixResult(result), /Re-ordered \d+ questions/)
})

test('ties keep the teacher’s order', () => {
  const sections = ['F', 'F', 'D', 'D'].map((t) => q(t))
  assert.deepEqual(topics(planTopicMix(sections).sections), ['F', 'D', 'F', 'D'])
})

test('one topic too big to separate is reduced, not looped on', () => {
  const sections = ['F', 'F', 'F', 'F', 'D'].map((t) => q(t))
  const result = planTopicMix(sections)
  assert.ok(adjacentRepeats(topics(result.sections)) < adjacentRepeats(topics(sections)))
  assert.equal(result.after.mixed, false)
  assert.match(describeTopicMixResult(result), /A few repeats are left/)
})

test('passages, page breaks and locked questions do not move, and nothing crosses them', () => {
  const pagebreak = { id: 'pb', kind: 'pagebreak' }
  const locked = q('F', { locked: true })
  const passage = { id: 'p', kind: 'passage', passage: { id: 'pp', questions: [{ localId: 'z', topic: 'R' }] } }
  const sections = [q('F'), q('F'), q('F'), q('D'), pagebreak, locked, q('D'), passage, q('S'), q('S')]
  const result = planTopicMix(sections)
  assert.equal(result.sections[4], pagebreak)
  assert.equal(result.sections[5], locked)
  assert.equal(result.sections[7], passage)
  const firstBlock = result.sections.slice(0, 4).map((s) => s.question.topic).sort()
  assert.deepEqual(firstBlock, ['D', 'F', 'F', 'F'])
})

test('questions of different types never trade places', () => {
  const sections = [
    q('F'), q('F'), q('D'),
    q('F', { type: 'short_answer' }), q('F', { type: 'short_answer' }), q('D', { type: 'short_answer' }),
  ]
  const result = planTopicMix(sections)
  assert.deepEqual(result.sections.map((s) => s.question.type),
    ['mcq', 'mcq', 'mcq', 'short_answer', 'short_answer', 'short_answer'])
})

test('untagged questions keep their exact slot', () => {
  const sections = [q('F'), q(''), q('F'), q('F'), q('D'), q('D')]
  const result = planTopicMix(sections)
  assert.equal(result.sections[1], sections[1])
})

test('a paper already mixed comes back as the same array', () => {
  const sections = ['F', 'D', 'F', 'S'].map((t) => q(t))
  const result = planTopicMix(sections)
  assert.equal(result.sections, sections)
  assert.match(describeTopicMixResult(result), /already mixed/)
})

test('moved questions report their old and new numbers', () => {
  const sections = ['F', 'F', 'D'].map((t) => q(t))
  const result = planTopicMix(sections)
  assert.deepEqual(result.moved.map((m) => [m.from, m.to]).sort(), [[2, 3], [3, 2]])
})

console.log(`topicSpread: ${passed} passed`)
