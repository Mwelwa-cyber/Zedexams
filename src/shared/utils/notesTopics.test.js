import assert from 'node:assert/strict'
import {
  noteSection, noteTopicLabel, isTopicNote, subjectsFromNotes, mergeTopicSubjects,
  studyTopicLink, topicsOfSubject,
} from './notesTopics.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

test('a note title loses its section number', () => {
  assert.equal(noteTopicLabel('4.2 Pollination and Fertilisation'), 'Pollination and Fertilisation')
  assert.equal(noteTopicLabel('1.1  The Digestive System'), 'The Digestive System')
  assert.equal(noteTopicLabel('Direct Proportion'), 'Direct Proportion')
  assert.equal(noteSection('4.10 Seeds'), '4.10')
  assert.equal(noteSection('Seeds'), '')
})

test('study-skills notes are not topics', () => {
  assert.equal(isTopicNote({ title: 'How to Study & Exam Tips' }), false)
  assert.equal(isTopicNote({ title: '3.8 Exam Skills and Revision' }), false)
  assert.equal(isTopicNote({ title: '' }), false)
  assert.equal(isTopicNote({ title: '2.1 Diseases' }), true)
})

test('notes become subjects with topics in section order', () => {
  const subjects = subjectsFromNotes([
    { id: 'n3', subject: 'Integrated Science', title: '4.10 Late Topic' },
    { id: 'n1', subject: 'Integrated Science', title: '4.2 Pollination and Fertilisation' },
    { id: 'n2', subject: 'Integrated Science', title: '4.9 Seeds' },
    { id: 'tips', subject: 'Integrated Science', title: 'How to Study & Exam Tips' },
    { id: 'm1', subject: 'Mathematics', title: 'Direct Proportion' },
    { id: 'dup', subject: 'Mathematics', title: '1.1 Direct Proportion' },
  ])
  assert.deepEqual(subjects.map((s) => s.slug), ['integrated-science', 'mathematics'])
  const sci = subjects[0]
  assert.deepEqual(sci.topics.map((t) => t.label), ['Pollination and Fertilisation', 'Seeds', 'Late Topic'])
  assert.equal(sci.topics[0].key, 'pollination-and-fertilisation')
  assert.equal(sci.topics[0].noteId, 'n1')
  // The first note with a topic name wins.
  assert.equal(subjects[1].topics.length, 1)
})

test('the catalog and the notes merge into one list', () => {
  const notes = subjectsFromNotes([
    { id: 'n1', subject: 'Integrated Science', title: '2.1 Diseases' },
    { id: 'n2', subject: 'Integrated Science', title: '2.2 Fruits' },
  ])
  const catalog = [
    { subject: 'Integrated Science', slug: 'integrated-science', topics: [
      { key: 'diseases', label: 'Diseases', count: 12, freeCount: 8 },
      { key: 'the-skeleton', label: 'The Skeleton', count: 6, freeCount: 6 },
    ] },
    { subject: 'Social Studies', slug: 'social-studies', topics: [{ key: 'maps', label: 'Maps', count: 5, freeCount: 5 }] },
  ]
  const merged = mergeTopicSubjects(catalog, notes)
  const sci = merged.find((s) => s.slug === 'integrated-science')
  const diseases = sci.topics.find((t) => t.key === 'diseases')
  assert.equal(diseases.count, 12)
  assert.equal(diseases.noteId, 'n1')
  assert.equal(sci.topics.find((t) => t.key === 'fruits').count, 0)
  assert.equal(sci.topics.find((t) => t.key === 'the-skeleton').fromNotes, false)
  assert.ok(merged.find((s) => s.slug === 'social-studies'))
  // Nothing at all: no subjects.
  assert.deepEqual(mergeTopicSubjects(null, null), [])
})

test('a topic chosen by name links to its page only when that page lists it', () => {
  const list = mergeTopicSubjects([], subjectsFromNotes([
    { id: 'n1', subject: 'Mathematics', title: '2.1 Decimals' },
    { id: 'n2', subject: 'Integrated Science', title: '2.1 Diseases' },
  ]))
  const link = (subjects, topic) => studyTopicLink(list, { subjects, topic })
  assert.equal(link(['mathematics', 'Mathematics'], 'Decimals'), '/study-topic?subject=mathematics&topic=decimals')
  assert.equal(link(['mathematics'], 'Unit 2: Decimals'), '/study-topic?subject=mathematics&topic=decimals')
  assert.equal(link(['mathematics'], '2.1 Decimals'), '/study-topic?subject=mathematics&topic=decimals')
  // The curriculum id and the stored name differ; either finds the subject.
  assert.equal(link(['science', 'Integrated Science'], 'Diseases'), '/study-topic?subject=integrated-science&topic=diseases')
  // Not listed, a near match, another subject's topic, no topic, no list.
  assert.equal(link(['mathematics'], 'Unit 1: Fractions'), null)
  assert.equal(link(['mathematics'], 'Decimal'), null)
  assert.equal(link(['mathematics'], 'Diseases'), null)
  assert.equal(link(['mathematics'], ''), null)
  assert.equal(studyTopicLink(null, { subjects: ['mathematics'], topic: 'Decimals' }), null)
  assert.deepEqual(topicsOfSubject(list, ['science', 'Integrated Science']).map((t) => t.label), ['Diseases'])
  assert.deepEqual(topicsOfSubject(list, ['english']), [])
})

console.log(`notes-topics: ${passed} tests passed`)
