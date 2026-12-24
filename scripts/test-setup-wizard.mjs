#!/usr/bin/env node
/**
 * scripts/test-setup-wizard.mjs
 *
 * The first-run setup wizard's rules. The two that carry real weight:
 *
 *   • "needs setup" is keyed on the GRADE, so shipping the wizard does not
 *     march every existing learner back through onboarding.
 *   • resolveSetupStep is TOTAL — no URL reaches a screen it has not earned.
 */

import assert from 'node:assert/strict'
import {
  SETUP_STEP, SETUP_STEPS, normalizeGrade, initialSetupGrade, needsSetup, resolveSetupStep,
  stepIndex, nextStep, prevStep, canAdvance, buildSetupPatch, resolveSetupSubjects, cleanSchoolName, SCHOOL_NAME_MAX_LENGTH,
} from '../src/features/learnerOnboarding/lib/setupWizardCore.js'

const GRADES = [4, 5, 6, 7]
let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`) }

test('set-up asks two things: the grade, then the subjects', () => {
  assert.deepEqual(SETUP_STEPS, ['grade', 'subjects'])
})

test('an old link to a screen that was taken out opens the first question', () => {
  for (const requested of ['zed', 'notifications']) {
    assert.equal(resolveSetupStep({ requested, grade: 7 }), SETUP_STEP.GRADE)
  }
})

test('normalizeGrade reads what Firestore actually stores', () => {
  assert.equal(normalizeGrade('7', GRADES), 7)
  assert.equal(normalizeGrade(7, GRADES), 7)
  assert.equal(normalizeGrade(' 7 ', GRADES), 7)
  assert.equal(normalizeGrade('', GRADES), null)
  assert.equal(normalizeGrade(null, GRADES), null)
  assert.equal(normalizeGrade(undefined, GRADES), null)
  assert.equal(normalizeGrade('seven', GRADES), null)
  assert.equal(normalizeGrade('7.5', GRADES), null)
})

test('a grade the catalogue does not serve is not a grade', () => {
  // Grade 8/9 are `active: false` in ALL_GRADES — there is no content behind
  // them, so a profile carrying one still needs setting up.
  assert.equal(normalizeGrade(9, GRADES), null)
  assert.equal(needsSetup({ grade: 9 }, GRADES), true)
})

test('the only open grade is picked for a learner with none, never over a stored one', () => {
  assert.equal(initialSetupGrade('', [7]), 7)
  assert.equal(initialSetupGrade(undefined, [7]), 7)
  assert.equal(initialSetupGrade('7', [7]), 7)
  assert.equal(initialSetupGrade('5', [7]), null)
  assert.equal(initialSetupGrade('', [6, 7]), null)
})

test('an existing learner is NOT sent back through onboarding', () => {
  // The whole reason the test is on the grade rather than a completion flag.
  assert.equal(needsSetup({ grade: '7' }, GRADES), false)
  assert.equal(needsSetup({ grade: 4 }, GRADES), false)
  // …even though they carry no learnerSetup record at all.
  assert.equal(needsSetup({ grade: '6', learnerSetup: undefined }, GRADES), false)
})

test('a learner with no grade needs setup; a missing profile does not', () => {
  assert.equal(needsSetup({ grade: '' }, GRADES), true)
  assert.equal(needsSetup({}, GRADES), true)
  // No profile yet = still loading. Redirecting here would bounce every
  // learner through the wizard for one frame on every cold start.
  assert.equal(needsSetup(null, GRADES), false)
  assert.equal(needsSetup(undefined, GRADES), false)
})

test('resolveSetupStep is total — every input lands on a legal step', () => {
  for (const requested of [undefined, null, '', 'banana', 0, {}, [], 'GRADE']) {
    assert.ok(SETUP_STEPS.includes(resolveSetupStep({ requested, grade: 7 })),
      `illegal step for ${JSON.stringify(requested)}`)
  }
})

test('subjects cannot be deep-linked before a grade exists', () => {
  assert.equal(resolveSetupStep({ requested: 'subjects', grade: null }), SETUP_STEP.GRADE)
  assert.equal(resolveSetupStep({ requested: 'subjects', grade: '' }), SETUP_STEP.GRADE)
  assert.equal(resolveSetupStep({ requested: 'subjects', grade: 7 }), 'subjects')
})

test('the grade blocks; nothing else does', () => {
  assert.equal(canAdvance(SETUP_STEP.GRADE, { grade: null }), false)
  assert.equal(canAdvance(SETUP_STEP.GRADE, {}), false)
  assert.equal(canAdvance(SETUP_STEP.GRADE, { grade: 7 }), true)
  // Picking no subjects is a legal answer, not an incomplete one.
  assert.equal(canAdvance(SETUP_STEP.SUBJECTS, { subjects: [] }), true)
})

test('step navigation stops at both ends', () => {
  assert.equal(stepIndex('grade'), 0)
  assert.equal(stepIndex('subjects'), 1)
  assert.equal(stepIndex('nope'), -1)
  assert.equal(prevStep('grade'), null)
  assert.equal(nextStep('subjects'), null)
  assert.equal(nextStep('grade'), 'subjects')
  assert.equal(prevStep('subjects'), 'grade')
  assert.equal(nextStep('nope'), null)
  assert.equal(prevStep('nope'), null)
})

test('the patch writes the grade as a string, matching every existing reader', () => {
  const patch = buildSetupPatch({ grade: 7, subjects: ['english'] })
  assert.equal(patch.grade, '7')
  assert.deepEqual(patch.learnerSubjects, ['english'])
})

test('the school moved here from sign-up: saved when given, never wiped when blank', () => {
  assert.equal(buildSetupPatch({ grade: 7, school: '  Lusaka   Academy ' }).school, 'Lusaka Academy')
  // A blank answer writes nothing, so a school saved elsewhere survives.
  assert.equal('school' in buildSetupPatch({ grade: 7, school: '   ' }), false)
  assert.equal('school' in buildSetupPatch({ grade: 7 }), false)
  assert.equal(cleanSchoolName('x'.repeat(500)).length, SCHOOL_NAME_MAX_LENGTH)
  assert.equal(cleanSchoolName(42), '')
})

test('set-up writes nothing about reminders', () => {
  // updateDoc replaces a map whole, so a partial one would wipe the choices
  // already made in Settings.
  assert.deepEqual(Object.keys(buildSetupPatch({ grade: 7, subjects: [] })).sort(), ['grade', 'learnerSetup', 'learnerSubjects'])
})

test('the patch never writes junk into the subject list', () => {
  const patch = buildSetupPatch({ grade: 7, subjects: ['english', '', null, 3, 'science'] })
  assert.deepEqual(patch.learnerSubjects, ['english', 'science'])
})

test('an empty pick means EVERY subject, never none', () => {
  const all = ['english', 'mathematics', 'science']
  assert.deepEqual(resolveSetupSubjects([], all), all)
  assert.deepEqual(resolveSetupSubjects(null, all), all)
  assert.deepEqual(resolveSetupSubjects(undefined, all), all)
  assert.deepEqual(resolveSetupSubjects(['english'], all), ['english'])
})

test('a subject the new grade does not sit is dropped, not shown', () => {
  // Moving up a grade must not carry a subject the new grade has no catalogue
  // for — that is a card that opens onto nothing.
  const g7 = ['english', 'mathematics', 'science']
  assert.deepEqual(resolveSetupSubjects(['english', 'cinyanja'], g7), ['english'])
  // …and if NOTHING survives, fall back to the full set rather than to empty.
  assert.deepEqual(resolveSetupSubjects(['cinyanja'], g7), g7)
})

console.log(`\nsetup-wizard: ${passed} tests passed`)
