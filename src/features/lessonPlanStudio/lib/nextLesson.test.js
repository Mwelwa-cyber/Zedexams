#!/usr/bin/env node
/** Run: npm run test:next-lesson */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  writtenLessonNumbers, seriesTarget, hasPlanFor, nextSubtopicAfter, schemeForClass, schemeOffer, setupCardText,
} from './nextLesson.js'
import { buildSubtopicKey } from '../../../shared/utils/lessonMemory.js'

const SERIES = [
  { lessonNumber: 1, title: 'What malnutrition is' },
  { lessonNumber: 2, title: 'Signs' },
  { lessonNumber: 3, title: 'Preventing it' },
]
const TOPICS = [
  { label: '5.1 BODY', subtopics: ['5.1.1 Bones', '5.1.2 Muscles'] },
  { label: '5.2 HEALTH', subtopics: ['5.2.1 Food'] },
]
const labelOf = (k) => String(k).replace(/ Syllabus.*$/, '')

test('a series starts from the first lesson with no plan', () => {
  assert.equal(seriesTarget(SERIES, []).number, 1)
  const written = writtenLessonNumbers(SERIES, [{ lessonNumber: 1 }])
  const t = seriesTarget(SERIES, written)
  assert.deepEqual([t.number, t.total, t.title, t.hasPlan, t.allWritten], [2, 3, 'Signs', false, false])
  // A gap is filled first, and the series' own record counts too.
  assert.equal(seriesTarget(SERIES, writtenLessonNumbers(SERIES, [{ lessonNumber: 1 }], ['3'])).number, 2)
})

test('the teacher may pick any lesson, and a finished series asks', () => {
  const picked = seriesTarget(SERIES, [1], 1)
  assert.deepEqual([picked.number, picked.hasPlan], [1, true])
  const all = seriesTarget(SERIES, [1, 2, 3])
  assert.deepEqual([all.number, all.allWritten], [null, true])
  assert.equal(seriesTarget(SERIES, [1, 2, 3], 2).number, 2)
  // A lesson the teacher picked and then removed from the series is forgotten.
  assert.equal(seriesTarget(SERIES.slice(0, 2), [1], 3).number, 2)
  assert.equal(seriesTarget([], []).number, null)
  assert.equal(seriesTarget([], []).allWritten, false)
})

test('the next sub-topic follows the syllabus and skips planned ones', () => {
  const cur = { topic: '5.1 BODY', subtopic: '5.1.1 Bones' }
  assert.deepEqual(nextSubtopicAfter(TOPICS, cur), { topic: '5.1 BODY', subtopic: '5.1.2 Muscles' })
  assert.deepEqual(nextSubtopicAfter(TOPICS, cur, (r) => r.subtopic === '5.1.2 Muscles'), { topic: '5.2 HEALTH', subtopic: '5.2.1 Food' })
  assert.equal(nextSubtopicAfter(TOPICS, { topic: '5.2 HEALTH', subtopic: '5.2.1 Food' }), null)
  assert.equal(nextSubtopicAfter(TOPICS, { topic: 'x', subtopic: 'y' }), null)
})

test('a plan counts for its own class, subject and curriculum only', () => {
  const at = { curriculumMode: 'cbc', grade: 'Grade 5', subject: 'Science', topic: '5.1 BODY', subtopic: '5.1.1 Bones' }
  const plans = [{ subtopicKey: buildSubtopicKey({ curriculumType: 'CBC', ...at }), status: 'draft' }]
  assert.equal(hasPlanFor(plans, at), true)
  assert.equal(hasPlanFor(plans, { ...at, grade: 'Grade 6' }), false)
  assert.equal(hasPlanFor([{ ...plans[0], status: 'archived' }], at), false)
})

test('the scheme offered is the one for the class on the form', () => {
  const schemes = [
    { grade: '6', subject: 'Science', curriculumMode: 'cbc' },
    { grade: '5', subject: 'Science', curriculumMode: 'cbc', id: 'mine' },
  ]
  const form = { grade: 'Grade 5', subject: 'Science Syllabus (Grades 4-6)', curriculumMode: 'cbc', labelOf }
  assert.equal(schemeForClass(schemes, form).id, 'mine')
  assert.equal(schemeForClass(schemes, { ...form, curriculumMode: 'previous' }), null)
  assert.equal(schemeForClass(schemes, { ...form, subject: '' }), null)
})

test('the scheme offer is a real syllabus option without a plan', () => {
  const scheme = {
    weeks: [
      { week: 2, topic: 'Body', subtopic: 'Bones' },
      { week: 3, topic: 'Revision', subtopic: '' },
      { week: 4, topic: 'Body', subtopic: 'Muscles' },
    ],
  }
  const args = { scheme, topics: TOPICS, isPlanned: () => false }
  assert.deepEqual(schemeOffer({ ...args, weekNumber: 2 }), { week: 2, topic: '5.1 BODY', subtopic: '5.1.1 Bones' })
  assert.deepEqual(
    schemeOffer({ ...args, weekNumber: 2, isPlanned: (r) => r.subtopic === '5.1.1 Bones' }),
    { week: 4, topic: '5.1 BODY', subtopic: '5.1.2 Muscles' },
  )
  assert.equal(schemeOffer({ ...args, weekNumber: 5 }), null)
  assert.equal(schemeOffer({ ...args, scheme: null, weekNumber: 2 }), null)
})

test('"this week’s lesson" is said only when it is', () => {
  const suggestion = { grade: 'Grade 5', subject: 'S', topic: 'T', weekNumber: 9 }
  const week = { termNumber: 3, beginning: '2026-11-02', ending: '2026-11-06', inTerm: true }
  const form = { grade: 'Grade 5', subject: 'S', topic: 'T', date: '2026-11-04' }
  assert.deepEqual(setupCardText({ suggestion, week, form }), { title: 'Set up for you: this week’s lesson', weekNumber: 9 })
  for (const change of [{ date: '2026-11-09' }, { topic: 'Other' }, { grade: 'Grade 6' }, { date: '' }]) {
    assert.deepEqual(setupCardText({ suggestion, week, form: { ...form, ...change } }), { title: 'Set up for you', weekNumber: null })
  }
  assert.equal(setupCardText({ suggestion: null, week, form }).title, 'Set up for you')
  const holiday = { termNumber: 1, beginning: '2027-01-11', ending: '2027-01-15', inTerm: false }
  assert.equal(
    setupCardText({ suggestion: { ...suggestion, weekNumber: 1 }, week: holiday, form: { ...form, date: '2027-01-11' } }).title,
    'Set up for you: first week of Term 1',
  )
})
