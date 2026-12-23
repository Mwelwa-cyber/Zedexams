import assert from 'node:assert/strict'
import { localMark } from './shortAnswerLocalMark.js'

const mark = (correctAnswer, studentAnswer) => localMark({ correctAnswer, studentAnswer })?.correct ?? null

// Certainly right.
for (const [expected, given] of [
  ['heart', 'Heart'], ['heart', ' the heart. '], ['The Heart', 'heart'],
  ['alveoli', 'air sacs'], ['windpipe', 'the trachea'], ['well-known', 'well known'], ['a triangle', 'triangle'],
  ['15', '15'], ['5', '5.0'], ['1,000', '1000'], ['-5', '\u22125'], ['5 kg', '5kg'], ['0.5', '.5'],
  ['>', '>'], ['+', '+'], ['A', 'a'], ['%', '%'], ['1/2', '1/2'],
]) assert.equal(mark(expected, given), true, `${expected} / ${given}`)

// Certainly wrong: two plain numbers that differ, or nothing typed.
for (const [expected, given] of [
  ['15', '5'], ['100', '10'], ['7', '17'], ['-5', '5'], ['0.5', '5'], ['7', '70'], ['5 kg', '6 kg'], ['heart', '  '],
]) assert.equal(mark(expected, given), false, `${expected} / ${given}`)

// Not certain: the server marks it. Never "correct" from a piece of the answer.
for (const [expected, given] of [
  ['heart', 'h'], ['heart', 'not heart'], ['mitosis', 'not mitosis'], ['photosynthesis', 'p'],
  ['photosynthesis', 'fotosynthesis'], ['the heart pumps blood', 'the heart does not pump blood'],
  ['lungs and heart', 'heart'], ['>', '<'], ['A', 'the'], ['7 > 3', '7 < 3'], ['a > b', 'a < b'],
  ['1/2', '12'], ['3 1/2', '31/2'], ['5 kg', '5'], ['breathing in', 'breathing'],
  ['vitamin A', 'vitamin'], ['A and B', 'B'], ['A, B', 'B'], ['A or B', 'or B'], ['', 'heart'],
]) assert.equal(mark(expected, given), null, `${expected} / ${given}`)

console.log('short-answer local mark: all checks passed')
