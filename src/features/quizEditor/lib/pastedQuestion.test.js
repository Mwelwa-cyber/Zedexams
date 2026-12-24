/**
 * Tests for splitting a pasted question into stem and options. Plain `node`
 * ES-module script.
 *
 * Run: node src/features/quizEditor/lib/pastedQuestion.test.js
 */

import assert from 'node:assert'
import { splitPastedQuestion, canSplitInto, pastedQuestionPatch } from './pastedQuestion.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const GAS = ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Hydrogen']
const blank = (overrides = {}) => ({ type: 'mcq', text: '', options: ['', '', '', ''], correctAnswer: 0, ...overrides })

console.log('splitPastedQuestion — one option per line')

test('A. B. C. D. on separate lines, question number dropped', () => {
  const out = splitPastedQuestion('12. Which gas do plants take in?\nA. Oxygen\nB. Carbon dioxide\nC. Nitrogen\nD. Hydrogen')
  assert.deepStrictEqual(out, { text: 'Which gas do plants take in?', options: GAS })
})

test('every label style, either case', () => {
  for (const [a, b] of [['A)', 'B)'], ['(A)', '(B)'], ['A:', 'B:'], ['a.', 'b.'], ['(a)', '(b)'], ['A .', 'B .']]) {
    const out = splitPastedQuestion(`Pick one\n${a} Cat\n${b} Dog`)
    assert.deepStrictEqual(out, { text: 'Pick one', options: ['Cat', 'Dog'] }, a)
  }
})

test('Windows line endings, tabs, blank lines and non-breaking spaces', () => {
  const out = splitPastedQuestion('Q3) Which gas?\r\n\r\nA.\tOxygen\r\nB. Carbon dioxide\r\n')
  assert.deepStrictEqual(out, { text: 'Which gas?', options: ['Oxygen', 'Carbon dioxide'] })
})

test('bare capital letters, one per line (Word tab options)', () => {
  const out = splitPastedQuestion('A farmer has 3 goats. How many legs?\nA\t6\nB\t12\nC\t8\nD\t3')
  assert.deepStrictEqual(out, { text: 'A farmer has 3 goats. How many legs?', options: ['6', '12', '8', '3'] })
})

test('a stem and an option that wrap over two lines', () => {
  const out = splitPastedQuestion('Which of these\nis a mammal?\nA. A very large\nwhale\nB. A shark')
  assert.deepStrictEqual(out, { text: 'Which of these is a mammal?', options: ['A very large whale', 'A shark'] })
})

test('five and six options', () => {
  assert.strictEqual(splitPastedQuestion('Pick\nA. 1\nB. 2\nC. 3\nD. 4\nE. 5').options.length, 5)
  assert.strictEqual(splitPastedQuestion('Pick\nA. 1\nB. 2\nC. 3\nD. 4\nE. 5\nF. 6').options.length, 6)
})

console.log('splitPastedQuestion — options on one line')

test('everything on one line', () => {
  const out = splitPastedQuestion('7. Which gas do plants take in? A. Oxygen B. Carbon dioxide C. Nitrogen D. Hydrogen')
  assert.deepStrictEqual(out, { text: 'Which gas do plants take in?', options: GAS })
})

test('two options to a line, the way a printed paper sets them', () => {
  const out = splitPastedQuestion('Which gas do plants take in?\nA. Oxygen    B. Carbon dioxide\nC. Nitrogen    D. Hydrogen')
  assert.deepStrictEqual(out, { text: 'Which gas do plants take in?', options: GAS })
})

test('bracketed small letters inline', () => {
  const out = splitPastedQuestion('What is 2 + 2? (a) 3 (b) 4 (c) 5')
  assert.deepStrictEqual(out, { text: 'What is 2 + 2?', options: ['3', '4', '5'] })
})

test('decimals, "e.g." and initials are not labels', () => {
  const out = splitPastedQuestion('A bag weighs 3.5 kg, e.g. sugar. Who carried it?\nA. Mr. B. Banda\nB. Mrs. C. Phiri')
  assert.deepStrictEqual(out, {
    text: 'A bag weighs 3.5 kg, e.g. sugar. Who carried it?',
    options: ['Mr. B. Banda', 'Mrs. C. Phiri'],
  })
})

test('a stem starting with a decimal keeps it', () => {
  assert.strictEqual(splitPastedQuestion('3.5 kg is how many grams?\nA. 35\nB. 3500').text, '3.5 kg is how many grams?')
})

console.log('splitPastedQuestion — the answer line')

test('"Answer: B" marks B and is not left in option D', () => {
  const out = splitPastedQuestion('Which gas?\nA. Oxygen\nB. Carbon dioxide\nC. Nitrogen\nD. Hydrogen\nAnswer: B')
  assert.deepStrictEqual(out, { text: 'Which gas?', options: GAS, correctAnswer: 1 })
})

test('other spellings, and on the same line as the options', () => {
  assert.strictEqual(splitPastedQuestion('Which? A. x B. y C. z Ans - (c)').correctAnswer, 2)
  assert.strictEqual(splitPastedQuestion('Which?\nA. x\nB. y\nCorrect answer: a.').correctAnswer, 0)
})

test('an answer letter past the last option is ignored', () => {
  const out = splitPastedQuestion('Which?\nA. x\nB. y\nAnswer: D')
  assert.deepStrictEqual(out, { text: 'Which?', options: ['x', 'y'] })
})

console.log('splitPastedQuestion — not a question to split')

