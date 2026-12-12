import assert from 'node:assert/strict'
import { tickPageEditorModel, figureIsTickPageFallback, canPickTickAnswer } from './tickPageEditor.js'
import { buildTickPageQuestion } from '../../../utils/tickPageCore.js'
import { hydrateQuizSections, serializeQuizSections } from '../../../utils/quizSections.js'
import { removeOptionBlocker, canAddOption } from './mcqOptions.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const ZONES = [{ x: 0.68, y: 0.2 }, { x: 0.83, y: 0.2 }, { x: 0.68, y: 0.38 }, { x: 0.83, y: 0.38 }]
const tickQuestion = (extra = {}) => ({
  ...buildTickPageQuestion({ number: 8, imageUrl: 'https://example.com/p4.jpg', page: 4, zones: ZONES, correctIndex: 1 }),
  ...extra,
})

test('an ordinary question has no tick-page view', () => {
  assert.equal(tickPageEditorModel({ type: 'mcq', options: ['a', 'b'], correctAnswer: 0 }), null)
  assert.equal(tickPageEditorModel(null), null)
  assert.equal(tickPageEditorModel({ tickPage: { imageUrl: '', zones: [] } }), null)
})

test('the view carries the page and one lettered ring per zone', () => {
  const model = tickPageEditorModel(tickQuestion())
  assert.equal(model.imageUrl, 'https://example.com/p4.jpg')
  assert.equal(model.page, 4)
  assert.equal(model.shape, 'circle')
  assert.deepEqual(model.rings.map(r => r.letter), ['A', 'B', 'C', 'D'])
  assert.deepEqual(model.rings.map(r => [r.leftPercent, r.topPercent]), [[68, 20], [83, 20], [68, 38], [83, 38]])
})

test('the ring of the correct answer is marked, and only that one', () => {
  const model = tickPageEditorModel(tickQuestion())
  assert.deepEqual(model.rings.map(r => r.isCorrect), [false, true, false, false])
  assert.equal(model.correctLetter, 'B')
})

test('a key outside the rings marks nothing', () => {
  for (const correctAnswer of [9, -1, '', null, '1']) {
    const model = tickPageEditorModel(tickQuestion({ correctAnswer }))
    assert.equal(model.rings.some(r => r.isCorrect), false)
    assert.equal(model.correctLetter, '')
  }
})

test('options and rings that disagree are reported', () => {
  assert.equal(tickPageEditorModel(tickQuestion()).mismatch, null)
  assert.match(tickPageEditorModel(tickQuestion({ options: ['A', 'B', 'C'] })).mismatch, /3 options but 4 rings/)
})

test('the page repeated as the question figure is recognised as the fallback', () => {
  assert.equal(figureIsTickPageFallback(tickQuestion()), true)
  assert.equal(figureIsTickPageFallback(tickQuestion({ imageUrl: 'https://example.com/other.png' })), false)
  assert.equal(figureIsTickPageFallback(tickQuestion({ imageUrl: '' })), false)
  assert.equal(figureIsTickPageFallback({ imageUrl: 'https://example.com/p4.jpg' }), false)
})

test('only a real ring can become the key', () => {
  const q = tickQuestion()
  assert.equal(canPickTickAnswer(q, 0), true)
  assert.equal(canPickTickAnswer(q, 3), true)
  assert.equal(canPickTickAnswer(q, 4), false)
  assert.equal(canPickTickAnswer(q, -1), false)
  assert.equal(canPickTickAnswer({ type: 'mcq' }, 0), false)
})

test('the rings survive the editor: load → save keeps tickPage unchanged', () => {
  const stored = { id: 'q8', order: 0, ...tickQuestion() }
  const { sections, parts } = hydrateQuizSections([stored], [], [], [])
  const inEditor = sections.find(s => s.kind === 'standalone').question
  assert.deepEqual(inEditor.tickPage, stored.tickPage)
  const { questions } = serializeQuizSections(sections, parts)
  assert.deepEqual(questions[0].tickPage, stored.tickPage)
  assert.equal(questions[0].correctAnswer, 1)
})

test('the rings survive on a question inside a passage too', () => {
  const stored = { id: 'q9', order: 1, passageId: 'p1', ...tickQuestion() }
  const { sections, parts } = hydrateQuizSections(
    [stored], [{ id: 'p1', title: 'Pictures', passageText: 'Look at the page.', order: 1 }], [], [],
  )
  const child = sections.find(s => s.kind === 'passage').passage.questions[0]
  assert.deepEqual(child.tickPage, stored.tickPage)
  const { questions } = serializeQuizSections(sections, parts)
  assert.deepEqual(questions[0].tickPage, stored.tickPage)
})

test('an ordinary question gains no tickPage field in the editor', () => {
  const { sections } = hydrateQuizSections(
    [{ id: 'q1', type: 'mcq', text: 'Plain', options: ['a', 'b'], correctAnswer: 0, order: 0 }], [], [], [],
  )
  assert.equal('tickPage' in sections[0].question, false)
})

test('a corrupt stored tickPage is not carried', () => {
  const { sections } = hydrateQuizSections(
    [{ id: 'q1', type: 'mcq', text: 'x', options: ['A', 'B'], correctAnswer: 0, order: 0, tickPage: { imageUrl: '', zones: [] } }],
    [], [], [],
  )
  assert.equal('tickPage' in sections[0].question, false)
})

test('a loaded tick-page question cannot have options added or removed', () => {
  const { sections } = hydrateQuizSections([{ id: 'q8', order: 0, ...tickQuestion() }], [], [], [])
  const q = sections[0].question
  assert.equal(canAddOption(q), false)
  assert.equal(removeOptionBlocker(q, 0), 'not-mcq')
})

console.log(`\ntickPageEditor: ${passed} passed`)
