import assert from 'node:assert/strict'
import {
  cardMetaLine,
  classSubjectLabel,
  formatSavedStamp,
  numberedTitles,
} from './libraryCardLabels.js'

const now = new Date(2026, 11, 20, 12, 0)

assert.equal(formatSavedStamp(new Date(2026, 11, 20, 9, 31), now), '20 Dec, 09:31')
assert.equal(formatSavedStamp(new Date(2026, 11, 20, 21, 5), now), '20 Dec, 21:05')
assert.equal(formatSavedStamp(new Date(2025, 0, 3, 7, 0), now), '3 Jan 2025, 07:00')
assert.equal(formatSavedStamp({ toDate: () => new Date(2026, 11, 19, 14, 2) }, now), '19 Dec, 14:02')
assert.equal(formatSavedStamp(null, now), '')

const plan = {
  id: 'b',
  tool: 'lesson_plan',
  createdAt: new Date(2026, 11, 20, 9, 31),
  inputs: { grade: 'Grade 4', subject: 'Science Syllabus (Grades 4-6)' },
  output: { header: { class: 'Grade 4', subject: 'Integrated Science' } },
}
assert.equal(classSubjectLabel(plan), 'Grade 4 Integrated Science')
assert.equal(cardMetaLine(plan, now), 'Grade 4 Integrated Science · 20 Dec, 09:31')
assert.equal(cardMetaLine({ createdAt: new Date(2026, 11, 20, 9, 31) }, now), '20 Dec, 09:31')

// An assessment paper has no header, only the codes the studio stored.
const paper = (grade, subject, library) => ({ tool: 'assessment', output: {}, inputs: { grade, subject }, library })
assert.equal(classSubjectLabel(paper('4', 'integrated_science')), 'Grade 4 Integrated Science')
assert.equal(classSubjectLabel(paper('ECE_R', 'literacy')), 'Reception Literacy')
assert.equal(
  classSubjectLabel(paper('G8', 'mathematics', { gradeForm: 'Grade 8', subject: 'Mathematics' })),
  'Grade 8 Mathematics',
)

const items = [
  { id: 'b', createdAt: new Date(2026, 11, 20, 9, 31), t: 'Human Body — Respiratory System' },
  { id: 'a', createdAt: new Date(2026, 11, 19, 8, 0), t: 'Human Body — Respiratory System' },
  { id: 'c', createdAt: new Date(2026, 11, 20, 10, 0), t: 'human body — respiratory system ' },
  { id: 'd', createdAt: new Date(2026, 11, 20, 11, 0), t: 'Water Cycle' },
]
const titles = numberedTitles(items, (i) => i.t)
assert.equal(titles.get('a'), 'Human Body — Respiratory System')
assert.equal(titles.get('b'), 'Human Body — Respiratory System (2)')
assert.equal(titles.get('c'), 'human body — respiratory system (3)')
assert.equal(titles.get('d'), 'Water Cycle')

console.log('libraryCardLabels: all assertions passed')
