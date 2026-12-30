// node src/shared/components/quizReaction/quizReactionCore.test.js
import assert from 'node:assert/strict'
import { actFor, runMoment, REACTION_POSES } from './quizReactionCore.js'
import { ZING_ACTS } from '../../characters/zing/zingMovesCore.js'

// Zing jumps for a right answer and holds a "go again" card for a wrong one.
assert.deepEqual(REACTION_POSES.map(actFor), ['right', 'again', 'ready'])
for (const odd of ['sad', undefined, 'toString']) assert.equal(actFor(odd), 'ready')

// Three and six in a row have a moment of their own, and only those.
assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 9].map((n) => runMoment(n)?.words ?? null),
  [null, null, '3 in a row!', null, null, '6 in a row!', null, null])
assert.equal(runMoment(undefined), null)

// Every move that is asked for is one Zing has.
for (const act of [...REACTION_POSES.map(actFor), runMoment(3).act, runMoment(6).act]) assert.ok(ZING_ACTS[act], act)

console.log('quizReactionCore: ok')
