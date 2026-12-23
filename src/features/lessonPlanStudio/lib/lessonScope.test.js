/** Run: node src/features/lessonPlanStudio/lib/lessonScope.test.js */
import assert from 'node:assert/strict'
import { planningModeFor, outcomesForRow, scopeFromForm, scopeFromGeneration } from './lessonScope.js'

// A series is CBC only.
assert.equal(planningModeFor('cbc', { planningMode: 'series' }), 'series')
assert.equal(planningModeFor('previous', { planningMode: 'series' }), 'single')
assert.equal(planningModeFor('cbc', null), 'single')

// Outcomes from another subtopic never reach the plan.
const row = { specificOutcomes: ['B1', 'B2'] }
assert.deepEqual(outcomesForRow(['A1', 'B2'], row), ['B2'])
assert.deepEqual(outcomesForRow(['A1'], row), [])
assert.deepEqual(outcomesForRow(['A1'], null), ['A1'], 'a row still loading drops nothing')
assert.deepEqual(outcomesForRow(undefined, row), [])

assert.deepEqual(
  scopeFromForm({
    curriculumMode: 'previous',
    lessonDetails: { grade: 'Grade 5', subject: 'Science Syllabus' },
    topicData: { topic: 'T', subtopic: 'S' },
  }, 2),
  { curriculumMode: 'previous', grade: 'Grade 5', subject: 'Science Syllabus', topic: 'T', subtopic: 'S', term: '2' },
)

// A saved plan describes itself; its raw keys win over the printed ones.
assert.deepEqual(
  scopeFromGeneration({
    inputs: { grade: 'Grade 5', subject: 'Science Syllabus', topic: 'T', subtopic: 'S', term: '1' },
    meta: { subject: 'Science' },
    library: { syllabus: 'OBC', term: 'Term 3' },
  }),
  { curriculumMode: 'previous', grade: 'Grade 5', subject: 'Science Syllabus', topic: 'T', subtopic: 'S', term: '1' },
)
// An older copy with no inputs.
assert.deepEqual(
  scopeFromGeneration({ meta: { grade: 'Grade 4', topic: 'T' }, library: { syllabus: 'CBC', subject: 'Science', term: 'Term 3' } }),
  { curriculumMode: 'cbc', grade: 'Grade 4', subject: 'Science', topic: 'T', subtopic: '', term: 'Term 3' },
)

console.log('lessonScope: all checks passed')
