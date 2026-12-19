/**
 * Plain-node tests for the Lesson Plan Studio's "Try an example".
 * Run: npm run test:lesson-example
 */
import assert from 'node:assert/strict'
import {
  EXAMPLE_LEARNING_ENVIRONMENT,
  nextTeachingDate,
  orderExampleSubjects,
  pickExampleGrade,
  pickExampleTopic,
  resolveLessonExample,
} from './lessonExample.js'
import { validateStep } from '../components/wizard/wizardSteps.js'
import { initialFormatOptions } from '../../../utils/lessonPlanFormat.js'

const MATHS = 'Mathematics Syllabus (Grades 4-6)'
const SCIENCE = 'Integrated Science Syllabus (Grades 4-6)'
const ART = 'Expressive Arts Syllabus (Grades 4-6)'

const TOPICS = {
  [MATHS]: [
    { label: '5.1 Numbers', subtopics: [] },
    { label: '5.2 Fractions', subtopics: ['5.2.1 Adding fractions', '5.2.2 Subtracting fractions'] },
  ],
  [SCIENCE]: [{ label: '5.1 The human body', subtopics: ['5.1.1 The skeleton'] }],
  [ART]: [],
}

function makeDeps(overrides = {}) {
  const calls = []
  return {
    calls,
    candidateGrades: () => ['Grade 1', 'Grade 4', 'Grade 5'],
    getGradesWithSubjects: async (grades) => { calls.push('grades'); return grades.filter((g) => g !== 'Grade 1') },
    getSubjectsForGrade: async () => { calls.push('subjects'); return [ART, SCIENCE, MATHS] },
    getTopicsForSubject: async (subject) => { calls.push(`topics:${subject}`); return TOPICS[subject] ?? [] },
    // Mon 5 Jan 2026 is the first teaching day in this fake calendar.
    isNonTeachingDay: (iso) => iso < '2026-01-05',
    todayISO: '2025-12-13',
    labelOf: (s) => s.replace(/ Syllabus.*/, ''),
    ...overrides,
  }
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

await check('nextTeachingDate steps over a holiday and gives up past its bound', () => {
  assert.equal(nextTeachingDate('2025-12-13', (iso) => iso < '2026-01-05'), '2026-01-05')
  assert.equal(nextTeachingDate('2026-01-05', () => false), '2026-01-05')
  assert.equal(nextTeachingDate('2026-01-05', () => true), '')
  assert.equal(nextTeachingDate('', () => false), '')
  assert.equal(nextTeachingDate('2026-01-05', null), '')
})

await check('grade: a preferred class when offered, else the first, else none', () => {
  assert.equal(pickExampleGrade(['Grade 1', 'Grade 4', 'Grade 5']), 'Grade 5')
  assert.equal(pickExampleGrade(['Form 1', 'Form 2']), 'Form 1')
  assert.equal(pickExampleGrade([]), '')
  assert.equal(pickExampleGrade(null), '')
})

await check('subjects: Mathematics is tried first, the rest keep their order', () => {
  assert.deepEqual(orderExampleSubjects([ART, SCIENCE, MATHS], (s) => s), [MATHS, ART, SCIENCE])
  assert.deepEqual(orderExampleSubjects([ART, SCIENCE], (s) => s), [ART, SCIENCE])
})

await check('topic: the first one that actually has a subtopic', () => {
  assert.deepEqual(pickExampleTopic(TOPICS[MATHS]), { topic: '5.2 Fractions', subtopic: '5.2.1 Adding fractions' })
  assert.equal(pickExampleTopic([]), null)
  assert.equal(pickExampleTopic([{ label: 'x', subtopics: [] }]), null)
})

await check('an empty form gets a whole example from the syllabus data', async () => {
  const ex = await resolveLessonExample({}, makeDeps())
  assert.deepEqual(ex, {
    curriculumMode: 'cbc',
    grade: 'Grade 5',
    subject: MATHS,
    topic: '5.2 Fractions',
    subtopic: '5.2.1 Adding fractions',
    date: '2026-01-05',
    learningEnvironments: [EXAMPLE_LEARNING_ENVIRONMENT],
    filled: ['curriculum', 'class', 'subject', 'topic', 'date', 'learning environment'],
  })
})

await check('the example passes the wizard setup step, and the topic step once the curriculum row loads', async () => {
  const ex = await resolveLessonExample({}, makeDeps())
  const state = {
    curriculumMode: ex.curriculumMode,
    lessonDetails: { grade: ex.grade, subject: ex.subject, duration: '40', date: ex.date },
    topicData: { topic: ex.topic, subtopic: ex.subtopic, subtopicRow: { specificCompetence: 'x' } },
    learningEnvironments: ex.learningEnvironments,
    lessonSeries: { planningMode: 'single' },
  }
  assert.equal(validateStep(0, state).valid, true)
  // Topic and lesson — which now also asks where the lesson happens, the one
  // thing the example fills in beyond the topic itself.
  assert.equal(validateStep(1, state).valid, true)
  // Check and generate needs nothing more from the example: the plan's own
  // format always carries the studio's defaults.
  assert.equal(validateStep(2, { ...state, formatOptions: initialFormatOptions() }).valid, true)
})

await check("the teacher's own class, subject, topic and date are kept", async () => {
  const deps = makeDeps()
  const ex = await resolveLessonExample({
    curriculumMode: 'previous',
    grade: 'Grade 4',
    subject: SCIENCE,
    topic: '5.1 The human body',
    subtopic: '5.1.1 The skeleton',
    date: '2026-02-02',
    learningEnvironments: [],
  }, deps)
  assert.equal(ex.curriculumMode, 'previous')
  assert.equal(ex.grade, 'Grade 4')
  assert.equal(ex.subject, SCIENCE)
  assert.equal(ex.topic, '5.1 The human body')
  assert.equal(ex.subtopic, '5.1.1 The skeleton')
  assert.equal(ex.date, '2026-02-02')
  // Learning environments are a CBC-only step.
  assert.deepEqual(ex.learningEnvironments, [])
  assert.deepEqual(ex.filled, [])
  // Nothing was looked up that the teacher had already answered.
  assert.deepEqual(deps.calls, [`topics:${SCIENCE}`])
})

await check('a topic left over from another subject is replaced', async () => {
  const ex = await resolveLessonExample({
    curriculumMode: 'cbc', grade: 'Grade 5', subject: MATHS, topic: 'Old topic', subtopic: 'Old subtopic',
  }, makeDeps())
  assert.equal(ex.topic, '5.2 Fractions')
  assert.equal(ex.subtopic, '5.2.1 Adding fractions')
  assert.ok(ex.filled.includes('topic'))
})

await check("the teacher's topic keeps its place and gains a subtopic", async () => {
  const ex = await resolveLessonExample({
    curriculumMode: 'cbc', grade: 'Grade 5', subject: MATHS, topic: '5.2 Fractions', subtopic: '',
  }, makeDeps())
  assert.equal(ex.topic, '5.2 Fractions')
  assert.equal(ex.subtopic, '5.2.1 Adding fractions')
})

await check("a chosen subject with no topics is not swapped for another one", async () => {
  const ex = await resolveLessonExample({ curriculumMode: 'cbc', grade: 'Grade 5', subject: ART }, makeDeps())
  assert.equal(ex, null)
})

await check('a subject with no topics is skipped when the choice is ours', async () => {
  const ex = await resolveLessonExample({}, makeDeps({ getSubjectsForGrade: async () => [ART, SCIENCE] }))
  assert.equal(ex.subject, SCIENCE)
})

await check('no syllabus data resolves to null, not a half-filled form', async () => {
  assert.equal(await resolveLessonExample({}, makeDeps({ getGradesWithSubjects: async () => [] })), null)
  assert.equal(await resolveLessonExample({}, makeDeps({ getSubjectsForGrade: async () => [] })), null)
})

await check('no teaching date in range leaves the date for the teacher', async () => {
  const ex = await resolveLessonExample({}, makeDeps({ isNonTeachingDay: () => true }))
  assert.equal(ex.date, '')
  assert.ok(!ex.filled.includes('date'))
})

console.log(`\nlessonExample: ${passed} checks passed`)
