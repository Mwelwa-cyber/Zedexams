// node src/features/notes/reader/readingPrefsCore.test.js
import assert from 'node:assert/strict'
import {
  DEFAULT_READING_PREFS,
  READING_PREFS_KEY,
  normalizeReadingPrefs,
  readReadingPrefs,
  readingClassName,
  readingScale,
  writeReadingPrefs,
} from './readingPrefsCore.js'

let passed = 0
const test = (name, fn) => {
  try { fn(); passed += 1 } catch (err) { console.error(`✗ ${name}`); throw err }
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)) },
    map,
  }
}

test('defaults are lined page, rounded font, normal size', () => {
  assert.deepEqual(normalizeReadingPrefs(null), { ...DEFAULT_READING_PREFS })
  assert.deepEqual(DEFAULT_READING_PREFS, { size: 'm', font: 'rounded', page: 'lines' })
})

test('unknown values fall back one field at a time', () => {
  assert.deepEqual(
    normalizeReadingPrefs({ size: 'huge', font: 'book', page: 'dots' }),
    { size: 'm', font: 'book', page: 'lines' },
  )
})

test('the default page is lined; a plain page with the default font adds no class', () => {
  assert.equal(readingClassName(DEFAULT_READING_PREFS), 'rp-page-lines')
  assert.equal(readingClassName({ size: 'xl' }), 'rp-page-lines')
  assert.equal(readingClassName({ size: 'xl', page: 'plain' }), '')
})

test('font and page choices become classes', () => {
  assert.equal(readingClassName({ font: 'book', page: 'lines' }), 'rp-font-book rp-page-lines')
  assert.equal(readingClassName({ font: 'clear', page: 'squares' }), 'rp-font-clear rp-page-squares')
})

test('size ids map to a text scale', () => {
  assert.equal(readingScale('m'), 1)
  assert.ok(readingScale('s') < 1)
  assert.ok(readingScale('l') > 1 && readingScale('xl') > readingScale('l'))
  assert.equal(readingScale('nope'), 1)
})

test('a written choice reads back on the same device', () => {
  const storage = memoryStorage()
  assert.equal(writeReadingPrefs(storage, { size: 'l', font: 'clear', page: 'squares' }), true)
  assert.deepEqual(readReadingPrefs(storage), { size: 'l', font: 'clear', page: 'squares' })
  assert.ok(storage.map.has(READING_PREFS_KEY))
})

test('a learner who already saved the plain page keeps it', () => {
  const storage = memoryStorage({ [READING_PREFS_KEY]: JSON.stringify({ size: 'm', font: 'rounded', page: 'plain' }) })
  assert.equal(readReadingPrefs(storage).page, 'plain')
})

test('broken or missing storage reads as the defaults and never throws', () => {
  assert.deepEqual(readReadingPrefs(memoryStorage({ [READING_PREFS_KEY]: '{not json' })), { ...DEFAULT_READING_PREFS })
  assert.deepEqual(readReadingPrefs(null), { ...DEFAULT_READING_PREFS })
  const throwing = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.deepEqual(readReadingPrefs(throwing), { ...DEFAULT_READING_PREFS })
  assert.equal(writeReadingPrefs(throwing, { size: 'l' }), false)
})

console.log(`readingPrefsCore: ${passed} passed`)
