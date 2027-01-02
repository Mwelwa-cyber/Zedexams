// Run: npm run test:renumbered-syllabus-labels
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RENUMBERED_LABELS, currentSyllabusLabel, originalSyllabusLabel } from './renumberedSyllabusLabels.js'
import { buildSubtopicKey } from './lessonMemory.js'

const SUBJECT = 'Mathematics Syllabus (Grades 10-12, 2013)'
const data = JSON.parse(readFileSync(new URL('../../../public/syllabi/curriculum-data-2013.json', import.meta.url)))
const cells = ['Grade 10', 'Grade 11'].flatMap((g) => data[SUBJECT][g].rows.flatMap((r) => Object.values(r.cells).slice(0, 2)))

test('every new label is in the syllabus data and no old one is', () => {
  for (const [before, now] of RENUMBERED_LABELS) {
    assert.ok(cells.includes(now), now)
    assert.ok(!cells.includes(before), before)
  }
})

test('labels translate both ways, and any other label is left alone', () => {
  assert.equal(currentSyllabusLabel('10.5 MATRICES'), '10.4 MATRICES')
  assert.equal(originalSyllabusLabel('10.4 MATRICES'), '10.5 MATRICES')
  assert.equal(currentSyllabusLabel('10.8 BEARINGS'), '10.8 BEARINGS')
  assert.equal(currentSyllabusLabel(''), '')
  assert.equal(currentSyllabusLabel(undefined), undefined)
  assert.equal(new Set(RENUMBERED_LABELS.flat()).size, RENUMBERED_LABELS.length * 2)
})

test('a lesson saved before the numbers changed keeps its memory key', () => {
  const at = (topic, subtopic) => buildSubtopicKey({ curriculumType: 'previous', grade: 'Grade 10', subject: SUBJECT, topic, subtopic })
  assert.equal(at('10.2 SETS', '10.2.1 Set Operations'), 'previous|grade10|mathematicssyllabusgrades10122013|102sets|1021setoperations')
  assert.equal(at('10.1 SETS', '10.1.1 Set Operations'), at('10.2 SETS', '10.2.1 Set Operations'))
})

test('each outcome carries the number of its own topic, as printed', () => {
  for (const [grade, misprinted] of [['Grade 10', ''], ['Grade 11', '11.14']]) {
    let topic = ''
    for (const { cells: c } of data[SUBJECT][grade].rows) {
      const [title, subtopics, outcomes] = Object.values(c)
      topic = (title.match(/^\d+\.\d+/) || [topic])[0]
      // The printed book gives the outcomes of 11.14 Statistics the grade number 12.
      const own = topic === misprinted ? '12.14' : topic
      for (const code of subtopics.match(/\d+(\.\d+){2,}/g) || []) assert.ok(code.startsWith(`${topic}.`), `${code} under ${topic}`)
      for (const code of outcomes.match(/\d+(\.\d+){2,}/g) || []) assert.ok(code.startsWith(`${own}.`), `${code} under ${topic}`)
    }
  }
})
