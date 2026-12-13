/**
 * A comprehension question must arrive with its passage, on every path.
 *
 * The reported failure: a Grade 7 English paper (ECZ 2021) whose three reading
 * texts were saved on the quiz — passages[] held all three, and questions
 * 46-60 each pointed at one by passageId — but the learner answered "According
 * to the passage…" with no passage on screen. The start call attached them;
 * the submit call and the browser's practice fallback did not. The fixtures
 * below have that paper's shape: passage text stored as an editor JSON string,
 * `passage-<uuid>` ids, a bar graph with an image on Text 1.
 *
 * Run: node functions/shared/paperQuiz/stimulus.test.js   (test:paper-quiz-stimulus)
 */
import assert from 'node:assert/strict'

import { attachStimuli, carryStimuli, passagesById, toStimulus } from './stimulus.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`)
    process.exitCode = 1
  }
}

const doc = (text) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

const PASSAGES = [
  {
    id: 'passage-c3795f1f', title: 'Text 1', passageKind: 'comprehension', order: 46,
    instructions: doc('Study the bar graph carefully and answer the questions that follow.'),
    passageText: doc('The diagram below shows the number of girls who re-entered school.'),
    imageUrl: 'https://example.com/graph.png', imageAlt: '', imageDiagram: null,
    figureMeta: { manual: true, sourcePage: 12 }, manualMarks: null, partId: null,
  },
  {
    id: 'passage-e0edf5a4', title: 'Text 2', passageKind: 'comprehension', order: 51,
    instructions: doc('Read the passage below and answer the questions.'),
    passageText: doc('The ancient Chinese invented paper about 2,000 years ago.'),
    imageUrl: '', imageAlt: '', imageDiagram: null,
  },
]

const QUESTIONS = [
  { id: 'q45', order: 45, passageId: null, text: 'Which paragraph has the sentences in the best order?' },
  { id: 'q46', order: 46, passageId: 'passage-c3795f1f', text: 'Which grade had the highest number of girls?' },
  { id: 'q51', order: 51, passageId: 'passage-e0edf5a4', text: 'This passage is mainly about ...' },
  { id: 'q99', order: 99, passageId: 'passage-gone', text: 'A question whose passage was deleted.' },
]

test('every passage question gets its own passage, standalone questions none', () => {
  const out = attachStimuli(QUESTIONS, PASSAGES)
  assert.equal(out.length, QUESTIONS.length)
  assert.equal(out[0].stimulus, undefined)
  assert.equal(out[1].stimulus.title, 'Text 1')
  assert.equal(out[1].stimulus.passageText, PASSAGES[0].passageText)
  assert.equal(out[1].stimulus.instructions, PASSAGES[0].instructions)
  assert.equal(out[1].stimulus.imageUrl, 'https://example.com/graph.png')
  assert.equal(out[2].stimulus.title, 'Text 2')
  assert.match(out[2].stimulus.passageText, /ancient Chinese/)
})

test('a passageId with no passage on the quiz passes through untouched', () => {
  const out = attachStimuli(QUESTIONS, PASSAGES)
  assert.equal(out[3], QUESTIONS[3])
})

test('the stimulus is learner-safe: no figure metadata, marks or parts', () => {
  const s = toStimulus(PASSAGES[0])
  assert.deepEqual(Object.keys(s).sort(), ['diagram', 'id', 'imageAlt', 'imageUrl', 'instructions', 'kind', 'passageText', 'title'])
})

test('accepts the quiz doc array or a Map, and tolerates junk', () => {
  const fromMap = attachStimuli(QUESTIONS, passagesById(PASSAGES))
  assert.equal(fromMap[1].stimulus.title, 'Text 1')
  assert.deepEqual(attachStimuli(QUESTIONS, null), QUESTIONS)
  assert.deepEqual(attachStimuli(null, PASSAGES), [])
  assert.equal(passagesById([null, 'x', { title: 'no id' }, PASSAGES[1]]).size, 1)
})

test('does not modify the questions it was given', () => {
  const copy = JSON.parse(JSON.stringify(QUESTIONS))
  attachStimuli(QUESTIONS, PASSAGES)
  assert.deepEqual(QUESTIONS, copy)
})

test('a question that already carries a stimulus keeps it', () => {
  const own = { id: 'own', title: 'Already here' }
  const out = attachStimuli([{ ...QUESTIONS[1], stimulus: own }], PASSAGES)
  assert.equal(out[0].stimulus, own)
})

test('submit: the marked paper keeps the passages the runner was answered with', () => {
  // A submit response without stimuli — what submitAttempt returned before.
  const runner = attachStimuli(QUESTIONS, PASSAGES)
  const marked = QUESTIONS.map((q) => ({ ...q, correctAnswer: 0, explanation: 'why' }))
  const out = carryStimuli(marked, runner)
  assert.equal(out[1].stimulus.title, 'Text 1')
  assert.equal(out[2].stimulus.title, 'Text 2')
  assert.equal(out[1].explanation, 'why', 'the marked copy wins for everything else')
  assert.equal(out[0].stimulus, undefined)
})

test('submit: a stimulus the server sent is never replaced by the older one', () => {
  const fresh = { id: 'passage-c3795f1f', title: 'Text 1 (edited)' }
  const out = carryStimuli([{ id: 'q46', stimulus: fresh }], attachStimuli(QUESTIONS, PASSAGES))
  assert.equal(out[0].stimulus, fresh)
})

test('submit: nothing to carry leaves the list as it came', () => {
  const marked = [{ id: 'q46' }]
  assert.equal(carryStimuli(marked, [])[0], marked[0])
  assert.deepEqual(carryStimuli(undefined, QUESTIONS), [])
})

// The Android report: the story showed on the web and not in the app. An app
// build older than #2903 never reads `stimulus`, but every build draws
// `question.passageJSON`, so the reading text travels there as well.
test('older app builds: the reading text also arrives as passageJSON', () => {
  const out = attachStimuli(QUESTIONS, PASSAGES)
  assert.equal(out[1].passageJSON, PASSAGES[0].passageText)
  assert.equal(out[2].passageJSON, PASSAGES[1].passageText)
  assert.equal(out[0].passageJSON, undefined, 'a standalone question gets no passage')
})

test('older app builds: a question with its own passage keeps it', () => {
  const ownJson = { ...QUESTIONS[2], passageJSON: doc('Its own story.') }
  const ownHtml = { ...QUESTIONS[2], passage: '<p>Its own story.</p>' }
  const [a, b] = attachStimuli([ownJson, ownHtml], PASSAGES)
  assert.equal(a.passageJSON, ownJson.passageJSON)
  assert.equal(b.passageJSON, undefined)
  assert.equal(b.passage, ownHtml.passage)
  assert.equal(a.stimulus.title, 'Text 2', 'the stimulus is still attached')
})

test('older app builds: a map with no reading text adds no passageJSON', () => {
  const map = { id: 'passage-map', title: 'Map', passageKind: 'map', passageText: '', imageUrl: 'https://example.com/map.png' }
  const [q] = attachStimuli([{ id: 'q20', passageId: 'passage-map' }], [map])
  assert.equal(q.stimulus.imageUrl, 'https://example.com/map.png')
  assert.equal('passageJSON' in q, false)
})

console.log(`paper-quiz stimulus: ${passed} passed`)
