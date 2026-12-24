import assert from 'node:assert/strict'
import { asTrueFalse, trueFalseSections, choiceCountFor, optionRows, optionsThrough, withOption, withOptionMedia } from './optionSlots.js'

const four = ['a', 'b', 'c', 'd']

// A section's own count beats the paper's; the paper's applies elsewhere.
const paperMeta = { mcqAnswerChoiceCount: 4 }
const parts = [{ id: 'p1', answerChoiceCount: 5 }, { id: 'p2' }]
assert.equal(choiceCountFor({ paperMeta, parts, partId: 'p1', question: {} }), 5)
assert.equal(choiceCountFor({ paperMeta, parts, partId: 'p2', question: {} }), 4)
assert.equal(choiceCountFor({ paperMeta: {}, parts: [], partId: null, question: {} }), undefined)
// A question's own count only when the paper allows it.
assert.equal(choiceCountFor({ paperMeta, parts, partId: 'p1', question: { answerChoiceCount: 3 } }), 5)
assert.equal(choiceCountFor({
  paperMeta: { ...paperMeta, allowPerQuestionChoiceCount: true }, parts, partId: 'p1', question: { answerChoiceCount: 3 },
}), 3)

// Rows grow to the count, never shrink, and never past five.
assert.deepEqual(optionRows(four, 5), [...four, ''])
assert.equal(optionRows(four, 3), four)
assert.equal(optionRows(four, 10), four)
assert.equal(optionRows(four, undefined), four)
const trueFalse = ['True', 'False', '', '']
assert.equal(optionRows(trueFalse, 5), trueFalse)

// Writing in an empty row leaves no holes behind.
assert.deepEqual(withOption(['a', 'b'], 4, 'e'), ['a', 'b', '', '', 'e'])
assert.equal(optionsThrough(four, 2), four)
assert.deepEqual(withOptionMedia(null, four, 4, { imageUrl: 'u' }), [null, null, null, null, { imageUrl: 'u' }])

// True / False has two choices whatever the paper is set to.
const old = { type: 'mcq', options: ['True', 'False', '', ''], correctAnswer: 1, text: 'x' }
const tf = asTrueFalse(old)
assert.equal(tf.type, 'tf')
assert.deepEqual(tf.options, ['True', 'False'])
assert.equal(tf.correctAnswer, 1)
assert.equal(choiceCountFor({ paperMeta: { mcqAnswerChoiceCount: 4 }, parts: [], partId: null, question: tf }), 2)
// Anything a teacher wrote into the empty choices makes it a multiple-choice question.
const three = { ...old, options: ['True', 'False', 'Not given', ''] }
assert.equal(asTrueFalse(three), three)
const swapped = { ...old, options: ['False', 'True', '', ''] }
assert.equal(asTrueFalse(swapped), swapped)
const pictured = { ...old, optionMedia: [{ imageUrl: 'u' }] }
assert.equal(asTrueFalse(pictured), pictured)
assert.equal(asTrueFalse(tf), tf)
// A paper with none is the same paper, so opening it is not an edit.
const plainPaper = [{ id: 's', kind: 'standalone', question: three }]
assert.equal(trueFalseSections(plainPaper), plainPaper)
const converted = trueFalseSections([
  ...plainPaper,
  { id: 'p', kind: 'passage', passage: { questions: [old] } },
])
assert.equal(converted[0], plainPaper[0])
assert.equal(converted[1].passage.questions[0].type, 'tf')

console.log('optionSlots: all checks passed')
