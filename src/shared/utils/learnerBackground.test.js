import assert from 'node:assert/strict'
import {
  BACKGROUNDS, FULL_BACKGROUND_PATHS, normalizeBackground, backgroundName, backgroundFor,
  backgroundStrength, backgroundClass,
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

test('it shows on every learner page: full on Home and Background, soft elsewhere', () => {
  assert.deepEqual([...FULL_BACKGROUND_PATHS], ['/dashboard', '/settings/background'])
  for (const p of ['/dashboard', '/dashboard/', '/settings/background']) {
    assert.equal(backgroundFor(p, 'doodle'), 'doodle', p)
    assert.equal(backgroundStrength(p), 'full', p)
    assert.equal(backgroundClass(p, 'doodle'), 'zs-bg zs-bg-doodle', p)
  }
  // Every other page shows the same choice, washed soft so it never gets in
  // the way of a question, a note or a game.
  for (const p of ['/quiz/abc', '/papers', '/notes/n1', '/daily', '/progress', '/focus', '/settings', '/games', '/study-timetable']) {
    assert.equal(backgroundFor(p, 'zambia'), 'zambia', p)
    assert.equal(backgroundStrength(p), 'soft', p)
    assert.equal(backgroundClass(p, 'zambia'), 'zs-bg zs-bg-zambia zs-bg-soft', p)
  }
})

test('Plain, or an unknown choice, draws nothing anywhere', () => {
  for (const p of ['/dashboard', '/papers', '/focus']) {
    assert.equal(backgroundClass(p, 'plain'), '', p)
    assert.equal(backgroundClass(p, 'space'), '', p)
  }
})

test('with no storage, reading gives Plain and writing does not throw', () => {
  assert.equal(readBackground(), 'plain')
  assert.equal(writeBackground('maths'), 'maths')
  assert.equal(writeBackground('space'), 'plain')
})

console.log(`learner-background: ${passed} tests passed`)
