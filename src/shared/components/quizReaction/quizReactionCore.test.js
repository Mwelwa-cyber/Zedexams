// node src/shared/components/quizReaction/quizReactionCore.test.js
import assert from 'node:assert/strict'
import { characterFor, reactionFor, normalisePose, REACTION_CHARACTERS } from './quizReactionCore.js'

// Turns rotate through the three characters, in order, and wrap.
assert.deepEqual([0, 1, 2, 3, 4, 5].map((s) => characterFor(s)), ['zed', 'chipo', 'mwila', 'zed', 'chipo', 'mwila'])
// Bad seeds fall back to the first turn rather than throwing.
assert.equal(characterFor(undefined), 'zed')
assert.equal(characterFor('nope'), 'zed')
assert.equal(characterFor(-1), 'chipo')
assert.equal(characterFor(2.9), 'mwila')

// Only the three chosen characters ever appear (Kuda and Kopa were left out).
assert.deepEqual([...REACTION_CHARACTERS], ['zed', 'chipo', 'mwila'])

// Zed uses his real 3D poses, not the old flat stand-in.
assert.deepEqual(reactionFor({ seed: 0, pose: 'celebrate' }),
  { kind: 'image', character: 'zed', pose: 'celebrate', name: 'Zed', src: '/images/characters/poses/zed-celebrate.webp' })
assert.equal(reactionFor({ seed: 3, pose: 'oops' }).src, '/images/characters/poses/zed-oops.webp')

// Chipo and Madam Mwila use their animated SVGs.
assert.equal(reactionFor({ seed: 1, pose: 'celebrate' }).art, 'chipo-correct')
assert.equal(reactionFor({ seed: 1, pose: 'oops' }).art, 'chipo-wrong')
assert.equal(reactionFor({ seed: 2, pose: 'celebrate' }).art, 'mwila-correct')
assert.equal(reactionFor({ seed: 2, pose: 'oops' }).art, 'mwila-wrong')

// Neutral has no Chipo/Mwila pose, so it is always Zed thinking.
assert.equal(reactionFor({ seed: 1, pose: 'neutral' }).src, '/images/characters/poses/zed-thinking.webp')
assert.equal(normalisePose('sad'), 'neutral')

// A caller can pin a character.
assert.equal(reactionFor({ seed: 0, pose: 'oops', character: 'mwila' }).art, 'mwila-wrong')
assert.equal(reactionFor({ seed: 1, pose: 'oops', character: 'kuda' }).art, 'chipo-wrong')

console.log('quizReactionCore: ok')
