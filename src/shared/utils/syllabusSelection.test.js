import assert from 'node:assert/strict'
import { competencesOf, resolveSelection, selectionToPromptText, toggleActivity } from './syllabusSelection.js'

const cbc = {
  topic: '1. Numbers', subtopic: '1.1 Counting', specificCompetence: 'A',
  learningActivities: ['a1', 'a2'], expectedStandard: 'S1',
  competences: [
    { specificCompetence: 'A', learningActivities: ['a1', 'a2'], expectedStandard: 'S1' },
    { specificCompetence: 'B', learningActivities: ['b1'], expectedStandard: 'S2' },
  ],
}
assert.equal(competencesOf(cbc).length, 2)
assert.equal(resolveSelection(cbc).competence.text, 'A')
assert.equal(resolveSelection(cbc, { competence: 'B' }).standard, 'S2')
assert.equal(resolveSelection(cbc, { competence: 'stale' }).competence.text, 'A')
assert.deepEqual(resolveSelection(cbc, { activities: ['a2', 'zzz'] }).activities, ['a2'])
assert.equal(resolveSelection(null), null)

const old = { topic: 'T', subtopic: 'S', specificOutcomes: ['o1', 'o2'] }
assert.equal(resolveSelection(old).curriculumMode, 'previous')
assert.equal(competencesOf(old).length, 2)

const single = { topic: 'T', subtopic: 'T', specificCompetence: 'X', learningActivities: ['x'], expectedStandard: '' }
assert.equal(resolveSelection(single).curriculumMode, 'cbc')
assert.ok(!selectionToPromptText(resolveSelection(single)).includes('Sub-topic'))
assert.ok(selectionToPromptText(resolveSelection(cbc)).includes('- a1'))

assert.deepEqual(toggleActivity(null, ['a', 'b'], 'a'), ['b'])
assert.deepEqual(toggleActivity(['b'], ['a', 'b'], 'a'), ['a', 'b'])
console.log('syllabusSelection: ok')
