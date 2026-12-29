// node src/shared/components/quizReaction/quizReactionCore.test.js
import assert from 'node:assert/strict'
import { characterFor, reactionFor, runMoment, normalisePose, REACTION_CHARACTERS } from './quizReactionCore.js'

// Turns rotate through the three characters, in order, and wrap.
assert.deepEqual([0, 1, 2, 3, 4, 5].map((s) => characterFor(s)), ['zing', 'chipo', 'mwila', 'zing', 'chipo', 'mwila'])
// Bad seeds fall back to the first turn rather than throwing.
assert.equal(characterFor(undefined), 'zing')
assert.equal(characterFor('nope'), 'zing')
assert.equal(characterFor(-1), 'chipo')
assert.equal(characterFor(2.9), 'mwila')

// Only the three chosen characters ever appear (Kuda and Kopa were left out).
assert.deepEqual([...REACTION_CHARACTERS], ['zing', 'chipo', 'mwila'])

// Zing jumps for a right answer and holds a "go again" card for a wrong one.
assert.deepEqual(reactionFor({ seed: 0, pose: 'celebrate' }),
  { kind: 'zing', character: 'zing', pose: 'celebrate', name: 'Zing', act: 'right' })
assert.equal(reactionFor({ seed: 3, pose: 'oops' }).act, 'again')

// Chipo and Madam Mwila use their animated SVGs.
assert.equal(reactionFor({ seed: 1, pose: 'celebrate' }).art, 'chipo-correct')
assert.equal(reactionFor({ seed: 1, pose: 'oops' }).art, 'chipo-wrong')
assert.equal(reactionFor({ seed: 2, pose: 'celebrate' }).art, 'mwila-correct')
assert.equal(reactionFor({ seed: 2, pose: 'oops' }).art, 'mwila-wrong')

// Neutral has no Chipo/Mwila pose, so it is always Zing.
assert.equal(reactionFor({ seed: 1, pose: 'neutral' }).act, 'ready')
assert.equal(normalisePose('sad'), 'neutral')

// A caller can pin a character.
assert.equal(reactionFor({ seed: 0, pose: 'oops', character: 'mwila' }).art, 'mwila-wrong')
assert.equal(reactionFor({ seed: 1, pose: 'oops', character: 'kuda' }).art, 'chipo-wrong')

// Three and six in a row are Zing's, and only those.
assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 9].map((n) => runMoment(n)?.words ?? null),
  [null, null, '3 in a row!', null, null, '6 in a row!', null, null])
assert.equal(runMoment(3).character, 'zing')
assert.equal(runMoment(undefined), null)

console.log('quizReactionCore: ok')
