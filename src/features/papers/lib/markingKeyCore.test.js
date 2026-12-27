/** src/features/papers/lib/markingKeyCore.test.js → test:marking-key (plain node) */
import assert from 'node:assert/strict'
import { buildMarkingKey, keyExplanation } from './markingKeyCore.js'

const q = (over) => ({ id: 'q', order: 1, text: 'Pick one', options: ['Book', 'Cup', 'Needle', 'Ruler'], correctAnswer: 2, explanationStatus: 'missing', ...over })

const [row] = buildMarkingKey([q()])
assert.deepEqual([row.n, row.letter, row.answer, row.stem, row.explanation], [1, 'C', 'Needle', 'Pick one', null])

// The printed number and order win over the quiz's own.
assert.deepEqual(
  buildMarkingKey([q({ id: 'a', order: 1, sourceQuestionNumber: 26 }), q({ id: 'b', order: 2, sourceQuestionNumber: 3 })]).map((r) => [r.id, r.n]),
  [['b', 3], ['a', 26]],
)

// No answer chosen yet: none is made up, not even the stored placeholder.
assert.equal(buildMarkingKey([q({ answerKnown: false, correctAnswer: 0 })])[0].letter, '')
assert.equal(buildMarkingKey([q({ correctAnswer: null })])[0].letter, '')
// A question answered on the printed page has letters for options.
assert.equal(buildMarkingKey([q({ options: ['A', 'B', 'C', 'D'] })])[0].answer, '')

// Checked only when a person approved it; a draft of `why` is never shown.
assert.deepEqual(keyExplanation(q({ why: 'Small area.', explanationStatus: 'approved' })), { text: 'Small area.', checked: true })
assert.equal(keyExplanation(q({ why: 'Small area.', explanationStatus: 'ai_draft' })), null)
assert.deepEqual(keyExplanation(q({ explanation: '<p>The answer is **Needle**.</p>' })), { text: 'The answer is Needle.', checked: false })
assert.equal(keyExplanation(q({ explanation: '<p>Tests knowledge of pressure.</p>' })), null, 'says what it tests, explains nothing')
assert.equal(keyExplanation(q({ explanation: '<p></p>' })), null)
// Answers only for now, even an approved explanation; the switch brings them back.
const told = q({ why: 'Small area.', explanationStatus: 'approved' })
assert.equal(buildMarkingKey([told])[0].explanation, null)
assert.equal(buildMarkingKey([told], { explanations: true })[0].explanation.text, 'Small area.')
assert.deepEqual(buildMarkingKey(null), [])
console.log('marking key: ok')
