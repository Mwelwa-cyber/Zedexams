import assert from 'node:assert/strict'
import { linkDefaults, newPaperDefaults, profileDefaults, termDefaults } from './newPaperDefaults.js'

// In term: that term. Between terms: the one about to open, with its own year.
assert.deepEqual(termDefaults(new Date('2026-06-15T08:00:00+02:00')), { term: '2', year: 2026 })
assert.deepEqual(termDefaults(new Date('2026-12-24T08:00:00+02:00')), { term: '1', year: 2027 })
// Past the last calendar we hold, nothing is claimed.
assert.deepEqual(termDefaults(new Date('2041-06-15T08:00:00+02:00')), {})

assert.deepEqual(profileDefaults({ curriculum: 'cbc', grade: 'G5', subject: 'mathematics' }), {
  grade: '5', subject: 'Mathematics', framework: '2023',
})
assert.equal(profileDefaults({ curriculum: 'previous', grade: 'G7', subject: 'mathematics' }).framework, '2013')
assert.deepEqual(profileDefaults(null), {})
assert.deepEqual(profileDefaults({ curriculum: 'previous', grade: '', subject: '' }), {})

// The name a saved paper reopens with, so the paper keeps its subject.
assert.equal(profileDefaults({ curriculum: 'cbc', grade: 'G5', subject: 'integrated_science' }).subject, 'Integrated Science')
assert.equal(linkDefaults(new URLSearchParams('subject=integrated_science&grade=G5')).subject, 'Integrated Science')

const now = new Date('2026-06-15T08:00:00+02:00')
assert.deepEqual(newPaperDefaults({ now }), { term: '2', year: 2026 })
assert.equal(newPaperDefaults({ now, seed: { curriculum: 'cbc', grade: 'G5', subject: 'mathematics' } }).grade, '5')

console.log('newPaperDefaults: all checks passed')
