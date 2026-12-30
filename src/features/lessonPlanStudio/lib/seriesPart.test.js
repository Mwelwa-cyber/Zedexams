/** Run: node src/features/lessonPlanStudio/lib/seriesPart.test.js */
import assert from 'node:assert/strict'
import { seriesPartPromptLines } from './seriesPart.js'

const activities = ['Naming leaves', 'Drawing leaves', 'Sorting leaves', 'Explaining leaves']
const lesson = (lessonNumber, over = {}) => seriesPartPromptLines({ lessonNumber, totalLessons: 2, activities, ...over }).join('\n')

assert.deepEqual(seriesPartPromptLines({ lessonNumber: 1, totalLessons: 1, activities }), [], 'a single lesson says nothing')
assert.match(lesson(1), /ONLY these syllabus activities: Naming leaves \| Drawing leaves\n/)
assert.match(lesson(2), /ONLY these syllabus activities: Sorting leaves \| Explaining leaves\n/)
assert.match(lesson(2), /Do NOT teach them here: Naming leaves \| Drawing leaves\n/)
assert.match(lesson(2), /already had lesson 1\./)
// Every activity is taught once, whatever the count.
for (const total of [2, 3, 4]) {
  const taught = Array.from({ length: total }, (_, i) => seriesPartPromptLines({ lessonNumber: i + 1, totalLessons: total, activities })[0].split(': ')[1])
  assert.equal(taught.join(' | '), activities.join(' | '))
}
// The teacher's own focus wins; too few activities fall back to a plain split.
assert.doesNotMatch(lesson(2, { focus: 'Sorting' }), /ONLY these syllabus/)
assert.match(lesson(2, { activities: ['One'] }), /ONLY part 2 of 2/)
console.log('seriesPart: all assertions passed')
