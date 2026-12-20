import assert from 'node:assert/strict'
import {
  MENU_COLOURS, DEFAULT_MENU_COLOUR, normalizeMenuColour, menuColourName, menuColourClass,
  readMenuColour, writeMenuColour,
} from './learnerMenuColour.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

test('Light navy, Soft orange, then the plain White menu', () => {
  assert.deepEqual(MENU_COLOURS.map((m) => m.id), ['navy', 'orange', 'white'])
  assert.deepEqual(MENU_COLOURS.map((m) => m.name), ['Light navy', 'Soft orange', 'White'])
})

test('new learners and unknown values get Light navy', () => {
  assert.equal(DEFAULT_MENU_COLOUR, 'navy')
  assert.equal(normalizeMenuColour('orange'), 'orange')
  assert.equal(normalizeMenuColour('purple'), 'navy')
  assert.equal(normalizeMenuColour(null), 'navy')
  assert.equal(menuColourName('white'), 'White')
  assert.equal(menuColourName('nope'), 'Light navy')
})

test('the shell class: one per colour, none for White', () => {
  assert.equal(menuColourClass('navy'), 'zs-menu-navy')
  assert.equal(menuColourClass('orange'), 'zs-menu-orange')
  assert.equal(menuColourClass('white'), '')
  assert.equal(menuColourClass(undefined), 'zs-menu-navy')
})

test('with no storage, reading gives Light navy and writing does not throw', () => {
  assert.equal(readMenuColour(), 'navy')
  assert.equal(writeMenuColour('orange'), 'orange')
  assert.equal(writeMenuColour('space'), 'navy')
})

console.log(`learner-menu-colour: ${passed} tests passed`)
