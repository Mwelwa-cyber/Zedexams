import assert from 'node:assert/strict'
import {
  pointToFraction, moveRingPatch, nudgeRingPatch, canAddRing, nextRingPosition, addRingPatch,
  removeRingBlocker, removeRingBlockerMessage, removeRingPatch, ringSizePatch, ringShapePatch,
  straightenRingsPatch, RING_NUDGE,
} from './tickRingEdits.js'
import { buildTickPageQuestion, normalizeTickPage, TICK_ZONE_SIZE_BOUNDS } from '../../../utils/tickPageCore.js'
import { tickPageEditorModel } from './tickPageEditor.js'
import { hydrateQuizSections, serializeQuizSections } from '../../../utils/quizSections.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const COLUMN = [{ x: 0.7, y: 0.2 }, { x: 0.7, y: 0.3 }, { x: 0.7, y: 0.4 }, { x: 0.7, y: 0.5 }]
const tickQuestion = (extra = {}, zones = COLUMN, correctIndex = 1) => ({
  ...buildTickPageQuestion({ number: 8, imageUrl: 'https://example.com/p4.jpg', page: 4, zones, correctIndex }),
  ...extra,
})
const apply = (question, patch) => ({ ...question, ...patch })

test('a pointer position becomes a clamped page fraction', () => {
  const rect = { left: 100, top: 50, width: 400, height: 800 }
  assert.deepEqual(pointToFraction(rect, 300, 450), { x: 0.5, y: 0.5 })
  assert.deepEqual(pointToFraction(rect, 0, 5000), { x: 0, y: 1 })
  assert.equal(pointToFraction({ left: 0, top: 0, width: 0, height: 0 }, 5, 5), null)
})

test('moving a ring changes only that ring', () => {
  const q = tickQuestion()
  const patch = moveRingPatch(q, 2, { x: 0.25, y: 0.9 })
  assert.deepEqual(Object.keys(patch), ['tickPage'])
  assert.deepEqual(patch.tickPage.zones, [COLUMN[0], COLUMN[1], { x: 0.25, y: 0.9 }, COLUMN[3]])
  assert.equal(patch.tickPage.imageUrl, q.tickPage.imageUrl)
  assert.equal(patch.tickPage.page, 4)
})

test('a move is clamped to the page, and a non-move is no patch', () => {
  const q = tickQuestion()
  assert.deepEqual(moveRingPatch(q, 0, { x: -3, y: 7 }).tickPage.zones[0], { x: 0, y: 1 })
  assert.equal(moveRingPatch(q, 0, { x: 0.7, y: 0.2 }), null)
  assert.equal(moveRingPatch(q, 9, { x: 0.1, y: 0.1 }), null)
  assert.equal(moveRingPatch(q, 0, { x: 'a', y: 0.1 }), null)
  assert.equal(moveRingPatch({ type: 'mcq' }, 0, { x: 0.1, y: 0.1 }), null)
})

test('an arrow key nudges a ring by one step', () => {
  const patch = nudgeRingPatch(tickQuestion(), 0, RING_NUDGE, 0)
  assert.deepEqual(patch.tickPage.zones[0], { x: 0.705, y: 0.2 })
})

test('a new ring continues the line of the last two', () => {
  assert.deepEqual(nextRingPosition(COLUMN), { x: 0.7, y: 0.6 })
  // Off the page → the middle, for the admin to drag.
  assert.deepEqual(nextRingPosition([{ x: 0.5, y: 0.7 }, { x: 0.5, y: 0.95 }]), { x: 0.5, y: 0.5 })
  // Two rings on one spot give no direction.
  assert.deepEqual(nextRingPosition([{ x: 0.3, y: 0.3 }, { x: 0.3, y: 0.3 }]), { x: 0.5, y: 0.5 })
})

test('adding a ring adds its letter and leaves the answer where it was', () => {
  const q = tickQuestion()
  const patch = addRingPatch(q)
  assert.equal(patch.tickPage.zones.length, 5)
  assert.deepEqual(patch.options, ['A', 'B', 'C', 'D', 'E'])
  assert.equal('correctAnswer' in patch, false)
  assert.equal(tickPageEditorModel(apply(q, patch)).mismatch, null)
  assert.equal(tickPageEditorModel(apply(q, patch)).correctLetter, 'B')
})

test('no seventh ring', () => {
  let q = tickQuestion()
  q = apply(q, addRingPatch(q))
  q = apply(q, addRingPatch(q, { x: 0.2, y: 0.2 }))
  assert.equal(q.tickPage.zones.length, 6)
  assert.equal(canAddRing(q), false)
  assert.equal(addRingPatch(q), null)
})

