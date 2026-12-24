#!/usr/bin/env node
/** Run: npm run test:lesson-plan-file-name */
import assert from 'node:assert/strict'
import test from 'node:test'
import { planFileName } from './planFileName.js'

test('a plan file says class, subject, topic and date', () => {
  assert.equal(
    planFileName({
      grade: 'Grade 5', subject: 'Mathematics Syllabus (Grades 4-6)',
      topic: '5.2 FRACTIONS', subtopic: '5.2.1 Equivalent Fractions', date: '2027-01-11',
    }),
    'Grade 5 Mathematics Lesson Plan - Equivalent Fractions 11 Jan 2027',
  )
})

test('missing details are left out, and nothing illegal reaches the file name', () => {
  assert.equal(planFileName({ grade: 'Form 1', subject: 'Biology' }), 'Form 1 Biology Lesson Plan')
  assert.equal(planFileName({}), 'Lesson Plan')
  assert.doesNotMatch(planFileName({ grade: 'Grade 5', subtopic: 'What/why: "force"?' }), /[\\/:*?"<>|]/)
})
