/**
 * Tests for removeUndo — what the Quiz Editor records when a card is removed
 * and how it puts it back.
 *
 * Plain `node` (auto-discovered via the test:remove-undo key).
 * Run: npm run test:remove-undo
 */
import assert from 'node:assert/strict'
import {
  UNDO_WINDOW_MS,
  sectionRemoval,
  passageQuestionRemoval,
  describeRemoval,
  patchPassageQuestion,
  restoreRemoved,
  withoutIds,
} from './removeUndo.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const q = (key, saved = true) => ({ localId: `l-${key}`, _id: saved ? `id-${key}` : null, text: key })
const standalone = (key, saved = true) => ({ id: `s-${key}`, kind: 'standalone', question: q(key, saved) })
const passage = (key, questions) => ({ id: `p-${key}`, kind: 'passage', passage: { id: `p-${key}`, questions } })
const ids = sections => sections.map(s => s.id)
const remove = (sections, index) => sections.filter((_, i) => i !== index)
const removePq = (sections, si, qi) => sections.map((s, i) => (
  i === si ? { ...s, passage: { ...s.passage, questions: s.passage.questions.filter((_, j) => j !== qi) } } : s
))

console.log('removeUndo')

test('the bar stays long enough to reach', () => {
  assert.ok(UNDO_WINDOW_MS >= 5000)
})

test('a removed question goes back to the same place', () => {
  const sections = [standalone('a'), standalone('b'), standalone('c')]
  const step = sectionRemoval(sections, 1, { 'l-b': 2 })
  assert.equal(step.label, 'Question 2 removed')
  assert.deepEqual(step.ids, ['id-b'])
  const result = restoreRemoved(remove(sections, 1), [step])
  assert.deepEqual(ids(result.sections), ['s-a', 's-b', 's-c'])
  assert.equal(result.sections[1], sections[1], 'the very same card, pictures and answer included')
  assert.deepEqual(result.restoredIds, ['id-b'])
})

test('first and last positions', () => {
  const sections = [standalone('a'), standalone('b'), standalone('c')]
  for (const index of [0, 2]) {
    const step = sectionRemoval(sections, index)
    assert.deepEqual(ids(restoreRemoved(remove(sections, index), [step]).sections), ['s-a', 's-b', 's-c'])
  }
})

test('a question never saved queues nothing for deletion', () => {
  const step = sectionRemoval([standalone('a', false)], 0)
  assert.deepEqual(step.ids, [])
  assert.equal(step.label, 'Question removed', 'no number known → no number claimed')
})

test('nothing at that index → nothing to undo', () => {
  assert.equal(sectionRemoval([standalone('a')], 5), null)
  assert.equal(sectionRemoval(null, 0), null)
  assert.equal(passageQuestionRemoval([standalone('a')], 0, 0), null)
  assert.equal(passageQuestionRemoval([passage('x', [])], 0, 0), null)
})

test('a whole passage comes back with every question', () => {
  const sections = [standalone('a'), passage('x', [q('x1'), q('x2', false), q('x3')]), standalone('b')]
  const step = sectionRemoval(sections, 1)
  assert.equal(step.label, 'Passage and 3 questions removed')
  assert.deepEqual(step.ids, ['id-x1', 'id-x3'], 'only saved questions are queued')
  const result = restoreRemoved(remove(sections, 1), [step])
  assert.deepEqual(result.sections, sections)
  assert.deepEqual(result.restoredIds, ['id-x1', 'id-x3'])
})

test('passage wording for one and for no questions', () => {
  assert.equal(sectionRemoval([passage('x', [q('x1')])], 0).label, 'Passage and 1 question removed')
  assert.equal(sectionRemoval([passage('x', [])], 0).label, 'Passage removed')
})

test('a question inside a passage goes back to its place', () => {
  const sections = [standalone('a'), passage('x', [q('x1'), q('x2'), q('x3')])]
  const step = passageQuestionRemoval(sections, 1, 1, { 'l-x2': 3 })
  assert.equal(step.label, 'Question 3 removed')
  const result = restoreRemoved(removePq(sections, 1, 1), [step])
  assert.deepEqual(result.sections[1].passage.questions.map(x => x.localId), ['l-x1', 'l-x2', 'l-x3'])
  assert.equal(result.sections[0], sections[0], 'other sections are untouched')
})

test('the passage is found by id, even after it moved', () => {
  const sections = [standalone('a'), passage('x', [q('x1'), q('x2')])]
  const step = passageQuestionRemoval(sections, 1, 0)
  const moved = removePq(sections, 1, 0).reverse()
  const result = restoreRemoved(moved, [step])
  assert.deepEqual(result.sections[0].passage.questions.map(x => x.localId), ['l-x1', 'l-x2'])
})