test('removing a ring above the answer moves the answer with its ring', () => {
  const q = tickQuestion({}, COLUMN, 2)
  const patch = removeRingPatch(q, 0)
  assert.deepEqual(patch.tickPage.zones, COLUMN.slice(1))
  assert.deepEqual(patch.options, ['A', 'B', 'C'])
  assert.equal(patch.correctAnswer, 1)
  // The answer still sits on the same printed spot.
  const after = apply(q, patch)
  assert.deepEqual(after.tickPage.zones[after.correctAnswer], COLUMN[2])
})

test('removing a ring below the answer leaves the answer alone', () => {
  const patch = removeRingPatch(tickQuestion({}, COLUMN, 1), 3)
  assert.equal('correctAnswer' in patch, false)
  assert.deepEqual(patch.options, ['A', 'B', 'C'])
})

test('the correct ring and the last two rings cannot be removed', () => {
  const q = tickQuestion()
  assert.equal(removeRingBlocker(q, 1), 'correct')
  assert.equal(removeRingPatch(q, 1), null)
  assert.match(removeRingBlockerMessage('correct'), /Choose another correct answer first/)
  const two = tickQuestion({}, COLUMN.slice(0, 2), 0)
  assert.equal(removeRingBlocker(two, 1), 'min')
  assert.equal(removeRingPatch(two, 1), null)
  assert.match(removeRingBlockerMessage('min'), /at least 2 rings/)
  assert.equal(removeRingBlocker(q, 7), 'range')
  assert.equal(removeRingBlocker({ type: 'mcq' }, 0), 'not-tick')
})

test('an edit repairs options that had drifted from the rings', () => {
  const q = tickQuestion({ options: ['A', 'B', 'C'] })
  assert.notEqual(tickPageEditorModel(q).mismatch, null)
  const after = apply(q, removeRingPatch(q, 3))
  assert.equal(tickPageEditorModel(after).mismatch, null)
})

test('size is clamped and shape is one of the two', () => {
  const q = tickQuestion()
  assert.equal(ringSizePatch(q, 0.09).tickPage.zoneSize, 0.09)
  assert.equal(ringSizePatch(q, 5).tickPage.zoneSize, TICK_ZONE_SIZE_BOUNDS.max)
  assert.equal(ringSizePatch(q, 0).tickPage.zoneSize, TICK_ZONE_SIZE_BOUNDS.min)
  assert.equal(ringSizePatch(q, q.tickPage.zoneSize), null)
  assert.equal(ringSizePatch(q, 'big'), null)
  assert.equal(ringShapePatch(q, 'box').tickPage.zoneShape, 'box')
  assert.equal(ringShapePatch(q, 'circle'), null)
  assert.equal(ringShapePatch(q, 'star'), null)
})

test('straighten lines the rings up, and does nothing to a straight line', () => {
  const wobbly = [{ x: 0.7, y: 0.2 }, { x: 0.71, y: 0.31 }, { x: 0.69, y: 0.39 }, { x: 0.7, y: 0.5 }]
  const patch = straightenRingsPatch(tickQuestion({}, wobbly))
  assert.deepEqual(patch.tickPage.zones, COLUMN)
  assert.equal(straightenRingsPatch(tickQuestion()), null)
})

test('every patch stores a tick page the learner card can draw', () => {
  const q = tickQuestion()
  for (const patch of [
    moveRingPatch(q, 0, { x: 0.1, y: 0.1 }), addRingPatch(q), removeRingPatch(q, 0),
    ringSizePatch(q, 0.03), ringShapePatch(q, 'box'),
  ]) {
    assert.deepEqual(normalizeTickPage(patch.tickPage), patch.tickPage)
  }
})

test('edited rings survive the editor: load → edit → save', () => {
  const stored = { id: 'q8', order: 0, ...tickQuestion({}, COLUMN, 2) }
  const { sections, parts } = hydrateQuizSections([stored], [], [], [])
  const section = sections.find(s => s.kind === 'standalone')
  section.question = apply(section.question, removeRingPatch(section.question, 0))
  section.question = apply(section.question, moveRingPatch(section.question, 0, { x: 0.4, y: 0.25 }))
  const { questions } = serializeQuizSections(sections, parts)
  assert.deepEqual(questions[0].tickPage.zones, [{ x: 0.4, y: 0.25 }, COLUMN[2], COLUMN[3]])
  assert.deepEqual(questions[0].options, ['A', 'B', 'C'])
  assert.equal(questions[0].correctAnswer, 1)
})

console.log(`tickRingEdits: ${passed} passed`)
