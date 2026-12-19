import assert from 'node:assert/strict'
import {
  BACKGROUNDS, BACKGROUND_PATHS, normalizeBackground, backgroundName, backgroundFor,
  readBackground, writeBackground,
} from './learnerBackground.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

test('four backgrounds, Plain first', () => {
  assert.deepEqual(BACKGROUNDS.map((b) => b.id), ['plain', 'doodle', 'maths', 'zambia'])
  assert.deepEqual(BACKGROUNDS.map((b) => b.name), ['Plain', 'School doodles', 'Maths', 'Zambia'])
})

test('an unknown stored value reads as Plain', () => {
  assert.equal(normalizeBackground('maths'), 'maths')
  assert.equal(normalizeBackground('space'), 'plain')
  assert.equal(normalizeBackground(null), 'plain')
  assert.equal(backgroundName('zambia'), 'Zambia')
  assert.equal(backgroundName('nope'), 'Plain')
})

test('it shows on Home and the Background screen only', () => {
  assert.deepEqual([...BACKGROUND_PATHS], ['/dashboard', '/settings/background'])
  assert.equal(backgroundFor('/dashboard', 'doodle'), 'doodle')
  assert.equal(backgroundFor('/dashboard/', 'doodle'), 'doodle')
  assert.equal(backgroundFor('/settings/background', 'maths'), 'maths')
  // Questions, quizzes, papers and notes stay plain.
  for (const p of ['/quiz/abc', '/papers', '/notes/n1', '/daily', '/progress', '/focus', '/settings']) {
    assert.equal(backgroundFor(p, 'zambia'), 'plain', p)
  }
})

test('with no storage, reading gives Plain and writing does not throw', () => {
  assert.equal(readBackground(), 'plain')
  assert.equal(writeBackground('maths'), 'maths')
  assert.equal(writeBackground('space'), 'plain')
})

console.log(`learner-background: ${passed} tests passed`)
