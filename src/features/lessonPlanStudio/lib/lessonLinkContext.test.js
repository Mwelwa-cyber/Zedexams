#!/usr/bin/env node
/** Run: npm run test:lesson-link-context */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  readLessonLink, curriculumModeFrom, studioGradeFrom, matchTopicPair, resolveLessonLink, dateForLink,
} from './lessonLinkContext.js'
import { lessonPlanLink } from '../../../shared/utils/lessonPlanLink.js'

const TOPICS = [
  { label: '5.1 THE HUMAN BODY', subtopics: ['5.1.1 The Skeletal System', '5.1.2 Muscles'] },
  { label: '5.2 HEALTH', subtopics: ['5.2.3 Malnutrition', '5.2.4 Disease'] },
]
const SUBJECTS = {
  'cbc|Grade 5': ['Integrated Science Syllabus (Grades 4-6)', 'Mathematics Syllabus (Grades 4-6)'],
  'previous|Grade 5': ['INTEGRATED SCIENCE', 'MATHEMATICS'],
  'previous|Grade 7': ['SOCIAL STUDIES'],
}
const deps = {
  getSubjectsForGrade: async (grade, mode) => SUBJECTS[`${mode}|${grade}`] || [],
  getTopicsForSubject: async () => TOPICS,
  labelOf: (k) => k.replace(/ Syllabus.*$/, ''),
}

test('an address without lesson details is not a link', () => {
  assert.equal(readLessonLink(''), null)
  assert.equal(readLessonLink('?term=1&week=2'), null)
  assert.equal(readLessonLink('?utm_source=x'), null)
  assert.deepEqual(readLessonLink('?grade=G5&junk=1'), { grade: 'G5' })
})

test('grades and curricula are read in every spelling the app stores', () => {
  for (const raw of ['G5', '5', 'Grade 5', 'grade5', '5A']) assert.equal(studioGradeFrom(raw), 'Grade 5')
  assert.equal(studioGradeFrom('G12'), 'Grade 12')
  assert.equal(studioGradeFrom('F1'), 'Form 1')
  assert.equal(studioGradeFrom('Form 3'), 'Form 3')
  assert.equal(studioGradeFrom('ECE_N'), 'Nursery')
  assert.equal(studioGradeFrom('ECE_R'), 'Reception')
  assert.equal(studioGradeFrom('Baby Class'), '')
  assert.equal(curriculumModeFrom('OBC'), 'previous')
  assert.equal(curriculumModeFrom('2013'), 'previous')
  assert.equal(curriculumModeFrom('CBC'), 'cbc')
  assert.equal(curriculumModeFrom('nonsense'), '')
})

test('a link made by lessonPlanLink comes back as the form values', async () => {
  const href = lessonPlanLink({ grade: 'G5', subject: 'Integrated Science', topic: 'Health', subtopic: 'Malnutrition', curriculum: 'cbc' })
  const link = readLessonLink(href.slice(href.indexOf('?')))
  assert.deepEqual(await resolveLessonLink(link, deps), {
    curriculumMode: 'cbc',
    grade: 'Grade 5',
    subject: 'Integrated Science Syllabus (Grades 4-6)',
    topic: '5.2 HEALTH',
    subtopic: '5.2.3 Malnutrition',
  })
})

test('a topic that is really a sub-topic is found under its own topic', () => {
  assert.deepEqual(matchTopicPair({ topic: 'The Skeletal System' }, TOPICS), {
    topic: '5.1 THE HUMAN BODY', subtopic: '5.1.1 The Skeletal System',
  })
})

test('what the syllabus does not hold is left out, not guessed', async () => {
  const link = { grade: '5', subject: 'Astronomy', topic: 'Black holes' }
  const got = await resolveLessonLink(link, deps)
  assert.equal(got.grade, 'Grade 5')
  assert.equal(got.subject, '')
  assert.equal(got.topic, '')
  assert.equal(await resolveLessonLink({ grade: 'Grade 99' }, deps), null)
  assert.equal(await resolveLessonLink({ subject: 'Mathematics' }, deps), null)
})

test('a grade only the other curriculum has uses that curriculum', async () => {
  const got = await resolveLessonLink({ grade: '7', subject: 'Social Studies', curriculum: 'cbc' }, deps)
  assert.equal(got.curriculumMode, 'previous')
  assert.equal(got.subject, 'SOCIAL STUDIES')
  // The curriculum already on the form is used when the link names none.
  const kept = await resolveLessonLink({ grade: '5', subject: 'Mathematics' }, { ...deps, curriculumMode: 'previous' })
  assert.equal(kept.curriculumMode, 'previous')
})

test('a failed lookup fills nothing rather than throwing', async () => {
  const got = await resolveLessonLink({ grade: '5', subject: 'Mathematics' }, {
    ...deps, getSubjectsForGrade: async () => { throw new Error('offline') },
  })
  assert.equal(got, null)
})

test('term and week set the date only for a week still to come', () => {
  const args = {
    weeksOf: () => [
      { weekNumber: 1, beginning: '2027-01-11', ending: '2027-01-15' },
      { weekNumber: 2, beginning: '2027-01-18', ending: '2027-01-22' },
    ],
    isNonTeachingDay: (iso) => iso === '2027-01-18',
    todayISO: '2027-01-12',
  }
  assert.equal(dateForLink({ term: '1', week: '2' }, args), '2027-01-19')
  assert.equal(dateForLink({ term: 'Term 1', week: 'Week 1' }, args), '')
  assert.equal(dateForLink({ week: '2' }, args), '')
  assert.equal(dateForLink({ term: '1', week: '40' }, args), '')
})
