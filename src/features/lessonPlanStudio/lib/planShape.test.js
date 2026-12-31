/**
 * Tests for planShape — the canonical lesson-plan stage normaliser shared by
 * the editor, the preview renderer and the Word export.
 *
 * Run: node src/features/lessonPlanStudio/lib/planShape.test.js
 */

import assert from 'node:assert'
import {
  fitStageMinutes,
  toLines,
  linesToText,
  parseDurationMinutes,
  readStage,
  writeStage,
  normalizePlanShape,
  stagesForEditing,
  writeStageDraft,
  tidyPlanStages,
} from './planShape.js'
import { blankPlan } from './blankPlan.js'

let passed = 0
function ok(label, cond) {
  assert.ok(cond, label)
  passed += 1
  console.log(`  ✓ ${label}`)
}

console.log('toLines / linesToText')
ok('array trimmed + emptied', JSON.stringify(toLines([' a ', '', 'b'])) === JSON.stringify(['a', 'b']))
ok('newline string split', JSON.stringify(toLines('a\nb')) === JSON.stringify(['a', 'b']))
ok('semicolon string split', JSON.stringify(toLines('a; b')) === JSON.stringify(['a', 'b']))
ok('linesToText joins on newline', linesToText(['a', 'b']) === 'a\nb')

console.log('\nparseDurationMinutes')
ok('reads durationMinutes', parseDurationMinutes({ durationMinutes: 12 }) === 12)
ok('parses "10 minutes"', parseDurationMinutes({ duration: '10 minutes' }) === 10)
ok('0 when absent', parseDurationMinutes({}) === 0)

console.log('\nreadStage — accepts either field family')
{
  const fromArrays = readStage({
    name: 'INTRODUCTION', durationMinutes: 5,
    teacherActivities: ['Ask a question'],
    learnerActivities: ['Answer'],
    assessmentCriteria: ['Responds'],
  })
  ok('array family read', fromArrays.teacherActivities[0] === 'Ask a question' &&
    fromArrays.learnerActivities[0] === 'Answer' && fromArrays.assessmentCriteria[0] === 'Responds')

  const fromStrings = readStage({
    name: 'DEVELOPMENT', duration: '15 min',
    teacher: 'Demonstrate\nGuide', pupils: 'Observe\nPractise', assessment: 'Draws correctly',
  })
  ok('string family read into arrays',
    fromStrings.teacherActivities.length === 2 && fromStrings.learnerActivities[1] === 'Practise')
  ok('duration parsed from string', fromStrings.durationMinutes === 15)
}

console.log('\nwriteStage — emits BOTH families + preserves extras')
{
  const out = writeStage({
    name: 'CONCLUSION', durationMinutes: 8,
    teacherActivities: ['Summarise'], learnerActivities: ['Recap'], assessmentCriteria: ['States points'],
  }, { content: 'old content column', methods: 'discussion' })
  ok('teacher string mirror', out.teacher === 'Summarise')
  ok('learner array + pupils mirror', out.learnerActivities[0] === 'Recap' && out.pupils === 'Recap')
  ok('assessment both', out.assessmentCriteria[0] === 'States points' && out.assessment === 'States points')
  ok('duration string derived', out.duration === '8 min' && out.durationMinutes === 8)
  ok('preserves unknown fields', out.content === 'old content column' && out.methods === 'discussion')
}
ok('empty minutes → empty duration string', writeStage({ name: 'X' }).duration === '')

console.log('\nnormalizePlanShape — round-trips a model that emitted only arrays')
{
  const plan = {
    lessonGoal: 'Goal',
    stages: [
      { name: 'INTRODUCTION', durationMinutes: 5, teacherActivities: ['Greet'], learnerActivities: ['Reply'], assessmentCriteria: ['Greets'] },
    ],
  }
  const norm = normalizePlanShape(plan)
  ok('adds string mirror for preview', norm.stages[0].teacher === 'Greet' && norm.stages[0].pupils === 'Reply')
  ok('keeps array for export', Array.isArray(norm.stages[0].teacherActivities))
  ok('top-level untouched', norm.lessonGoal === 'Goal')
  ok('original not mutated', plan.stages[0].teacher === undefined)
}
ok('non-object passes through', normalizePlanShape(null) === null)
ok('missing stages tolerated', Array.isArray(normalizePlanShape({ lessonGoal: 'x' }).stages) === false)

