// Run: npm run test:saved-home
import assert from 'node:assert/strict'
import { mergeLiveOverSaved, savedHomeKey, savedHomeMarker, savedHomeUsable } from './savedHomeCore.js'

const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i) }))
const full = {
  results: rows(3), noteProgress: rows(2), materials: rows(60), quizzes: rows(20),
  stats: { xp: 5 }, statsRead: true, fromServer: true,
}

// A marker is per account and grade: a shared phone, or a learner who moves up.
assert.notEqual(savedHomeKey('a', '7'), savedHomeKey('b', '7'))
assert.notEqual(savedHomeKey('a', '7'), savedHomeKey('a', '8'))

// Only a full load from the server is remembered.
assert.deepEqual(savedHomeMarker(full), { materials: 60, quizzes: 20, noteProgress: 2, results: 3, stats: true })
for (const broken of [
  null, { ...full, fromServer: false }, { ...full, statsRead: false },
  { ...full, materials: null }, { ...full, noteProgress: null }, { ...full, quizzes: [] }, { ...full, quizzes: null },
]) assert.equal(savedHomeMarker(broken), null)

// The trap: one note opened on its own is not the grade's notes.
const marker = savedHomeMarker(full)
assert.equal(savedHomeUsable(marker, full), true)
assert.equal(savedHomeUsable(marker, { ...full, materials: rows(1) }), false)
assert.equal(savedHomeUsable(marker, { ...full, quizzes: rows(19) }), false)
assert.equal(savedHomeUsable(marker, { ...full, stats: null }), false, 'a missing stats doc would draw a streak of 0')
assert.equal(savedHomeUsable({ ...marker, stats: false }, { ...full, stats: null }), true)
assert.equal(savedHomeUsable(null, full), false)
assert.equal(savedHomeUsable({}, full), false)

// Fresh results replace the saved copy, including a number that went down.
const fresh = { ...full, materials: rows(59), stats: null }
const replaced = mergeLiveOverSaved(fresh, full)
assert.equal(replaced.kept, false)
assert.equal(replaced.inputs.materials.length, 59)
assert.equal(replaced.inputs.stats, null)

// A read that failed does not blank what is on screen.
const failed = { results: [], noteProgress: null, materials: null, quizzes: [], stats: null, statsRead: false, fromServer: false }
const held = mergeLiveOverSaved(failed, full)
assert.equal(held.kept, true)
assert.equal(held.inputs.materials.length, 60)
assert.equal(held.inputs.noteProgress.length, 2)
assert.equal(held.inputs.results.length, 3)
assert.equal(held.inputs.quizzes.length, 20)
assert.deepEqual(held.inputs.stats, { xp: 5 })

// Exams follow the same rule: a read that failed keeps the saved list.
assert.equal(mergeLiveOverSaved({ ...full, attempts: null }, { ...full, attempts: rows(1) }).inputs.attempts.length, 1)
assert.equal(mergeLiveOverSaved({ ...full, attempts: [] }, { ...full, attempts: rows(1) }).inputs.attempts.length, 0)

// With no saved copy the live answer is used as it is.
assert.deepEqual(mergeLiveOverSaved(failed, null), { inputs: failed, kept: false })

console.log('saved-home: all assertions passed')
