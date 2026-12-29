#!/usr/bin/env node
/**
 * scripts/test-setup-wizard.mjs
 *
 * The first-run setup screen's rules. The two that carry real weight:
 *
 *   • "needs setup" is keyed on the GRADE, so shipping it does not march
 *     every existing learner back through onboarding.
 *   • changing grade never wipes the school or subjects kept in Settings.
 */

import assert from 'node:assert/strict'
import {
  normalizeGrade, initialSetupGrade, needsSetup, startsWithFirstQuiz, buildSetupPatch, resolveSetupSubjects,
} from '../src/features/learnerOnboarding/lib/setupWizardCore.js'

const GRADES = [4, 5, 6, 7]
let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`) }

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

test('the first quiz follows for a learner who had no open grade, and for nobody else', () => {
  assert.equal(startsWithFirstQuiz({ grade: '' }, [7]), true)
  assert.equal(startsWithFirstQuiz({}, [7]), true)
  // Waited in Grade 5, and now has work to do.
  assert.equal(startsWithFirstQuiz({ grade: '5' }, [7]), true)
  // Already learning, only looking.
  assert.equal(startsWithFirstQuiz({ grade: '7' }, [7]), false)
  assert.equal(startsWithFirstQuiz(null, [7]), false)
})

test('the patch writes the grade as a string, and nothing Settings owns', () => {
  // School, subjects and reminders are all chosen in Settings. A key written
  // here, even an empty one, would wipe that choice on a change of grade.
  assert.deepEqual(buildSetupPatch({ grade: 7 }), { grade: '7', learnerSetup: { version: 1 } })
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
