/**
 * Unit tests for the Lesson Plan Wizard's pure step model (wizardSteps.js).
 * Plain-node assertion script — run with
 * `node src/features/lessonPlanStudio/components/wizard/wizardSteps.test.js` or
 * `npm run test:lesson-wizard-steps`. Throws on the first failed assertion.
 */
import {
  WIZARD_STEPS,
  WIZARD_STEP_COUNT,
  TOPIC_STEP,
  REVIEW_STEP,
  clampStep,
  validateStep,
  firstInvalidStep,
  maxReachableStep,
  allStepsValid,
} from './wizardSteps.js'

let passed = 0
function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg)
  passed++
}

/** A fully valid CBC studio state. Override slices per test. */
function cbcState(overrides = {}) {
  return {
    curriculumMode: 'cbc',
    lessonDetails: {
      grade: 'Grade 4',
      subject: 'Mathematics Syllabus (Grades 4-6)',
      duration: '40',
      date: '2026-07-24',
      time: '',
      medium: 'English',
      teacherName: '',
      school: '',
      resources: 'basic',
    },
    topicData: {
      topic: '4.1 Numbers',
      subtopic: '4.1.1 Counting',
      subtopicRow: {
        specificCompetence: 'Count objects up to 1000',
        learningActivities: ['Counting games'],
        expectedStandard: 'Counts accurately',
      },
    },
    selectedOutcomes: [],
    learningEnvironments: ['Artificial'],
    lessonSeries: { planningMode: 'single', lessonFocus: '' },
    lessonBreakdown: [],
    formatOptions: { pageBudget: '2', writingStyle: 'point', format: 'modern', advanced: {} },
    ...overrides,
  }
}

function previousState(overrides = {}) {
  return cbcState({
    curriculumMode: 'previous',
    topicData: {
      topic: 'Numbers',
      subtopic: 'Counting',
      subtopicRow: { specificOutcomes: ['Count to 100', 'Skip count'] },
    },
    selectedOutcomes: ['Count to 100'],
    learningEnvironments: [],
    ...overrides,
  })
}

// ── Step model shape ──────────────────────────────────────────────────────────

assert(WIZARD_STEP_COUNT === 3, 'exactly three steps')
assert(TOPIC_STEP === 1, 'topic is the middle step')
assert(REVIEW_STEP === 2, 'check and generate is the last step')
assert(WIZARD_STEPS[0].title === 'Lesson setup', 'step 1 title')
assert(WIZARD_STEPS[1].title === 'Topic and lesson', 'step 2 title')
assert(WIZARD_STEPS[2].title === 'Check and generate', 'step 3 title')
assert(WIZARD_STEPS.every((s) => s.description && s.short), 'every step has description + short label')

// ── clampStep ─────────────────────────────────────────────────────────────────

assert(clampStep(-1) === 0, 'clamps below range')
assert(clampStep(99) === 2, 'clamps above range')
assert(clampStep(4) === 2, 'a draft saved on the old fifth step lands on the last step')
assert(clampStep('1') === 1, 'coerces numeric strings')
assert(clampStep('junk') === 0, 'garbage falls back to 0')
assert(clampStep(1.9) === 1, 'truncates fractions')

// ── Step 0: Lesson Setup ──────────────────────────────────────────────────────

{
  const s = cbcState({ curriculumMode: null })
  const r = validateStep(0, s)
  assert(!r.valid && /curriculum/i.test(r.reason), 'no curriculum → blocked with reason')
}
{
  const s = cbcState()
  s.lessonDetails = { ...s.lessonDetails, grade: '' }
  const r = validateStep(0, s)
  assert(!r.valid && /class/i.test(r.reason), 'no class → blocked')
  assert(r.fieldId === 'ldf-grade', 'points at the grade field')
}
{
  const s = cbcState()
  s.lessonDetails = { ...s.lessonDetails, subject: '' }
  const r = validateStep(0, s)
  assert(!r.valid && /subject/i.test(r.reason), 'no subject → blocked')
}
{
  const s = cbcState()
  s.lessonDetails = { ...s.lessonDetails, date: '' }
  const r = validateStep(0, s)
  assert(!r.valid && /date/i.test(r.reason), 'no date → blocked')
}
{
  const s = cbcState()
  s.lessonDetails = { ...s.lessonDetails, time: '' }
  assert(validateStep(0, s).valid, 'time stays optional')
}
assert(validateStep(0, cbcState()).valid, 'complete setup passes')

// ── Step 1: Topic and lesson ──────────────────────────────────────────────────

