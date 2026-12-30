/**
 * Unit tests for src/engines/export-engine/sbaTaskToDocx.js — the standard SBA
 * sheet as a Word file, with the marking scheme only on the teacher copy.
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
import { buildSbaTaskDocument } from '../src/engines/export-engine/sbaTaskToDocx.js'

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

// The words a reader sees: the text runs, with a tab as a space.
const plain = (xml) => xml.split('</w:p>')
  .map((p) => [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((m) => (m[1] ?? ' ').replace(/\t/g, ' ')).join(''))
  .join('\n')

await test('the learner copy holds no answers; the teacher copy adds the marking scheme', async () => {
  const learner = plain((await wordParts(await buildSbaTaskDocument(task, { includeAnswers: false }))).body)
  const teacher = plain((await wordParts(await buildSbaTaskDocument(task, { includeAnswers: true }))).body)
  for (const secret of ['On a farm', 'Model paragraph', 'Award full marks', 'MARKING SCHEME']) {
    assert.ok(!learner.includes(secret), `learner copy must not say "${secret}"`)
    assert.ok(teacher.includes(secret) || teacher.includes(secret.toLowerCase()), `teacher copy says "${secret}"`)
  }
  assert.ok(learner.includes('END OF PAPER'))
  assert.ok(learner.includes('[10]'))
})

await test('a rubric-only task prints its rubric on the teacher copy', async () => {
  const teacher = plain((await wordParts(await buildSbaTaskDocument(rubricTask, { includeAnswers: true }))).body)
  assert.ok(teacher.includes('Fluency') && teacher.includes('Stays on topic'))
})

await test('parts and tables are real Word parts and tables', async () => {
  const { body } = await wordParts(await buildSbaTaskDocument({
    ...task,
    questions: [{
      number: 1, stem: 'Chanda eats lunch.', prompt: 'x', marks: 3, answer: '',
      parts: [
        { prompt: 'Where does digestion begin?', marks: 1, answer: 'Mouth' },
        { prompt: 'Complete the table.', marks: 2, answer: 'liver', table: { headers: ['Job', 'Organ'], rows: [{ cells: ['Makes bile', ''] }] } },
      ],
    }],
  }, { includeAnswers: false }))
  const words = plain(body)
  assert.ok(words.includes('(a) Where does digestion begin? [1]'), words)
  assert.ok(words.includes('Makes bile') && !words.includes('|'))
})

await test('does not throw on a minimal task', async () => {
  const doc = await buildSbaTaskDocument({ header: { title: 'X', grade: 'G5', subject: 'mathematics' }, questions: [{ number: 1, prompt: 'Add 2 + 2', marks: 1 }] })
  assert.ok(doc instanceof Document)
})

await test('the paper code and page number are at the foot of every page, with no ZedExams mark', async () => {
  const { body, footers } = await wordParts(await buildSbaTaskDocument(task, { includeAnswers: true, attribution: true, year: 2027 }))
  assert.ok(footers.length >= 1)
  for (const footer of footers) {
    assert.ok(footer.includes('G5/English Language/Term 1/2027'))
    assert.ok(footer.includes('NUMPAGES'))
  }
  assert.ok(![body, ...footers].some((x) => /zedexams/i.test(x)))
})

await test('every answer line is a ruled line the full width of the answer', async () => {
  const { body } = await wordParts(await buildSbaTaskDocument(task, { includeAnswers: false }))
  // Two lines for the 2-mark question, sixteen for the 10-mark one.
  const rules = body.split('</w:p>').filter((p) => /w:line="266"/.test(p))
  assert.equal(rules.length, 18)
  assert.ok(!/_{20,}/.test(plain(body)), 'no typed underscores')
})

console.log(`\n${passed} tests passed.`)
