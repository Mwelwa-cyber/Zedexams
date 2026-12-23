import assert from 'node:assert/strict'
import { pickedSubjectsFirst, resolveSetupSubjects, togglePickedSubject } from './learnerSubjects.js'

const all = ['english', 'mathematics', 'science', 'social-studies']
const rows = all.map((id) => ({ id }))
const ids = (list) => list.map((s) => s.id)

// No pick, or a pick the grade does not take: the grade's own order, untouched.
assert.equal(pickedSubjectsFirst(rows, []), rows)
assert.equal(pickedSubjectsFirst(rows, undefined), rows)
assert.equal(pickedSubjectsFirst(rows, ['cinyanja']), rows)
assert.deepEqual(pickedSubjectsFirst(null, ['english']), [])

// A pick comes first and hides nothing.
assert.deepEqual(ids(pickedSubjectsFirst(rows, ['science', 'mathematics'])),
  ['mathematics', 'science', 'english', 'social-studies'])
assert.deepEqual(pickedSubjectsFirst([{ key: 'a' }, { key: 'b' }], ['b'], (s) => s.key).map((s) => s.key), ['b', 'a'])

// Switching one off from "all" leaves the rest; all or none reads as no pick.
assert.deepEqual(togglePickedSubject([], all, 'science'), ['english', 'mathematics', 'social-studies'])
assert.deepEqual(togglePickedSubject(['english', 'mathematics', 'social-studies'], all, 'science'), [])
assert.deepEqual(togglePickedSubject(['english'], all, 'english'), [])
assert.deepEqual(togglePickedSubject(['english', 'cinyanja'], all, 'science'), ['english', 'science'])
assert.deepEqual(resolveSetupSubjects(['english'], all), ['english'])

console.log('learner subjects — all passed')
