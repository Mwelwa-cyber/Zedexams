import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getGradeSubjects } from '../../../config/curriculum.js'
import { hasGrade7Notes } from './gradeNotes.js'

const seed = JSON.parse(readFileSync(new URL('../../notes/seed/grade7Seed.json', import.meta.url), 'utf8'))
const notes = Object.values(seed).find(Array.isArray)
const shipped = new Set(notes.map((n) => n.subject))
assert.ok(shipped.size > 0, 'the notes bundle lists subjects')

for (const { label } of getGradeSubjects(7)) {
  assert.equal(hasGrade7Notes(label), shipped.has(label),
    `${label}: /grade-7 and the notes we ship disagree on whether it has notes`)
}
console.log('gradeNotes: ok')