console.log('\nnormalizePlanShape — folds variant top-level keys onto canonical ones')
{
  const norm = normalizePlanShape({
    generalCompetencies: ['Communication'],
    specificCompetency: '4.5.1 Joining of Materials',
    teachingMaterials: ['Glue', 'Wood'],
    expectedStandards: 'Materials joined correctly.',
  })
  ok('generalCompetencies -> generalCompetences', norm.generalCompetences[0] === 'Communication')
  ok('specificCompetency -> specificCompetence', norm.specificCompetence === '4.5.1 Joining of Materials')
  ok('teachingMaterials -> materials', norm.materials[1] === 'Wood')
  ok('expectedStandards -> expectedStandard', norm.expectedStandard === 'Materials joined correctly.')
}
{
  // A correct canonical key is never overwritten by a stray variant.
  const norm = normalizePlanShape({ generalCompetences: ['Right'], generalCompetencies: ['Wrong'] })
  ok('canonical key wins over variant', norm.generalCompetences[0] === 'Right')
}

console.log('\nstagesForEditing')
ok('maps to canonical', stagesForEditing({ stages: [{ name: 'A', teacher: 'do' }] })[0].teacherActivities[0] === 'do')
ok('empty when no stages', stagesForEditing({}).length === 0)

console.log('\ntyping in the editor — nothing is tidied until save')
{
  const typed = writeStageDraft({
    name: 'CLASS ', durationMinutes: 5,
    teacherActivities: ['Ask ', ''], learnerActivities: [], assessmentCriteria: [],
  }, { content: 'kept' })
  const [back] = stagesForEditing({ stages: [typed] })
  ok('trailing space in the name survives', back.name === 'CLASS ')
  ok('trailing space and the new row survive', JSON.stringify(back.teacherActivities) === JSON.stringify(['Ask ', '']))
  ok('the preview string is still tidy', typed.teacher === 'Ask' && typed.content === 'kept')
  const saved = tidyPlanStages({ lessonGoal: 'g', stages: [typed] })
  ok('saving tidies the stage', saved.stages[0].name === 'CLASS' && JSON.stringify(saved.stages[0].teacherActivities) === JSON.stringify(['Ask']))
}

{
  const plan = (...m) => ({ stages: m.map((n, i) => ({ name: `S${i}`, duration: `${n} min` })) })
  const fit = (p, target) => fitStageMinutes(p, target).stages.map((s) => parseDurationMinutes(s)).join('+')
  ok('missing minutes go to the longest stage', fit(plan(10, 50, 10), 80) === '10+60+10')
  ok('extra minutes come off the longest stage', fit(plan(5, 30, 10), 40) === '5+25+10')
  ok('a plan that is far too long is scaled', fit(plan(10, 40, 30), 40) === '5+20+15')
  ok('minutes that add up are untouched', fitStageMinutes(plan(5, 30, 5), 40).stages[1].duration === '30 min')
  ok('a stage with no time is left alone', fit({ stages: [{ name: 'A', duration: '' }, { name: 'B', duration: '30 min' }] }, 40) === '0+30')
  ok('a semicolon inside a line stays', JSON.stringify(toLines('Draw it; label it\nShow it')) === JSON.stringify(['Draw it; label it', 'Show it']))
}

console.log('\nblankPlan — a plan the teacher writes')
{
  const minutes = (p) => p.stages.map((s) => s.durationMinutes).reduce((a, b) => a + b, 0)
  const names = (p) => p.stages.map((s) => s.name).join(' > ')
  const cbc = blankPlan({
    curriculumMode: 'cbc', duration: 80,
    subtopicRow: { specificCompetence: '4.1.1 Count objects', expectedStandard: 'Objects counted.' },
  })
  ok('CBC: the syllabus lines are filled in', cbc.specificCompetence === '4.1.1 Count objects' && cbc.expectedStandard === 'Objects counted.')
  ok('CBC: the rest is empty, and has its place in the editor', cbc.lessonGoal === '' && cbc.rationale === '' && cbc.materials.length === 0)
  ok('CBC: five stages that add up to the lesson', cbc.stages.length === 5 && minutes(cbc) === 80)
  const old = blankPlan({ curriculumMode: 'previous', duration: 40, outcomes: ['Add fractions'] })
  ok('Previous: the chosen outcomes, three stages', old.specificOutcomes[0] === 'Add fractions' &&
    names(old) === 'INTRODUCTION > DEVELOPMENT > CONCLUSION' && minutes(old) === 40)
  ok('Previous: a class exercise that was asked for has its stage',
    names(blankPlan({ curriculumMode: 'previous', classExercise: true })) === 'INTRODUCTION > DEVELOPMENT > CLASS EXERCISE > CONCLUSION')
  ok('with nothing known it is still a plan', blankPlan().stages.length === 5)
}

console.log(`\n✅ planShape — ${passed} assertions passed`)
