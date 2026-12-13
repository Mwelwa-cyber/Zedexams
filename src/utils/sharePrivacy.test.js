/**
 * sharePrivacy — a public share link never carries a pupil's name.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import {
  hidesPupilNames,
  pupilLabel,
  scrubName,
  withoutPupilNames,
} from './sharePrivacy.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
  } catch (err) {
    console.error(`✗ ${name}`)
    throw err
  }
}

const schedule = {
  schemaVersion: 'mark-schedule-1.0',
  header: { school: 'Jemareen Academy', grade: 'G5', term: 1 },
  subjects: [{ key: 'eng', label: 'English', max: 100 }],
  pupils: [
    { id: 'p1', sn: 1, name: 'Mwila Banda', marks: { eng: 78 }, total: 78, position: 2, comment: 'Mwila has worked hard in English. Well done, mwila!' },
    { id: 'p2', sn: 2, name: 'Chanda Phiri', marks: { eng: 91 }, total: 91, position: 1, comment: 'Excellent work from Chanda Phiri.' },
  ],
}

test('only the two pupil-row tools are touched', () => {
  assert.equal(hidesPupilNames('mark_schedule'), true)
  assert.equal(hidesPupilNames('sba_mark_sheet'), true)
  assert.equal(hidesPupilNames('lesson_plan'), false)
  const plan = { stages: [{ name: 'INTRODUCTION', pupils: 'Observe' }] }
  assert.equal(withoutPupilNames('lesson_plan', plan), plan)
})

test('a shared Mark Schedule names nobody', () => {
  const out = withoutPupilNames('mark_schedule', schedule)
  const text = JSON.stringify(out)
  for (const part of ['Mwila', 'Banda', 'Chanda', 'Phiri']) {
    assert.ok(!text.toLowerCase().includes(part.toLowerCase()), `${part} leaked`)
  }
  assert.deepEqual(out.pupils.map((p) => p.name), ['Learner 1', 'Learner 2'])
  assert.equal(out.pupilNamesHidden, true)
})

test('marks, totals and positions survive; ids do not', () => {
  const [first] = withoutPupilNames('mark_schedule', schedule).pupils
  assert.deepEqual(first.marks, { eng: 78 })
  assert.equal(first.total, 78)
  assert.equal(first.position, 2)
  assert.equal(first.sn, 1)
  assert.equal('id' in first, false)
})

test('the name is taken out of the comment, whole words only', () => {
  const [first, second] = withoutPupilNames('mark_schedule', schedule).pupils
  assert.equal(first.comment, 'Learner 1 has worked hard in English. Well done, Learner 1!')
  assert.equal(second.comment, 'Excellent work from Learner 2.')
  // "Ann" inside "Annual" is not a name.
  assert.equal(scrubName('Annual test: Ann did well.', 'Ann', 'Learner 4'), 'Annual test: Learner 4 did well.')
  // A one-letter initial is not scrubbed out of every word.
  assert.equal(scrubName('A good term.', 'A', 'Learner 5'), 'A good term.')
})

test('the SBA mark sheet (no sn) is numbered by row', () => {
  const sheet = { header: {}, columns: [], pupils: [{ name: 'Joseph Mulenga', marks: { t1: 8 } }, { name: '', marks: {} }] }
  const out = withoutPupilNames('sba_mark_sheet', sheet)
  assert.deepEqual(out.pupils.map((p) => p.name), ['Learner 1', 'Learner 2'])
  assert.deepEqual(out.pupils[0].marks, { t1: 8 })
  assert.ok(!JSON.stringify(out).includes('Mulenga'))
})

test('labels and odd input', () => {
  assert.equal(pupilLabel({ sn: 7 }, 0), 'Learner 7')
  assert.equal(pupilLabel({ sn: 'x' }, 2), 'Learner 3')
  assert.equal(withoutPupilNames('mark_schedule', null), null)
  const noRows = { header: {} }
  assert.equal(withoutPupilNames('mark_schedule', noRows), noRows)
  assert.equal(scrubName(undefined, 'Mwila', 'Learner 1'), undefined)
  assert.equal(scrubName('Fine.', '', 'Learner 1'), 'Fine.')
})

test('the stored schedule is not changed', () => {
  withoutPupilNames('mark_schedule', schedule)
  assert.equal(schedule.pupils[0].name, 'Mwila Banda')
})

console.log(`sharePrivacy: ${passed} passed`)
