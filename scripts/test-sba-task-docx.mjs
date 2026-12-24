/**
 * Unit tests for src/engines/export-engine/sbaTaskToDocx.js — the SBA Word export now renders
 * the task sheet through the shared paper-layout block renderer, with the
 * marking scheme appended only on the teacher copy.
 *
 * Plain `node` assertions. Run: `npm run test:sba-docx` or
 * `node scripts/test-sba-task-docx.mjs`.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Document, Packer } from 'docx'
import { buildSbaTaskChildren, buildSbaTaskDocument } from '../src/engines/export-engine/sbaTaskToDocx.js'

let passed = 0
async function test(name, fn) {
  await fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const task = {
  header: {
    title: 'Reading Comprehension: The Lost Goat',
    subject: 'english',
    grade: 'G5',
    taskType: 'reading_comprehension',
    skill: 'Reading',
    term: 'Term 1',
    duration: '40 minutes',
    totalMarks: 12,
    bloomLevels: ['Comprehension'],
    outcomeRefs: ['5.1.1'],
  },
  instructions: 'Read the passage and answer all the questions.',
  stimulus: 'Once upon a time there was a goat...',
  questions: [
    { number: 1, prompt: 'Where did the goat live?', marks: 2, answer: 'On a farm', markAllocation: [{ description: 'farm', marks: 2 }] },
    { number: 2, prompt: 'Write a short paragraph about the goat.', marks: 10, answer: 'Model paragraph...', markAllocation: [] },
  ],
  markingScheme: { style: 'answer_key', notes: 'Award full marks for relevance.', criteria: [] },
}

// A rubric-only task (oral/practical) with no written questions.
const rubricTask = {
  header: { title: 'Prepared Speech', subject: 'english', grade: 'G6', taskType: 'prepared_speech', skill: 'Listening & Speaking', totalMarks: 10 },
  instructions: 'Deliver a 2-minute prepared speech.',
  stimulus: '',
  questions: [],
  markingScheme: {
    style: 'oral_observation',
    notes: 'Observe each pupil.',
    criteria: [
      { name: 'Fluency', maxMarks: 5, descriptor: 'Speaks smoothly' },
      { name: 'Content', maxMarks: 5, descriptor: 'Stays on topic' },
    ],
  },
}

console.log('sbaTaskToDocx')

await test('learner copy is just the paper (no marking scheme appended)', async () => {
  const learner = await buildSbaTaskChildren(task, { includeAnswers: false })
  const teacher = await buildSbaTaskChildren(task, { includeAnswers: true })
  assert.ok(learner.length > 0, 'learner copy has content')
  assert.ok(teacher.length > learner.length, 'teacher copy adds the marking scheme')
})

await test('teacher copy appends a marking scheme for a rubric-only task', async () => {
  const learner = await buildSbaTaskChildren(rubricTask, { includeAnswers: false })
  const teacher = await buildSbaTaskChildren(rubricTask, { includeAnswers: true })
  assert.ok(teacher.length > learner.length)
})

await test('builds a valid docx Document (teacher + learner)', async () => {
  const teacherDoc = await buildSbaTaskDocument(task, { includeAnswers: true })
  const learnerDoc = await buildSbaTaskDocument(task, { includeAnswers: false })
  assert.ok(teacherDoc instanceof Document)
  assert.ok(learnerDoc instanceof Document)
})

await test('does not throw on a minimal task', async () => {
  const doc = await buildSbaTaskDocument({ header: { title: 'X', grade: 'G5', subject: 'mathematics' }, questions: [{ number: 1, prompt: 'Add 2 + 2', marks: 1 }] })
  assert.ok(doc instanceof Document)
})

// The parts of the real file, as Word reads them.
async function wordParts(doc) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sba-docx-'))
  try {
    const file = path.join(dir, 'task.docx')
    writeFileSync(file, await Packer.toBuffer(doc))
    const read = (entry) => execFileSync('unzip', ['-p', file, entry], { encoding: 'utf8' })
    const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n')
    return {
      body: read('word/document.xml'),
      footers: names.filter((n) => /^word\/footer\d+\.xml$/.test(n)).map(read),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

await test('the paper code is in the footer of every page, not under the last task', async () => {
  const { body, footers } = await wordParts(await buildSbaTaskDocument(task, { includeAnswers: true }))
  const code = `G5/English Language/Term 1/${new Date().getFullYear()}`
  assert.equal(footers.length, 2, 'the first page and the others')
  for (const footer of footers) assert.ok(footer.includes(code), `footer should carry ${code}`)
  assert.ok(!body.includes(code), 'the code is not printed in the body as well')
  assert.ok(footers.every((f) => !f.includes('Made with ZedExams')), 'a paid copy carries no credit line')
})

await test('a free copy keeps its credit line beside the code', async () => {
  const { footers } = await wordParts(await buildSbaTaskDocument(task, { attribution: true }))
  assert.equal(footers.filter((f) => f.includes('Made with ZedExams')).length, 1)
  assert.ok(footers.every((f) => f.includes('G5/English Language/Term 1/')))
})

await test('answer lines run to the right-hand margin', async () => {
  const { body } = await wordParts(await buildSbaTaskDocument(task, { includeAnswers: false }))
  // Two lines for the 2-mark task, ten for the 10-mark one, and the Name and
  // Date line, whose last rule ends at the same margin.
  const rules = body.match(/<w:tab w:val="right" w:pos="9026" w:leader="underscore"\/>/g) || []
  assert.equal(rules.length, 13)
  assert.ok(!/<w:t[^>]*>_{54}<\/w:t>/.test(body), 'no fixed-length underscore lines')
})

console.log(`\n${passed} tests passed.`)
