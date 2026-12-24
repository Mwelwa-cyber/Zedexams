import assert from 'node:assert/strict'
import { LESSON_PLAN_STUDIO_PATH, lessonPlanLink } from './lessonPlanLink.js'

assert.equal(lessonPlanLink(), LESSON_PLAN_STUDIO_PATH)
assert.equal(lessonPlanLink({ topic: '  ', week: null }), LESSON_PLAN_STUDIO_PATH, 'blanks are left out')

const url = new URL(lessonPlanLink({
  grade: 'G5', subject: 'Mathematics Syllabus (Grades 4-6)', topic: 'Fractions & decimals',
  subtopic: 'Adding', term: 1, week: 3, curriculum: 'cbc', other: 'x',
}), 'https://example.test')
assert.equal(url.pathname, '/teacher/lesson-plans/new')
assert.deepEqual(Object.fromEntries(url.searchParams), {
  grade: 'G5', subject: 'Mathematics Syllabus (Grades 4-6)', topic: 'Fractions & decimals',
  subtopic: 'Adding', term: '1', week: '3', curriculum: 'cbc',
})
console.log('lessonPlanLink: all checks passed')