{
  const s = cbcState()
  s.topicData = { topic: '', subtopic: '', subtopicRow: null }
  const r = validateStep(1, s)
  assert(!r.valid && /topic/i.test(r.reason), 'no topic → blocked')
}
{
  const s = cbcState()
  s.topicData = { ...s.topicData, subtopic: '', subtopicRow: null }
  const r = validateStep(1, s)
  assert(!r.valid && /subtopic/i.test(r.reason), 'no subtopic → blocked')
}
{
  const s = cbcState()
  s.topicData = { ...s.topicData, subtopicRow: null }
  const r = validateStep(1, s)
  assert(!r.valid, 'CBC without a loaded curriculum row → blocked (competence drives the plan)')
}
assert(validateStep(1, cbcState()).valid, 'CBC topic step passes with a loaded row')
{
  const s = previousState({ selectedOutcomes: [] })
  const r = validateStep(1, s)
  assert(!r.valid && /outcome/i.test(r.reason), 'Previous mode requires at least one outcome')
}
assert(validateStep(1, previousState()).valid, 'Previous topic step passes with an outcome')

// Where the lesson happens + single lesson / series — asked on the same step.
{
  const s = cbcState({ learningEnvironments: [] })
  const r = validateStep(1, s)
  assert(!r.valid && /where the lesson/i.test(r.reason), 'CBC requires where the lesson happens')
  assert(r.fieldId === 'lpw-env-artificial', 'points at the first (Classroom) card')
}
{
  const s = cbcState({
    lessonSeries: { planningMode: 'series' },
    lessonBreakdown: [],
  })
  const r = validateStep(1, s)
  assert(!r.valid && /series/i.test(r.reason), 'series mode without a breakdown → blocked')
}
{
  const s = cbcState({
    lessonSeries: { planningMode: 'series' },
    lessonBreakdown: [{ lessonNumber: 1, title: 'L1', focus: '', status: 'pending' }],
  })
  assert(validateStep(1, s).valid, 'series mode with a breakdown passes')
}
assert(
  validateStep(1, previousState()).valid,
  'Previous curriculum is never asked where the lesson happens',
)
{
  // The topic is checked BEFORE the place: a teacher with no topic is told to
  // pick one, not to choose a place for a lesson that has no subject yet.
  const s = cbcState({ learningEnvironments: [] })
  s.topicData = { topic: '', subtopic: '', subtopicRow: null }
  assert(/topic/i.test(validateStep(1, s).reason), 'topic is asked for before the place')
}

// ── Step 2: Check and generate — earlier steps, then the plan's format ────────

assert(validateStep(2, cbcState()).valid, 'check step valid when everything passes')
{
  const s = cbcState({ learningEnvironments: [] })
  const r = validateStep(2, s)
  assert(!r.valid && /where the lesson/i.test(r.reason), 'check surfaces the first failing step reason')
}
{
  const s = cbcState({ formatOptions: { pageBudget: '', writingStyle: 'point', format: 'modern', advanced: {} } })
  const r = validateStep(2, s)
  assert(!r.valid && /how long/i.test(r.reason), 'missing plan length → blocked on the check step')
  // The format lives ON the check step, so it must not make an earlier step
  // look incomplete (that would bounce the teacher back to a finished step).
  assert(firstInvalidStep(s) === -1, 'a format gap is not an earlier-step gap')
}
{
  const s = cbcState({ formatOptions: { pageBudget: '2', writingStyle: '', format: 'modern', advanced: {} } })
  assert(!validateStep(2, s).valid, 'missing writing style → blocked')
}

// ── firstInvalidStep / maxReachableStep / allStepsValid ───────────────────────

assert(firstInvalidStep(cbcState()) === -1, 'all valid → -1')
assert(allStepsValid(cbcState()) === true, 'allStepsValid true when complete')
assert(maxReachableStep(cbcState()) === 2, 'check reachable when complete')
{
  const s = cbcState({ curriculumMode: null })
  assert(firstInvalidStep(s) === 0, 'missing curriculum → first invalid is 0')
  assert(maxReachableStep(s) === 0, 'cannot navigate past the invalid step')
}
{
  const s = cbcState({ learningEnvironments: [] })
  assert(firstInvalidStep(s) === 1, 'place not picked → first invalid is the topic step')
  assert(maxReachableStep(s) === 1, 'reachable up to the incomplete step')
  assert(allStepsValid(s) === false, 'allStepsValid false when a step fails')
}

// ── Defensive: null state never throws ────────────────────────────────────────

assert(validateStep(0, null).valid === false, 'null state is invalid, not a crash')

console.log(`All wizardSteps tests passed (${passed} assertions).`)
