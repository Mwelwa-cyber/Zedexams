import assert from 'node:assert/strict'
import { normalizePrefs, firedToday, readReminderPrefs, readFired, markFired } from './reminderPrefs.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

test('reminders are on, and browser notifications and phone ringing off, until chosen', () => {
  assert.deepEqual(normalizePrefs(null), { on: true, notify: false, ring: false })
  assert.deepEqual(normalizePrefs({ on: false, notify: true }), { on: false, notify: true, ring: false })
  assert.deepEqual(normalizePrefs({ notify: 'yes', ring: 'yes' }), { on: true, notify: false, ring: false })
  assert.deepEqual(normalizePrefs({ ring: true }), { on: true, notify: false, ring: true })
})

test('a fired list from another day reads empty', () => {
  assert.deepEqual(firedToday({ day: '2026-12-16', keys: ['a'] }, '2026-12-17'), [])
  assert.deepEqual(firedToday({ day: '2026-12-17', keys: ['a', 3] }, '2026-12-17'), ['a'])
  assert.deepEqual(firedToday(null, '2026-12-17'), [])
})

test('with no storage, reading gives defaults and writing does not throw', () => {
  assert.deepEqual(readReminderPrefs(), { on: true, notify: false, ring: false })
  assert.deepEqual(readFired('2026-12-17'), [])
  assert.deepEqual(markFired('2026-12-17', 'k'), ['k'])
})

console.log(`study-timetable-reminders: ${passed} tests passed`)
