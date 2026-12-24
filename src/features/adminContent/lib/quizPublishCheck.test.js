import assert from 'node:assert/strict'
import { checkQuizzes, whyNotPublish } from './quizPublishCheck.js'

let passed = 0
async function test(name, fn) { await fn(); passed += 1; console.log(`  ok ${name}`) }

const quiz = { id: 'q', title: 'Fractions', subject: 'Mathematics', grade: '7' }
const good = (n) => ({ id: `x${n}`, order: n, type: 'mcq', text: `What is ${n} + 1?`, options: ['1', '2', '3', '4'], correctAnswer: 1 })

console.log('quizPublishCheck')
await test('an empty quiz is refused', () => {
  assert.equal(whyNotPublish(quiz, []), 'It has no questions.')
})
await test('a finished quiz passes', () => {
  assert.equal(whyNotPublish(quiz, [good(1), good(2)]), '')
})
await test('answers nobody chose are counted, though A is stored in their place', () => {
  const reason = whyNotPublish(quiz, [good(1), { ...good(2), correctAnswer: 0, answerKnown: false }, { ...good(3), correctAnswer: 0, answerKnown: false }])
  assert.match(reason, /2 questions with no answer chosen/)
})
await test('a paper imported before the flag, answer A and marked for review, still publishes', () => {
  assert.equal(whyNotPublish(quiz, [{ ...good(1), correctAnswer: 0, requiresReview: true }]), '')
})
await test('a broken question is refused, as in the editor', () => {
  assert.match(whyNotPublish(quiz, [good(1), { ...good(2), options: ['1', '', '', ''] }]), /1 thing to fix/)
})
await test('good quizzes are ready, the rest say why, and a failed read is never "fine"', async () => {
  const { ready, blocked } = await checkQuizzes(
    [{ ...quiz, id: 'a' }, { ...quiz, id: 'b' }, { ...quiz, id: 'c' }],
    async (id) => { if (id === 'c') throw new Error('offline'); return id === 'a' ? [good(1)] : [] },
    2,
  )
  assert.deepEqual(ready.map(q => q.id), ['a'])
  assert.deepEqual(blocked.map(b => b.quiz.id), ['b', 'c'])
  assert.match(blocked[1].reason, /could not be checked/)
})
console.log(`quizPublishCheck: ${passed} passed`)
