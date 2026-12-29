/** npm run test:first-quiz */
import assert from 'node:assert/strict'
import { FIRST_QUIZ, markFirstQuizDone, markFirstQuizWaiting, readFirstQuiz } from './firstQuiz.js'

const fake = () => {
  const kept = new Map()
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v) }, kept }
}
const blocked = {
  getItem() { throw new Error('blocked') },
  setItem() { throw new Error('blocked') },
}

{
  const s = fake()
  assert.equal(readFirstQuiz('a', s), null)
  markFirstQuizWaiting('a', s)
  assert.equal(readFirstQuiz('a', s), FIRST_QUIZ.WAITING)
  assert.equal(readFirstQuiz('b', s), null, 'a brother or sister on the same phone has their own')
  markFirstQuizDone('a', s)
  assert.equal(readFirstQuiz('a', s), FIRST_QUIZ.DONE)
}
{
  const s = fake()
  markFirstQuizDone('a', s)
  assert.equal(s.kept.size, 0, 'a learner who never had a first quiz gets no record')
  markFirstQuizWaiting(null, s)
  assert.equal(s.kept.size, 0)
}
assert.equal(readFirstQuiz('a', blocked), null)
assert.doesNotThrow(() => { markFirstQuizWaiting('a', blocked); markFirstQuizDone('a', blocked) })

console.log('first-quiz: all passed')
