// The plan behind scripts/clean-score-names.mjs. Run: npm run test:clean-score-names
import assert from 'node:assert/strict'
import { planScoreNames } from './clean-score-names.mjs'

const learners = new Map([
  ['shown', { profile: { grade: 7 }, consented: true }],
  ['private', { profile: { learnerSettings: { privacy: { profileVisibility: 'private' } } }, consented: true }],
  ['waiting', { profile: { grade: 7 }, consented: false }],
  ['gone', { profile: null, consented: false }],
])
const row = (id, userId, displayName) => ({ id, data: { userId, displayName } })
const rows = [
  row('full', 'shown', 'Chanda Mwale'),
  row('email', 'shown', 'chanda@example.com'),
  row('short', 'shown', 'Chanda M.'),
  row('nameless', 'shown', undefined),
  row('private', 'private', 'Taonga Banda'),
  row('waiting', 'waiting', 'Mutale Phiri'),
  row('gone', 'gone', 'Luyando Zulu'),
  row('no-account', undefined, 'Bupe Tembo'),
  row('unread', 'could-not-check', 'Natasha Phiri'),
]

const { todo, unchecked } = planScoreNames(rows, learners)
assert.deepEqual(todo, [
  { id: 'full', displayName: 'Chanda M.' },
  { id: 'email', displayName: 'Learner' },
  { id: 'private', displayName: 'Learner' },
  { id: 'waiting', displayName: 'Learner' },
  { id: 'gone', displayName: 'Learner' },
  { id: 'no-account', displayName: 'Learner' },
])
// A learner who could not be read is skipped, never given a guessed name.
assert.equal(unchecked, 1)

// A second run has nothing left to do.
const after = rows.map((r) => {
  const change = todo.find((t) => t.id === r.id)
  return change ? { id: r.id, data: { ...r.data, displayName: change.displayName } } : r
})
assert.deepEqual(planScoreNames(after, learners).todo, [])

console.log('clean score names: all passed')
