/**
 * Run: node src/utils/profileSubjects.test.js
 */
import assert from 'node:assert/strict'
import { cleanSubjectList, profileSubjects, MAX_PROFILE_SUBJECTS } from './profileSubjects.js'

// Old single-subject accounts keep working.
assert.deepEqual(profileSubjects({ subject: 'Mathematics' }), ['Mathematics'])
assert.deepEqual(profileSubjects({ subject: '  Science ' }), ['Science'])
assert.deepEqual(profileSubjects({ subject: '' }), [])
assert.deepEqual(profileSubjects(null), [])
assert.deepEqual(profileSubjects({}), [])

// New accounts: the list wins, in the order picked.
assert.deepEqual(
  profileSubjects({ subject: 'Mathematics', subjects: ['Mathematics', 'Science'] }),
  ['Mathematics', 'Science'],
)
// An empty or broken list falls back to the single field.
assert.deepEqual(profileSubjects({ subject: 'History', subjects: [] }), ['History'])
assert.deepEqual(profileSubjects({ subject: 'History', subjects: 'Maths' }), ['History'])

// Cleaning: blanks, non-strings and repeats go; the cap holds.
assert.deepEqual(cleanSubjectList([' Maths ', '', null, 3, 'maths', 'Science']), ['Maths', 'Science'])
assert.equal(cleanSubjectList(Array.from({ length: 40 }, (_, i) => `S${i}`)).length, MAX_PROFILE_SUBJECTS)
assert.equal(cleanSubjectList(['x'.repeat(200)])[0].length, 80)
assert.deepEqual(cleanSubjectList(undefined), [])

console.log('✓ profileSubjects: single-subject and multi-subject profiles read the same way')