test('a passage question whose passage is gone stays removed and stays queued', () => {
  const sections = [standalone('a'), passage('x', [q('x1')])]
  const step = passageQuestionRemoval(sections, 1, 0)
  const result = restoreRemoved([standalone('a')], [step])
  assert.equal(result.restoredCount, 0)
  assert.equal(result.skippedCount, 1)
  assert.deepEqual(result.restoredIds, [], 'its id must not leave the deletion queue')
})

test('undoing twice never inserts a second copy', () => {
  const sections = [standalone('a'), standalone('b')]
  const step = sectionRemoval(sections, 0)
  const once = restoreRemoved(remove(sections, 0), [step])
  const twice = restoreRemoved(once.sections, [step])
  assert.equal(twice.restoredCount, 0)
  assert.deepEqual(ids(twice.sections), ['s-a', 's-b'])
  const pSections = [passage('x', [q('x1'), q('x2')])]
  const pStep = passageQuestionRemoval(pSections, 0, 0)
  assert.equal(restoreRemoved(pSections, [pStep]).restoredCount, 0)
})

test('an index past the end lands at the end', () => {
  const sections = [standalone('a'), standalone('b'), standalone('c')]
  const step = sectionRemoval(sections, 2)
  const result = restoreRemoved([standalone('a')], [step])
  assert.deepEqual(ids(result.sections), ['s-a', 's-c'])
})

test('bulk delete (highest index first) is undone as one, in place', () => {
  const sections = ['a', 'b', 'c', 'd', 'e'].map(k => standalone(k))
  // The editor removes selected cards 4, 2, 0 against one snapshot.
  const steps = [4, 2, 0].map(index => sectionRemoval(sections, index))
  assert.equal(describeRemoval(steps), '3 questions removed')
  const left = sections.filter((_, i) => ![4, 2, 0].includes(i))
  const result = restoreRemoved(left, steps)
  assert.deepEqual(ids(result.sections), ids(sections))
  assert.deepEqual([...result.restoredIds].sort(), ['id-a', 'id-c', 'id-e'])
})

test('describeRemoval', () => {
  assert.equal(describeRemoval([]), '')
  assert.equal(describeRemoval([sectionRemoval([standalone('a')], 0, { 'l-a': 7 })]), 'Question 7 removed')
})

test('withoutIds takes back only the restored ids', () => {
  assert.deepEqual(withoutIds(['x', 'id-a', 'y', 'id-b'], ['id-a', 'id-b']), ['x', 'y'])
  const queue = ['x']
  assert.equal(withoutIds(queue, []), queue)
})

test('a card whose Part was deleted meanwhile comes back outside any Part', () => {
  const card = standalone('a')
  card.question.partId = 'p2'
  const step = sectionRemoval([card], 0)
  assert.equal(restoreRemoved([], [step], [{ id: 'p1' }]).sections[0].question.partId, null)
  assert.equal(restoreRemoved([], [step], [{ id: 'p2' }]).sections[0].question.partId, 'p2')
  const story = { ...passage('x', [{ ...q('x1'), partId: 'p2' }]), partId: 'p2' }
  const back = restoreRemoved([], [sectionRemoval([story], 0)], []).sections[0]
  assert.equal(back.partId, null)
  assert.equal(back.passage.questions[0].partId, null)
  assert.equal(card.question.partId, 'p2')
})

test('a card removed during an upload does not come back stuck on "uploading"', () => {
  const card = standalone('a')
  Object.assign(card.question, { imageUploading: true, imageUploadStep: 'uploading' })
  const story = passage('x', [{ ...q('x1'), optionImageUploadingIndex: 1 }, q('x2')])
  const sections = [card, story]
  const back = restoreRemoved([], [sectionRemoval(sections, 0), sectionRemoval(sections, 1)]).sections
  assert.equal(back.find(s => s.id === 's-a').question.imageUploading, false)
  assert.equal(back.find(s => s.id === 'p-x').passage.questions[0].optionImageUploadingIndex, null)
})

test('a passage question is patched wherever it now sits', () => {
  const sections = [passage('x', [q('x1')]), passage('y', [q('y1'), q('x2')])]
  const next = patchPassageQuestion(sections, 'l-x2', () => ({ done: true }))
  assert.equal(next[0], sections[0])
  assert.deepEqual(next[1].passage.questions.map(item => item.done), [undefined, true])
})

test('inputs are not mutated', () => {
  const sections = [standalone('a'), passage('x', [q('x1'), q('x2')])]
  const frozen = JSON.stringify(sections)
  const step = passageQuestionRemoval(sections, 1, 0)
  const after = removePq(sections, 1, 0)
  const afterFrozen = JSON.stringify(after)
  restoreRemoved(after, [step])
  assert.equal(JSON.stringify(sections), frozen)
  assert.equal(JSON.stringify(after), afterFrozen)
})

console.log(`\n${passed} passed`)
