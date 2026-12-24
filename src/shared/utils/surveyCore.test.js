// Plain-node tests for surveyCore (npm run test:survey-core).
import assert from 'node:assert/strict'
import {
  SURVEY_ACTIVE_MS,
  SURVEY_MAX_SHOWS,
  SURVEY_REPEAT_GAP_MS,
  SURVEY_MAX_QUESTIONS,
  SURVEY_TEXT_MAX,
  activeLongEnough,
  audienceIncludes,
  canShowAgain,
  cleanAnswers,
  cleanQuestions,
  hasAnyAnswer,
  isSurveyQuietPath,
  markDone,
  markShown,
  parseSeen,
  pickSurvey,
  starterQuestions,
  groupTextAnswers,
  summariseResponses,
  surveyResponseId,
  surveyRoleFor,
  validateSurveyDraft,
} from './surveyCore.js'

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

const T0 = 1_700_000_000_000

test('the pop-up waits for more than three minutes of use', () => {
  assert.equal(SURVEY_ACTIVE_MS, 180_000)
  assert.equal(activeLongEnough(0), false)
  assert.equal(activeLongEnough(SURVEY_ACTIVE_MS - 1), false)
  assert.equal(activeLongEnough(SURVEY_ACTIVE_MS), true)
  assert.equal(activeLongEnough(NaN), false)
})

test('a survey is shown at most twice, the second time on a later visit', () => {
  assert.equal(SURVEY_MAX_SHOWS, 2)
  let seen = null
  assert.equal(canShowAgain(seen, T0), true)
  seen = markShown(seen, T0)
  assert.equal(canShowAgain(seen, T0 + 60_000), false, 'not again the same visit')
  assert.equal(canShowAgain(seen, T0 + SURVEY_REPEAT_GAP_MS), true)
  seen = markShown(seen, T0 + SURVEY_REPEAT_GAP_MS)
  assert.equal(seen.shows, 2)
  assert.equal(canShowAgain(seen, T0 + 10 * SURVEY_REPEAT_GAP_MS), false, 'never a third time')
})

test('an answered survey never shows again', () => {
  const seen = markDone(markShown(null, T0))
  assert.equal(canShowAgain(seen, T0 + 10 * SURVEY_REPEAT_GAP_MS), false)
})

test('a damaged device record reads as never shown', () => {
  assert.deepEqual(parseSeen('{not json'), { shows: 0, lastShownAt: null, done: false })
  assert.deepEqual(parseSeen(JSON.stringify({ shows: -3, lastShownAt: 'x' })), { shows: 0, lastShownAt: null, done: false })
  assert.equal(parseSeen(JSON.stringify(markShown(null, T0))).shows, 1)
})

test('roles: admins are never asked; teachers and learners are', () => {
  assert.equal(surveyRoleFor({ isAdmin: true, isTeacher: true }), null)
  assert.equal(surveyRoleFor({ isTeacher: true }), 'teacher')
  assert.equal(surveyRoleFor({ isLearner: true }), 'learner')
  assert.equal(surveyRoleFor({}), null)
})

test('audience matching', () => {
  assert.equal(audienceIncludes('both', 'learner'), true)
  assert.equal(audienceIncludes('both', 'teacher'), true)
  assert.equal(audienceIncludes('learners', 'teacher'), false)
  assert.equal(audienceIncludes('teachers', 'teacher'), true)
  assert.equal(audienceIncludes('both', null), false)
  assert.equal(audienceIncludes('everyone', 'learner'), false)
})

test('never over a quiz, exam, game or admin page', () => {
  for (const p of ['/quiz/abc', '/daily', '/exam/x', '/games/play/g1', '/games/duel/live', '/papers/p1/quiz',
    '/topics/7/sci/plants', '/admin', '/admin/surveys', '/login', '/', '/teacher/lesson-plans/new',
    '/teacher/assessment-papers/abc/edit', undefined, '']) {
    assert.equal(isSurveyQuietPath(p), true, `${p} should be quiet`)
  }
  for (const p of ['/dashboard', '/learner', '/notes', '/notes/abc', '/teacher', '/teacher/lesson-plans',
    '/games', '/papers', '/progress']) {
    assert.equal(isSurveyQuietPath(p), false, `${p} should allow a survey`)
  }
})

const QS = [
  { id: 'q1', type: 'rating', text: 'How is it?' },
  { id: 'q2', type: 'choice', text: 'Best part?', options: ['Quizzes', 'Notes', 'notes', ''] },
  { id: 'q3', type: 'text', text: 'What to improve?' },
]

test('questions are cleaned and renumbered', () => {
  const out = cleanQuestions([
    { type: 'text', text: '   ' },
    ...QS,
    { type: 'email', text: 'Your email?' },
    { type: 'choice', text: 'One option only', options: ['A'] },
  ])
  assert.deepEqual(out.map((q) => q.id), ['q1', 'q2', 'q3'])
  assert.deepEqual(out[1].options, ['Quizzes', 'Notes'], 'duplicate and blank choices dropped')
  const many = Array.from({ length: 12 }, (_, i) => ({ type: 'text', text: `Q${i}` }))
  assert.equal(cleanQuestions(many).length, SURVEY_MAX_QUESTIONS)
})

