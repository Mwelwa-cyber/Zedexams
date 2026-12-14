// Run: npm run test:reading-resume  (also via npm run test:all)
//
// "Carry on where you stopped, or start over?" — the resume point merged
// from this device and the learner's account, the recap of the last
// section read, and the note's end-of-topic quiz.

import assert from 'node:assert/strict'
import { endQuizOf, resolveResume, sectionRecap, stepProgress } from './readingResume.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

test('resumes at the further of this device and the account', () => {
  assert.deepEqual(resolveResume({ localStep: 1, remote: { status: 'in-progress', step: 3 }, maxStep: 5 }), { step: 3, ask: true })
  assert.deepEqual(resolveResume({ localStep: 4, remote: { status: 'in-progress', step: 2 }, maxStep: 5 }), { step: 4, ask: true })
})

test('a new note, or one only opened, starts at the top without asking', () => {
  assert.deepEqual(resolveResume({ localStep: 0, remote: null, maxStep: 5 }), { step: 0, ask: false })
  assert.deepEqual(resolveResume({ localStep: 0, remote: { status: 'in-progress', percent: 0 }, maxStep: 5 }), { step: 0, ask: false })
})

test('a finished note opened in Learn again starts from the top', () => {
  assert.deepEqual(resolveResume({ localStep: 3, remote: { status: 'completed', step: 5 }, maxStep: 5 }), { step: 0, ask: false })
})

test('every section revealed: no question, the note opens whole', () => {
  assert.deepEqual(resolveResume({ localStep: 5, remote: null, maxStep: 5 }), { step: 5, ask: false })
})

test('a step past the note as it is now is clamped (sections removed since)', () => {
  assert.deepEqual(resolveResume({ localStep: 9, remote: null, maxStep: 4 }), { step: 4, ask: false })
  assert.deepEqual(resolveResume({ localStep: 'x', remote: { step: -2 }, maxStep: 4 }), { step: 0, ask: false })
})

test('the account record for a step never says finished', () => {
  assert.deepEqual(stepProgress(2, 4), { step: 2, maxStep: 4, percent: 50 })
  assert.deepEqual(stepProgress(4, 4), { step: 4, maxStep: 4, percent: 99 })
  assert.deepEqual(stepProgress(7, 4), { step: 4, maxStep: 4, percent: 99 })
  assert.deepEqual(stepProgress(1, 0), { step: 0, maxStep: 0, percent: 0 })
})

const blocks = [
  { type: 'p', text: 'Intro before any section.' },
  { type: 'heading', level: 2, text: 'What is a noun?' },
  { type: 'p', text: 'A **noun** is a [[naming word]]. It names a person, place or thing. Nouns are everywhere in English and you use them every day.' },
  { type: 'heading', level: 3, text: 'A sub-heading is not a section' },
  { type: 'heading', level: 2, text: 'Proper nouns' },
  { type: 'list', items: ['Proper nouns start with a capital letter.', 'Lusaka'] },
  { type: 'heading', text: 'Practice' },
  { type: 'quiz', quizId: 'q-nouns', quizTitle: 'Nouns quiz' },
]

test('recaps the last section read: its heading and opening, markup removed', () => {
  assert.deepEqual(sectionRecap(blocks, 1), {
    section: 1,
    heading: 'What is a noun?',
    text: 'A noun is a naming word. It names a person, place or thing. Nouns are everywhere in English and you use them every day.',
  })
  assert.deepEqual(sectionRecap(blocks, 2), { section: 2, heading: 'Proper nouns', text: 'Proper nouns start with a capital letter.' })
})

test('a long opening is cut at a sentence', () => {
  const r = sectionRecap(blocks, 1, { limit: 70 })
  assert.equal(r.text, 'A noun is a naming word. It names a person, place or thing.')
})

test('no recap before the first section or past the last', () => {
  assert.equal(sectionRecap(blocks, 0), null)
  assert.equal(sectionRecap(blocks, 9), null)
  assert.equal(sectionRecap(null, 1), null)
})

test('the end quiz is the last quiz the note links', () => {
  assert.deepEqual(endQuizOf(blocks), { quizId: 'q-nouns', quizTitle: 'Nouns quiz' })
  assert.equal(endQuizOf([{ type: 'p', text: 'x' }]), null)
  assert.equal(endQuizOf(undefined), null)
})

console.log(`\n${pass} passed${process.exitCode ? ' — FAILURES above' : ''}`)
