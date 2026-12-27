import assert from 'node:assert/strict'
import { findOutIfGone, insteadLabel, isRefused, newestWithQuiz } from './paperGone.js'

const refused = Object.assign(new Error('no'), { code: 'permission-denied' })
const offline = Object.assign(new Error('no'), { code: 'unavailable' })
const papers = [
  { id: 'a', year: 2023, quizId: 'q1' },
  { id: 'b', year: 2025, quizStatus: 'pending', quizId: 'q2' },
  { id: 'c', year: 2024, quizId: 'q3' },
]
const list = async () => papers

assert.equal(isRefused(refused), true)
assert.equal(isRefused({ code: 'firestore/permission-denied' }), true)
assert.equal(isRefused(offline), false)
assert.equal(newestWithQuiz(papers).id, 'c', 'a paper whose quiz is not ready is not offered')
assert.equal(newestWithQuiz(null), null)

assert.equal((await findOutIfGone(refused, 'nope', list)).instead.id, 'c')
assert.equal((await findOutIfGone(null, 'nope', list)).instead.id, 'c', 'the read answered: no such paper')
assert.equal(await findOutIfGone(offline, 'nope', list), null, 'no signal keeps Try again')
assert.equal(await findOutIfGone(refused, 'a', list), null, 'a paper still on the list is not gone')
assert.equal(await findOutIfGone(refused, 'nope', async () => { throw refused }), null, 'nothing opens: not about this paper')
assert.deepEqual(await findOutIfGone(null, 'nope', async () => { throw offline }), { instead: null })
assert.equal(insteadLabel({ grade: 7, year: 2025 }, 'Mathematics'), 'Practise Grade 7 Mathematics 2025')
assert.equal(insteadLabel({ grade: 7, year: 2025 }, 'Mathematics', 'Open'), 'Open Grade 7 Mathematics 2025', 'a teacher reads the paper')
assert.equal(insteadLabel(null, 'x'), null)
console.log('paper gone: ok')
