/**
 * The standard SBA sheet: how a task is read (functions/shared/sba/sbaSheetCore),
 * what the sheet and the marking scheme say (src/shared/utils/sbaTaskToPaper),
 * and which faults stop a sheet from reaching learners.
 *
 * Run: `npm run test:sba-paper`.
 */

import assert from 'node:assert/strict'
import { buildSbaScheme, buildSbaSheet, sbaSheetFaults } from '../src/shared/utils/sbaTaskToPaper.js'
import {
  checkSbaTask, inlineRuns, readBlocks, readQuestions, sbaPaperYear, splitParts,
} from '../functions/shared/sba/sbaSheetCore.js'
import { sbaSchemeBody, sbaSheetBody } from '../src/engines/export-engine/sbaSheetHtml.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const task = (over = {}) => ({
  header: {
    title: 'Grade 5 English — Reading Comprehension: The Lost Goat (SBA Task)', subject: 'english', grade: 'G5',
    taskType: 'reading_comprehension', term: 'Term 1', duration: '40 minutes', totalMarks: 12, ...over.header,
  },
  instructions: 'Read the passage. Answer all the questions.',
  stimulus: 'Once upon a time there was a goat.',
  administration: 'Hand out one sheet to each learner.',
  questions: [
    { number: 1, prompt: 'Where did the goat live?', marks: 2, answer: 'On a farm', markAllocation: [{ description: 'farm', marks: 2 }] },
    { number: 2, prompt: 'Write a short paragraph about the goat.', marks: 10, answer: 'Model paragraph', markAllocation: [] },
  ],
  markingScheme: { style: 'answer_key', notes: 'Award full marks for relevance.', criteria: [] },
  ...over,
  ...(over.header ? { header: { title: 'T', subject: 'english', grade: 'G5', taskType: 'task', totalMarks: 12, ...over.header } } : {}),
})
const q = (prompt, more = {}) => ({ number: 1, prompt, marks: 12, answer: 'x', markAllocation: [], ...more })
const codes = (t, opts) => checkSbaTask(t, opts).filter((f) => f.stop).map((f) => f.code)
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

console.log('The sheet')

test('the band says school, level, term, year, subject and the task’s own name', () => {
  const s = buildSbaSheet(task(), { year: 2027, schoolName: 'Jemareen Academy' })
  assert.equal(s.band.school, 'Jemareen Academy')
  assert.deepEqual(s.band.line, ['GRADE FIVE', 'SCHOOL BASED ASSESSMENT', 'TERM 1 2027'])
  assert.equal(s.band.subject, 'English Language')
  assert.equal(s.band.task, 'Reading Comprehension: The Lost Goat')
  assert.equal(s.code, 'G5/English Language/Term 1/2027')
  assert.equal(s.total, 12)
})

test('a Form reads FORM TWO and F2; a bare term number still prints as a term', () => {
  const s = buildSbaSheet(task({ header: { grade: 'Form 2', subject: 'French', term: '2' } }), { year: 2026 })
  assert.equal(s.band.line[0], 'FORM TWO')
  assert.equal(s.code, 'F2/French/Term 2/2026')
  assert.equal(buildSbaSheet(task({ header: { grade: 'F3', subject: 'French', term: '' } }), { year: 2026 }).code, 'F3/French/2026')
})

test('a paper made at the end of the year for the next one carries the next year', () => {
  assert.equal(sbaPaperYear('Term 1', new Date(2026, 11, 30)), 2027)
  assert.equal(sbaPaperYear('Term 3', new Date(2026, 11, 30)), 2026)
  assert.equal(sbaPaperYear('Term 1', new Date(2027, 1, 3)), 2027)
})

test('the task’s name drops its bracketed SBA label whole', () => {
  const html = words(sbaSheetBody(buildSbaSheet(task({ header: { title: 'Grade 5 English — Animals (SBA Assignment Task)' } }), { year: 2027 })))
  assert.ok(/ANIMALS/i.test(html) && !/Task\)|\)\s*ASSIGN/i.test(html), html.slice(0, 200))
})

