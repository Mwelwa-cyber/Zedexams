/**
 * The different-subjects badge counts subjects, not spellings: saved scores
 * spell Social Studies as 'social' and 'social studies' (Label It was seeded
 * as 'social' until 2026-12), and Science as 'science' and 'integrated
 * science', so `distinctSubjects` folds each to one before the badge rule
 * counts them.
 *
 * Run: node src/data/gameBadges.test.js
 */
import assert from 'node:assert/strict'
import { GAME_BADGES, distinctSubjects } from './gameBadges.js'

assert.equal(distinctSubjects(['social', 'social studies', 'Social Studies']).size, 1,
  'every spelling of Social Studies is one subject')
assert.equal(distinctSubjects(['science', 'integrated science']).size, 1, 'Science and Integrated Science are one subject')
assert.equal(distinctSubjects(['mathematics', 'english', 'social studies']).size, 3, 'three real subjects are three')
assert.equal(distinctSubjects(['', null, undefined, '  ']).size, 0, 'a blank subject is no subject')
assert.equal(distinctSubjects(['Basket weaving', 'basket weaving']).size, 1, 'an unknown subject counts once, whatever its case')

const explorer = GAME_BADGES.find((b) => /three or more different subjects/i.test(b.description))
assert.ok(explorer, 'there is a different-subjects badge')
assert.equal(explorer.rule({ subjectsPlayed: distinctSubjects(['english', 'social', 'social studies']) }), false,
  'two subjects spelled three ways do not earn the three-subjects badge')
assert.equal(explorer.rule({ subjectsPlayed: distinctSubjects(['english', 'social', 'mathematics']) }), true,
  'three subjects earn it')

const scout = GAME_BADGES.find((b) => b.id === 'science-scout')
assert.equal(scout.rule({ game: { subject: 'integrated science' }, playsCount: 1 }), true, 'the shipped Science game earns Science Scout')
assert.equal(scout.rule({ game: { subject: 'science' }, playsCount: 1 }), true)
assert.equal(scout.rule({ game: { subject: 'mathematics' }, playsCount: 1 }), false)
assert.equal(scout.rule({ game: {}, playsCount: 1 }), false)

console.log('game-badges subjects — all passed')
