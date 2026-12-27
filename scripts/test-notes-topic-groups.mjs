// Run: npm run test:notes-topic-groups  (also via npm run test:all)
//
// A subject's notes under their topics. The grouping rules on small lists,
// then the Grade 7 notes the site ships with, through the subject screen's
// real order: every note is shown once, under the topic that screen names.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as order from '../src/features/learnerHome/lib/subjectProgressCore.js'
import { groupByTopic, noteTopics } from '../src/features/notes/lib/topicGroups.js'
import { assignNoteTerms } from '../src/features/notes/lib/hubTerms.js'
import { sortTopicRows } from '../src/features/notes/lib/topicList.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}
const ids = (list) => list.map((r) => r.id)
const topicMap = (o) => new Map(Object.entries(o).map(([id, topic]) => [id, { topic, icon: null }]))

console.log('\nnotes topic groups')

test('rows go under their topic, in the order they came', () => {
  const rows = ['a', 'b', 'c'].map((id) => ({ id }))
  const { groups, more, named } = groupByTopic(rows, topicMap({ a: 'Health', b: 'Health', c: 'Environment' }))
  assert.deepEqual(groups.map((g) => [g.heading, ids(g.rows)]), [['Health', ['a', 'b']], ['Environment', ['c']]])
  assert.deepEqual(more, [])
  assert.equal(named, true)
})

test('a term with one topic still names it', () => {
  const { groups } = groupByTopic([{ id: 'a' }, { id: 'b' }], topicMap({ a: 'Plants', b: 'Plants' }))
  assert.deepEqual(groups.map((g) => g.heading), ['Plants'])
})

test('topics that do not sit together give one plain list, in order', () => {
  const rows = ['a', 'b', 'c', 'x'].map((id) => ({ id }))
  const { groups, more, named } = groupByTopic(rows, topicMap({ a: 'Structure', b: 'Writing', c: 'Structure' }))
  assert.deepEqual(groups.map((g) => [g.heading, ids(g.rows)]), [[null, ['a', 'b', 'c', 'x']]])
  assert.deepEqual(more, [])
  assert.equal(named, false)
})

test('a note of no topic is kept, after the topics', () => {
  const { groups, more } = groupByTopic([{ id: 'x' }, { id: 'a' }], topicMap({ a: 'Health' }))
  assert.deepEqual(ids(groups[0].rows), ['a'])
  assert.deepEqual(ids(more), ['x'])
})

test('no topics known: the plain list, nothing lost', () => {
  const rows = [{ id: 'a' }, { id: 'b' }]
  assert.deepEqual(groupByTopic(rows, new Map()).groups, [{ heading: null, rows }])
  assert.deepEqual(groupByTopic([], new Map()).groups, [])
  assert.equal(noteTopics({ rows: [{ id: 'a', title: '1.1 A' }], subject: 'science', grade: 7, order: null }).size, 0)
})

test('an order that fails leaves the plain list', () => {
  const broken = { subjectIdOf: () => 'x', orderSubjectNotes: () => { throw new Error('boom') } }
  assert.equal(noteTopics({ rows: [{ id: 'a', title: '1.1 A' }], subject: 'x', grade: 7, order: broken }).size, 0)
})

test('an unplaced numbered note joins its number’s topic only when that is one topic', () => {
  const placing = (strands) => ({
    subjectIdOf: (s) => s,
    orderSubjectNotes: ({ notes }) => notes.filter((n) => strands[n.id]).map((n) => ({ id: n.id, strand: strands[n.id], icon: null })),
  })
  const rows = [{ id: 'a', title: '1.1 A' }, { id: 'b', title: '1.2 B' }, { id: 'new', title: '1.3 New' }]
  const topicOf = (strands) => noteTopics({ rows, subject: 'x', grade: 7, order: placing(strands) }).get('new')?.topic
  assert.equal(topicOf({ a: 'Health', b: 'Health' }), 'Health')
  assert.equal(topicOf({ a: 'Speaking', b: 'Reading' }), undefined)
})

// ── The Grade 7 notes, through the subject screen's real order ──────────
const seed = JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8')).notes
const all = seed.map((n) => ({ id: n.seedKey, seedKey: n.seedKey, subject: n.subject, title: n.title, rawTerm: null }))
const terms = assignNoteTerms({ rows: all, grade: 7, order })
const view = (subject, term) => {
  const mine = all.filter((r) => r.subject === subject)
  const topics = noteTopics({ rows: mine, subject, grade: 7, order })
  const rows = sortTopicRows(mine.filter((r) => terms.get(r.id) === term))
  return { rows, topics, ...groupByTopic(rows, topics) }
}

test('Integrated Science Term 1 reads as it does on the subject screen', () => {
  const { groups, more, topics } = view('Integrated Science', 1)
  assert.deepEqual(groups.map((g) => [g.heading, g.rows.map((r) => r.title)]), [
    ['Human Body', ['1.1 The Digestive System']],
    ['Health', ['2.1 Diseases', '2.2 Fruits']],
    ['Environment', ['3.1 Separating Substances', '3.2 Water Supply Systems']],
  ])
  assert.deepEqual(more, [])
  assert.equal(topics.get('g7sci_n_2_1').icon, '🦠')
})

test('Mathematics is grouped by its seed numbers, having none in its titles', () => {
  assert.deepEqual(view('Mathematics', 1).groups.map((g) => [g.heading, g.rows.length]), [['Fractions', 5], ['Ratio and Proportion', 3]])
})

test('every Grade 7 note of a term is shown exactly once, in every subject', () => {
  let shown = 0
  for (const subject of new Set(all.map((r) => r.subject))) {
    for (const term of [1, 2, 3]) {
      const { rows, groups, more } = view(subject, term)
      const out = [...groups.flatMap((g) => g.rows), ...more]
      assert.deepEqual(ids(out).sort(), ids(rows).sort(), `${subject} Term ${term}`)
      shown += out.length
    }
  }
  assert.equal(shown, [...terms.values()].filter((t) => t != null).length)
})

console.log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`)