test('draft validation explains what is missing', () => {
  const bad = validateSurveyDraft({ title: '', audience: 'x', questions: [{ type: 'choice', text: 'Pick', options: ['A'] }] })
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.some((e) => /title/.test(e)))
  assert.ok(bad.errors.some((e) => /who/.test(e)))
  assert.ok(bad.errors.some((e) => /two choices/.test(e)))
  const empty = validateSurveyDraft({ title: 'T', audience: 'both', questions: [] })
  assert.equal(empty.ok, false)
  const good = validateSurveyDraft({ title: ' App check ', intro: 'Hi', audience: 'learners', questions: starterQuestions() })
  assert.equal(good.ok, true)
  assert.equal(good.survey.title, 'App check')
  assert.equal(good.survey.questions.length, 2)
})

test('answers keep only what each question takes', () => {
  const survey = { questions: QS }
  const out = cleanAnswers(survey, {
    q1: 6, q2: 'Notes', q3: 'x'.repeat(SURVEY_TEXT_MAX + 50), q9: 'extra',
  })
  assert.equal('q1' in out, false, 'a rating outside 1–5 is dropped')
  assert.equal(out.q2, 'Notes')
  assert.equal(out.q3.length, SURVEY_TEXT_MAX)
  assert.equal('q9' in out, false)
  assert.deepEqual(cleanAnswers(survey, { q1: 4, q2: 'Videos' }), { q1: 4 })
  assert.equal(hasAnyAnswer(survey, { q3: '   ' }), false)
  assert.equal(hasAnyAnswer(survey, { q1: 3 }), true)
})

test('pickSurvey takes the oldest open survey this person may see', () => {
  const surveys = [
    { id: 'new', status: 'active', audience: 'both', questions: QS, createdAt: T0 + 1000 },
    { id: 'old', status: 'active', audience: 'both', questions: QS, createdAt: T0 },
    { id: 'teach', status: 'active', audience: 'teachers', questions: QS, createdAt: T0 - 1000 },
    { id: 'shut', status: 'closed', audience: 'both', questions: QS, createdAt: T0 - 2000 },
  ]
  assert.equal(pickSurvey({ surveys, role: 'learner', nowMs: T0 })?.id, 'old')
  assert.equal(pickSurvey({ surveys, role: 'teacher', nowMs: T0 })?.id, 'teach')
  assert.equal(pickSurvey({ surveys, role: 'learner', answeredIds: ['old'], nowMs: T0 })?.id, 'new')
  assert.equal(pickSurvey({
    surveys, role: 'learner', nowMs: T0,
    seenById: { old: markShown(markShown(null, T0 - 3 * SURVEY_REPEAT_GAP_MS), T0 - 2 * SURVEY_REPEAT_GAP_MS) },
  })?.id, 'new')
  assert.equal(pickSurvey({ surveys, role: null, nowMs: T0 }), null)
  assert.equal(pickSurvey({ surveys: [{ id: 'e', status: 'active', audience: 'both', questions: [] }], role: 'learner', nowMs: T0 }), null)
})

test('results summary', () => {
  const survey = { questions: QS }
  const s = summariseResponses(survey, [
    { role: 'learner', answers: { q1: 5, q2: 'Notes', q3: 'More videos' }, createdAt: T0 },
    { role: 'teacher', answers: { q1: 3, q3: 'Faster loading' }, createdAt: T0 + 5 },
    { role: 'learner', answers: { q2: 'Quizzes' }, createdAt: T0 + 9 },
  ])
  assert.equal(s.total, 3)
  assert.deepEqual(s.byRole, { learner: 2, teacher: 1 })
  assert.equal(s.questions[0].average, 4)
  assert.deepEqual(s.questions[0].counts, [0, 0, 1, 0, 1])
  assert.deepEqual(s.questions[1].counts, { Quizzes: 1, Notes: 1 })
  assert.equal(s.questions[2].answers[0].text, 'Faster loading', 'newest first')
  assert.equal(summariseResponses(survey, []).questions[0].average, null)
})

test('the same words from several people are one answer with a count', () => {
  assert.deepEqual(groupTextAnswers([
    { text: 'More games', role: 'learner', at: 1 }, { text: 'Notes in Bemba please', role: 'teacher', at: 2 },
    { text: 'notes in  bemba please.', role: 'learner', at: 5 }, { text: 'Faster', role: null, at: null },
  ]), [
    { text: 'notes in  bemba please.', count: 2, learners: 1, teachers: 1, at: 5 },
    { text: 'More games', count: 1, learners: 1, teachers: 0, at: 1 },
    { text: 'Faster', count: 1, learners: 0, teachers: 0, at: null },
  ])
})

test('response id is one per person per survey', () => {
  assert.equal(surveyResponseId('abc', 'u1'), 'abc_u1')
})

console.log(`surveyCore: ${passed} tests passed`)
