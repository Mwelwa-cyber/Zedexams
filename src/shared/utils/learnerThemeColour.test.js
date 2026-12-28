import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  LEARNER_THEMES, DEFAULT_LEARNER_THEME, normalizeLearnerTheme, learnerThemeName,
  applyLearnerTheme, readLearnerTheme, writeLearnerTheme,
} from './learnerThemeColour.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

test('Teal first, then Royal blue, Purple and Green', () => {
  assert.deepEqual(LEARNER_THEMES.map((t) => t.id), ['teal', 'blue', 'purple', 'green'])
  assert.deepEqual(LEARNER_THEMES.map((t) => t.name), ['Teal', 'Royal blue', 'Purple', 'Green'])
})

test('new learners, unknown values and the old menu colours get Teal', () => {
  assert.equal(DEFAULT_LEARNER_THEME, 'teal')
  assert.equal(normalizeLearnerTheme('purple'), 'purple')
  for (const old of ['navy', 'orange', 'white', null, undefined, '']) assert.equal(normalizeLearnerTheme(old), 'teal')
  assert.equal(learnerThemeName('blue'), 'Royal blue')
  assert.equal(learnerThemeName('nope'), 'Teal')
})

test('with no storage and no page, reading gives Teal and writing does not throw', () => {
  assert.equal(readLearnerTheme(), 'teal')
  assert.equal(writeLearnerTheme('green'), 'green')
  assert.equal(writeLearnerTheme('space'), 'teal')
})

test('the theme goes on <html>; Teal takes it off again', () => {
  const attrs = {}
  globalThis.document = {
    documentElement: {
      setAttribute: (k, v) => { attrs[k] = v },
      removeAttribute: (k) => { delete attrs[k] },
    },
  }
  try {
    applyLearnerTheme('purple')
    assert.deepEqual(attrs, { 'data-learner-theme': 'purple' })
    applyLearnerTheme('teal')
    assert.deepEqual(attrs, {})
  } finally { delete globalThis.document }
})

test('every theme has its colours in learnerThemes.css, and the page applies it at start', () => {
  const css = readFileSync(new URL('../styles/learnerThemes.css', import.meta.url), 'utf8')
  for (const { id } of LEARNER_THEMES) assert.ok(css.includes(`[data-learner-theme='${id}'] {`), `no colours for ${id}`)
  const main = readFileSync(new URL('../../main.jsx', import.meta.url), 'utf8')
  assert.match(main, /import '\.\/shared\/styles\/learnerThemes\.css'/)
  assert.match(main, /^applyLearnerTheme\(\)$/m)
})

console.log(`learner-theme-colour: ${passed} tests passed`)