test('a listening sheet has the notes box its instructions promise', () => {
  const listening = (instructions) => ({ header: { title: 'L', grade: 'F2', subject: 'english_language', taskType: 'listening_comprehension', totalMarks: 1 }, instructions, stimulus: 'PASSAGE\n---\nGood morning.', questions: [{ number: 1, prompt: 'Who spoke?', marks: 1, answer: 'Radio' }] })
  const made = buildSbaSheet(listening('Your teacher will read twice.\nYou may make notes in the space below.'), { year: 2027 })
  assert.ok(made.notesBox && /<span>Notes<\/span>/.test(sbaSheetBody(made)))
  assert.ok(!buildSbaSheet(listening('Listen carefully.'), { year: 2027 }).notesBox)
  assert.ok(!sbaSchemeBody(buildSbaScheme(listening('x'), { year: 2027 })).includes('---'))
})

test('no table on the sheet uses a class the site lays out as a grid', () => {
  assert.ok(!/class="grid/.test(sbaSheetBody(buildSbaSheet(task(), { year: 2027 })) + sbaSchemeBody(buildSbaScheme(task(), { year: 2027 }))))
})

test('no answer, marking point, teacher note or ZedExams name is on the learner’s sheet', () => {
  const html = words(sbaSheetBody(buildSbaSheet(task(), { year: 2027 })))
  for (const secret of ['On a farm', 'Model paragraph', 'Award full marks', 'Hand out one sheet', 'ZedExams', 'Marking']) {
    assert.ok(!html.includes(secret), secret)
  }
  assert.ok(html.includes('END OF PAPER') && html.includes('[10]') && html.includes('/ 12'))
})

test('the marking scheme carries them, with a total', () => {
  const html = words(sbaSchemeBody(buildSbaScheme(task(), { year: 2027 })))
  for (const said of ['On a farm', 'Model paragraph', 'Award full marks', 'Hand out one sheet', 'TOTAL 12']) {
    assert.ok(html.includes(said), said)
  }
})

test('a passage the teacher reads aloud is only on the teacher’s copy', () => {
  const t = task({ header: { taskType: 'Listening comprehension' } })
  assert.equal(buildSbaSheet(t).stimulus, null)
  assert.ok(words(sbaSchemeBody(buildSbaScheme(t))).includes('Once upon a time'))
})

test('a task with no questions prints its instructions as the task', () => {
  const s = buildSbaSheet(task({ questions: [], instructions: 'Talk about your village.\n- where it is\n- who lives there' }))
  assert.deepEqual(s.brief.map((b) => b.t), ['p', 'list'])
  assert.deepEqual(s.instructions, [])
})

test('a fraction bar never prints the fraction it shows', () => {
  const t = task({ questions: [q('What fraction is shaded?', { diagram: { libraryKey: 'fractionbar', params: { parts: '8', shaded: '3' } } })] })
  assert.ok(!/3 \/ 8/.test(sbaSheetBody(buildSbaSheet(t))))
})

test('every value is escaped', () => {
  const bad = '<img src=x onerror=alert(1)>'
  const t = task({ stimulus: bad, instructions: bad, questions: [q(bad, { answer: bad, table: { headers: [bad, 'b'], rows: [[bad, '']] } })] })
  assert.ok(!(sbaSheetBody(buildSbaSheet(t, { schoolName: bad })) + sbaSchemeBody(buildSbaScheme(t))).includes('<img'))
})

console.log('Reading a question')

test('parts are found at a line start or after a sentence, never inside one', () => {
  assert.deepEqual(splitParts('Look. (a) Name it. [2] (b) Say why. [3 marks]').parts.map((p) => [p.label, p.prompt, p.marks]),
    [['a', 'Name it.', 2], ['b', 'Say why.', 3]])
  assert.equal(splitParts('Use your answer in (a) and the angle in (b) to finish.').parts.length, 0)
})

test('parts given as data win over the text kept for old phones', () => {
  const [one] = readQuestions({ questions: [{
    number: 1, marks: 3, stem: 'Chanda eats lunch.', prompt: 'Chanda eats lunch.\n(a) Where? [1]\n(b) Why? [2]',
    parts: [{ prompt: 'Where?', marks: 1 }, { prompt: 'Why?', marks: 2 }],
  }] })
  assert.equal(one.blocks.length, 1)
  assert.deepEqual(one.parts.map((p) => p.marks), [1, 2])
})

test('a table is a table, typed or saved', () => {
  const [typed] = readBlocks('| Job | Organ |\n|---|---|\n| Makes bile | ____ |')
  assert.deepEqual([typed.headers, typed.rows], [['Job', 'Organ'], [['Makes bile', '']]])
  const [saved] = readQuestions({ questions: [q('Complete the table.', { table: { headers: ['Job', 'Organ'], rows: [{ cells: ['Makes bile', ''] }] } })] })
  assert.deepEqual(saved.table.rows, [['Makes bile', '']])
  assert.equal(saved.space.kind, 'none')
})

test('stars become bold, a times sign stays', () => {
  assert.deepEqual(inlineRuns('**Complete** it'), [{ text: 'Complete', bold: true }, { text: ' it' }])
  assert.deepEqual(inlineRuns('4 * 5 * 6'), [{ text: '4 * 5 * 6' }])
})

test('room to answer fits the question', () => {
  const room = (prompt, more, header = {}) => readQuestions(task({ header, questions: [q(prompt, more)] }))[0].space.kind
  assert.equal(room('Say why.'), 'lines')
  assert.equal(room('Draw a pentagon.'), 'drawing')
  assert.equal(room('Calculate the area.', {}, { subject: 'mathematics' }), 'working')
  assert.equal(room('The capital city of Zambia is ____.'), 'none')
  assert.equal(room('Say why.', { answerSpace: 'none' }), 'none')
})

console.log('The check')

test('bonus marks used to reach the total are named, and the AI is asked again', () => {
  const markAllocation = [{ description: 'Each row, 1 mark', marks: 10 }, { description: 'Award 2 bonus marks if every row is correct', marks: 2 }]
  const found = checkSbaTask(task({ questions: [q('Say why.', { markAllocation })] }))
  assert.deepEqual(found.map((f) => [f.code, f.stop]), [['marks-bonus', false]])
})
test('a sound task passes', () => assert.deepEqual(checkSbaTask(task(), { marks: 12 }), []))

test('marks must add up to what was asked, and parts to their question', () => {
  assert.deepEqual(codes(task(), { marks: 20 }), ['marks-total'])
  assert.deepEqual(codes(task({ questions: [q('Do both.\n(a) One. [2]\n(b) Two. [3]')] })), ['marks-parts'])
  assert.deepEqual(codes(task({ questions: [q('Say why.', { marks: 0 })] })), ['marks-missing'])
})

test('a rubric may carry the marks, but must add up', () => {
  const rubric = (maxMarks) => ({ style: 'experiment_rubric', criteria: [{ name: 'Method', maxMarks }] })
  assert.deepEqual(codes(task({ questions: [q('Record it.', { marks: 0 })], markingScheme: rubric(12) }), { marks: 12 }), [])
  assert.deepEqual(codes(task({ questions: [], markingScheme: rubric(10) }), { marks: 12 }), ['marks-total'])
})

test('a promised question, picture or table that is not there stops the sheet', () => {
  assert.deepEqual(codes(task({ instructions: 'Answer all ten questions.' })), ['questions-missing'])
  assert.deepEqual(codes(task({ questions: [q('Study the diagram below. Name part A.')] })), ['figure-missing'])
  assert.deepEqual(codes(task({ questions: [q('Complete the table.')] })), ['table-missing'])
  assert.deepEqual(codes(task({ questions: [q('Complete the T-chart.', { diagram: { libraryKey: 'tchart', params: {} } })] })), ['figure-empty'])
  assert.deepEqual(codes(task({ questions: [] })), ['empty'])
})

test('a printed answer stops the sheet', () => {
  assert.deepEqual(codes(task({ questions: [q('What is 3 + 4? Answer: 7')] })), ['answer-printed'])
  assert.deepEqual(codes(task({ questions: [q('Complete the table.', { table: { headers: ['Job', 'Organ'], rows: [['Makes bile', 'liver']] } })] })), ['table-filled'])
  assert.deepEqual(codes(task({ questions: [q('What is 3 + 4? Answer: ______')] })), [])
})

test('an answer another question gives away is named', () => {
  const t = task({ questions: [
    { number: 1, prompt: 'Find one interior angle of a regular pentagon.', marks: 2, answer: '540° ÷ 5 = 108°', markAllocation: [] },
    { number: 2, prompt: 'Draw a regular pentagon. Each angle is 108°.', marks: 10, answer: 'x', markAllocation: [] },
  ] })
  assert.deepEqual(checkSbaTask(t).map((f) => f.code), ['answer-elsewhere'])
})

test('a picture never prints the names its question asks for', () => {
  const ask = (prompt, diagram) => codes(task({ questions: [q(prompt, { diagram })] }))
  // The Grade 7 test the studio wrote on 30 December 2026.
  const live = { libraryKey: 'flowchart', params: { a: 'A — Mouth', b: 'B — Stomach', c: 'C — Small Intestine', d: 'D — Large Intestine' } }
  assert.deepEqual(ask('Study the diagram of the digestive system below. Identify the parts labelled A, B, C and D.', live), ['figure-answers'])
  assert.deepEqual(ask('Name the parts of the cell shown below.', { libraryKey: 'plantcell', params: {} }), ['figure-answers'])
  assert.deepEqual(ask('Name the parts labelled A to F in the diagram below.', { libraryKey: 'digestivesystem', params: { labels: 'off' } }), ['figure-letters'])
  // Reading a picture that is allowed to have words on it.
  assert.deepEqual(ask('The diagram below shows a food chain. Name the producer.', { libraryKey: 'foodchain', params: { a: 'Grass', b: 'Goat', c: 'Lion' } }), [])
  assert.deepEqual(ask('Use the diagram of a plant cell below. What does the nucleus do?', { libraryKey: 'plantcell', params: {} }), [])
  assert.deepEqual(ask('Name the parts numbered 1 to 6 in the diagram below.', { libraryKey: 'digestivesystem', params: { labels: 'on' } }), [])
})

test('a numbered drawing prints numbers, and a table to write the names in', () => {
  const at = (prompt) => buildSbaSheet(task({ questions: [q(prompt, { diagram: { libraryKey: 'digestivesystem', params: { labels: 'on' } } })] })).questions[0]
  const all = at('Name the parts numbered 1 to 6 in the diagram below.')
  assert.equal(all.figure.params.labels, 'off')
  assert.deepEqual(all.table.rows.map((r) => r[0]), ['1', '2', '3', '4', '5', '6'])
  assert.equal(all.space.kind, 'none')
  assert.deepEqual(at('Identify the organs numbered 2, 4 and 5 in the diagram.').table.rows.map((r) => r[0]), ['2', '4', '5'])
  assert.equal(at('Name the organ numbered 4 in the diagram.').table, null)
  const boxed = at('The diagram shows the human digestive system. Write the name of each part, 1 to 6, in its box.')
  assert.equal(boxed.figure.params.labels, 'off')
  assert.equal(boxed.table, null)
  assert.equal(boxed.space.kind, 'none')
  const reads = at('Look at the diagram below. What happens in the stomach?')
  assert.equal(reads.figure.params.labels, 'on')
  assert.equal(reads.table, null)
})

test('the studio gets the faults as sentences', () => {
  const { stops, looks } = sbaSheetFaults(task({ questions: [q('Complete the table.', { answer: '' })] }))
  assert.deepEqual(stops, ['Question 1 asks learners to fill in a table, but there is no table.'])
  assert.deepEqual(looks, ['Question 1 has no answer in the marking scheme.'])
  assert.deepEqual(sbaSheetFaults(null), { stops: [], looks: [] })
})

console.log(`\n${passed} tests passed.`)
