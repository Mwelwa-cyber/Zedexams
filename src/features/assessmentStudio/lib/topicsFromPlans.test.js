/**
 * Topics from the teacher's own scheme and record of work (T3-27).
 *
 * Run: node src/features/assessmentStudio/lib/topicsFromPlans.test.js
 */
import assert from 'node:assert/strict'
import { topicNameKey, topicsFromPlans } from './topicsFromPlans.js'

const doc = (id, { grade = 'G5', subject = 'integrated_science', term = 2, topics = [], at = 1 } = {}) => ({
  id,
  inputs: { grade, subject, term },
  createdAt: { seconds: at },
  output: { header: { grade, subject, term }, weeks: topics.map((topic, i) => ({ week: i + 1, topic })) },
})
const topicOptions = ['5.5 MATERIALS AND ENERGY', '5.1 The Human Body', 'Plants & Animals']
const ask = (over) => topicsFromPlans({
  grade: '5', subject: 'integrated_science', term: '2', topicOptions, ...over,
})

assert.equal(topicNameKey('5.1 The Human Body'), topicNameKey('the human body'))
assert.equal(topicNameKey('Plants & Animals'), topicNameKey('Plants and animals (cont.)'))

// The syllabus list's own names come back, once each, in the scheme's order.
const both = ask({
  schemes: [doc('s', { topics: ['Materials and energy', 'Materials and energy (continued)', 'Revision', 'Mid-term test', 'Local crafts'] })],
  records: [doc('r', { topics: ['The human body; Plants and animals'] })],
})
assert.deepEqual(both.topics, ['5.5 MATERIALS AND ENERGY', '5.1 The Human Body', 'Plants & Animals'])
assert.deepEqual(both.sources, ['scheme', 'record'])
assert.deepEqual(both.notOnSyllabus, ['Local crafts'])

// The newest one for this class, subject and term, and never another's.
const newest = ask({ schemes: [
  doc('old', { at: 10, topics: ['The human body'] }), doc('new', { at: 20, topics: ['Plants and animals'] }),
] })
assert.deepEqual(newest.topics, ['Plants & Animals'])
for (const wrong of [{ grade: 'G6' }, { subject: 'mathematics' }, { term: 1 }]) {
  const none = ask({ schemes: [doc('x', { ...wrong, topics: ['The human body'] })] })
  assert.deepEqual([none.sources, none.topics], [[], []], JSON.stringify(wrong))
}
// Form 1 is stored in two ways.
assert.deepEqual(ask({
  grade: 'G8', schemes: [doc('f', { grade: 'Form 1', topics: ['The human body'] })],
}).topics, ['5.1 The Human Body'])
assert.deepEqual(ask({ schemes: [{ id: 'broken' }, null, doc('empty')] }).topics, [])

console.log('✓ topics from plans')