test('ordinary text, one option, or letters out of order', () => {
  assert.strictEqual(splitPastedQuestion('Plants make food in their leaves.'), null)
  assert.strictEqual(splitPastedQuestion('A. Only one option'), null)
  assert.strictEqual(splitPastedQuestion('Which?\nA. x'), null)
  assert.strictEqual(splitPastedQuestion('Which?\nB. x\nC. y'), null)
  assert.strictEqual(splitPastedQuestion(''), null)
  assert.strictEqual(splitPastedQuestion(null), null)
})

test('more than six options is left alone', () => {
  assert.strictEqual(splitPastedQuestion('Pick\nA. 1\nB. 2\nC. 3\nD. 4\nE. 5\nF. 6\nG. 7'), null)
  assert.strictEqual(splitPastedQuestion('Pick one: A. 1 B. 2 C. 3 D. 4 E. 5 F. 6 G. 7'), null)
})

test('options with no stem, or an option with no text', () => {
  assert.strictEqual(splitPastedQuestion('A. Oxygen\nB. Nitrogen'), null)
  assert.strictEqual(splitPastedQuestion('Which picture?\nA.\nB.\nC.'), null)
})

test('two sentences that happen to start with "A " are not options', () => {
  assert.strictEqual(splitPastedQuestion('A cat sat.\nA dog ran.'), null)
})

console.log('canSplitInto')

test('an empty multiple-choice question, in any stored form', () => {
  assert.strictEqual(canSplitInto(blank()), true)
  assert.strictEqual(canSplitInto(blank({ type: undefined })), true)
  assert.strictEqual(canSplitInto(blank({ text: '<p></p>', options: ['<p> </p>', '', null] })), true)
  assert.strictEqual(canSplitInto(blank({ text: '<p>&nbsp;</p><p><br></p>' })), true)
  const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] }
  assert.strictEqual(canSplitInto(blank({ text: emptyDoc, options: [emptyDoc, emptyDoc] })), true)
})

test('anything already typed or attached blocks it', () => {
  assert.strictEqual(canSplitInto(blank({ text: 'Which gas?' })), false)
  assert.strictEqual(canSplitInto(blank({ options: ['', 'Ndola', '', ''] })), false)
  assert.strictEqual(canSplitInto(blank({ text: '<p><strong>x</strong></p>' })), false)
  assert.strictEqual(canSplitInto(blank({ text: '<p></p><p>second line</p>' })), false)
  const typed = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }
  assert.strictEqual(canSplitInto(blank({ text: typed })), false)
  const fraction = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mathFraction', attrs: { n: 1, d: 2 } }] }] }
  assert.strictEqual(canSplitInto(blank({ options: [fraction, '', '', ''] })), false)
  assert.strictEqual(canSplitInto(blank({ optionMedia: [null, { imageUrl: 'https://x/y.png' }] })), false)
})

test('other question types, tick pages and a running upload block it', () => {
  assert.strictEqual(canSplitInto(blank({ type: 'tf' })), false)
  assert.strictEqual(canSplitInto(blank({ type: 'short_answer' })), false)
  assert.strictEqual(canSplitInto(blank({ tickPage: { imageUrl: 'x', zones: [] } })), false)
  assert.strictEqual(canSplitInto(blank({ optionImageUploadingIndex: 0 })), false)
  assert.strictEqual(canSplitInto(null), false)
})

console.log('pastedQuestionPatch')

const PASTE = 'Which gas?\nA. Oxygen\nB. Carbon dioxide\nC. Nitrogen'

test('the question takes exactly the options pasted; undo restores it', () => {
  const question = blank({ correctAnswer: 1 })
  const out = pastedQuestionPatch(question, PASTE)
  assert.deepStrictEqual(out.patch, { text: 'Which gas?', options: ['Oxygen', 'Carbon dioxide', 'Nitrogen'] })
  assert.deepStrictEqual(out.undo, { text: '', options: ['', '', '', ''] })
  assert.strictEqual(out.optionCount, 3)
})

test('the answer is touched only by an answer line, or when it would point past the end', () => {
  assert.strictEqual('correctAnswer' in pastedQuestionPatch(blank({ correctAnswer: 2 }), PASTE).patch, false)
  const withLine = pastedQuestionPatch(blank({ correctAnswer: 0 }), `${PASTE}\nAnswer: C`)
  assert.strictEqual(withLine.patch.correctAnswer, 2)
  assert.strictEqual(withLine.undo.correctAnswer, 0)
  const pastEnd = pastedQuestionPatch(blank({ correctAnswer: 3 }), PASTE)
  // Nothing ticked: an answer nobody chose is never set to A.
  assert.strictEqual(pastEnd.patch.correctAnswer, '')
  assert.strictEqual(pastEnd.undo.correctAnswer, 3)
})

test('optionMedia stays the same length as the options', () => {
  const out = pastedQuestionPatch(blank({ optionMedia: [null, null, null, null] }), PASTE)
  assert.deepStrictEqual(out.patch.optionMedia, [null, null, null])
  assert.deepStrictEqual(out.undo.optionMedia, [null, null, null, null])
})

test('null when the question is not empty or the text does not split', () => {
  assert.strictEqual(pastedQuestionPatch(blank({ text: 'Already here' }), PASTE), null)
  assert.strictEqual(pastedQuestionPatch(blank(), 'Just a sentence.'), null)
})

test('text that looks like markup is escaped, not read as HTML', () => {
  const out = pastedQuestionPatch(blank(), 'Which is true if x <y and y>z?\nA. x <z\nB. 5 < 7')
  assert.strictEqual(out.patch.text, '<p>Which is true if x &lt;y and y&gt;z?</p>')
  assert.deepStrictEqual(out.patch.options, ['<p>x &lt;z</p>', '5 < 7'])
})

console.log(`\npastedQuestion: ${passed} passed`)
