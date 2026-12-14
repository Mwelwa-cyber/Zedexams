import assert from 'node:assert/strict'
import {
  STUDIO_FEEDBACK_ARRIVAL_GRACE_MS,
  STUDIO_FEEDBACK_DELAY_MS,
  STUDIO_FEEDBACK_PENDING_MAX_AGE_MS,
  addPending,
  buildStudioFeedback,
  canSendStudioFeedback,
  isStudioFeedbackPath,
  parsePending,
  pickDueTool,
  removePending,
  studioFeedbackDocId,
  studioFeedbackQuestion,
  studioToolLabel,
} from './studioFeedbackCore.js'

let pass = 0
function test(name, fn) { fn(); pass++; console.log(`  ok  ${name}`) }

const T0 = 1_000_000_000_000

test('the card waits one minute after the item is made', () => {
  assert.equal(STUDIO_FEEDBACK_DELAY_MS, 60_000)
  const pending = addPending({}, 'lesson_plan', T0)
  const base = { pending, arrivedAtMs: T0 - 5000 }
  assert.equal(pickDueTool({ ...base, nowMs: T0 }), null)
  assert.equal(pickDueTool({ ...base, nowMs: T0 + 59_999 }), null)
  assert.equal(pickDueTool({ ...base, nowMs: T0 + 60_000 }), 'lesson_plan')
})

test('a teacher who left before the minute gets it a few seconds into the next visit', () => {
  const pending = addPending({}, 'scheme_of_work', T0)
  const back = T0 + 3 * 60 * 60 * 1000
  assert.equal(pickDueTool({ pending, nowMs: back, arrivedAtMs: back }), null)
  assert.equal(pickDueTool({ pending, nowMs: back + STUDIO_FEEDBACK_ARRIVAL_GRACE_MS - 1, arrivedAtMs: back }), null)
  assert.equal(pickDueTool({ pending, nowMs: back + STUDIO_FEEDBACK_ARRIVAL_GRACE_MS, arrivedAtMs: back }), 'scheme_of_work')
})

test('a tool already asked about is never picked', () => {
  const pending = addPending({}, 'lesson_plan', T0)
  assert.equal(
    pickDueTool({ pending, nowMs: T0 + 120_000, arrivedAtMs: T0, isAsked: (t) => t === 'lesson_plan' }),
    null,
  )
})

test('oldest item first', () => {
  let pending = addPending({}, 'worksheet', T0 + 10_000)
  pending = addPending(pending, 'lesson_plan', T0)
  assert.equal(pickDueTool({ pending, nowMs: T0 + 120_000, arrivedAtMs: T0 }), 'lesson_plan')
})

test('making a second item of the same kind does not push the card back', () => {
  const first = addPending({}, 'lesson_plan', T0)
  const second = addPending(first, 'lesson_plan', T0 + 50_000)
  assert.equal(second.lesson_plan, T0)
})

test('unknown tools, junk and stale items are dropped', () => {
  assert.deepEqual(parsePending('not json'), {})
  assert.deepEqual(parsePending('[1,2]'), {})
  assert.deepEqual(parsePending({ quiz_hack: T0, lesson_plan: 'x' }), {})
  assert.deepEqual(addPending({}, 'not_a_tool', T0), {})
  const old = { lesson_plan: T0 }
  assert.deepEqual(parsePending(old, T0 + STUDIO_FEEDBACK_PENDING_MAX_AGE_MS + 1), {})
  assert.deepEqual(parsePending(JSON.stringify(old), T0 + 1000), { lesson_plan: T0 })
})

test('removePending drops just that tool', () => {
  const p = addPending(addPending({}, 'lesson_plan', T0), 'notes', T0)
  assert.deepEqual(removePending(p, 'lesson_plan'), { notes: T0 })
})

test('the card only appears in the teacher area', () => {
  assert.equal(isStudioFeedbackPath('/teacher/lesson-plans/new'), true)
  assert.equal(isStudioFeedbackPath('/teacher/library'), true)
  assert.equal(isStudioFeedbackPath('/learner/home'), false)
  assert.equal(isStudioFeedbackPath('/quiz/abc'), false)
  assert.equal(isStudioFeedbackPath('/admin/feedback'), false)
  assert.equal(isStudioFeedbackPath(undefined), false)
})

test('question wording', () => {
  assert.equal(studioFeedbackQuestion('lesson_plan'), 'How was this lesson plan?')
  assert.equal(studioFeedbackQuestion('scheme_of_work'), 'How was this scheme of work?')
  assert.equal(studioFeedbackQuestion('notes'), 'How were these notes?')
  assert.equal(studioToolLabel('sba_task'), 'SBA task')
  assert.equal(studioToolLabel('nope'), 'Studio')
})

test('doc id carries tool and uid (one rating per teacher per tool)', () => {
  assert.equal(studioFeedbackDocId('lesson_plan', 'abc123'), 'studio_lesson_plan_abc123')
})

test('sending needs a rating or a comment', () => {
  assert.equal(canSendStudioFeedback({}), false)
  assert.equal(canSendStudioFeedback({ rating: 0 }), false)
  assert.equal(canSendStudioFeedback({ rating: 6 }), false)
  assert.equal(canSendStudioFeedback({ comment: '   ' }), false)
  assert.equal(canSendStudioFeedback({ rating: 4 }), true)
  assert.equal(canSendStudioFeedback({ comment: 'Too long' }), true)
})

test('the saved doc holds the rating and comment and nothing about the person', () => {
  const doc = buildStudioFeedback({ uid: 'u1', tool: 'lesson_plan', rating: 4, comment: '  Good but long  ', context: '/teacher/lesson-plans/new' })
  assert.deepEqual(doc, {
    uid: 'u1',
    role: 'teacher',
    type: 'studio',
    tool: 'lesson_plan',
    message: 'Good but long',
    status: 'new',
    source: 'studio-first-use',
    context: '/teacher/lesson-plans/new',
    rating: 4,
  })
  assert.equal('name' in doc, false)
  assert.equal('email' in doc, false)
})

test('rating only: the message says the rating, so the inbox row is never empty', () => {
  const doc = buildStudioFeedback({ uid: 'u1', tool: 'scheme_of_work', rating: 2 })
  assert.equal(doc.message, 'Scheme of work: Bad (2 of 5)')
  assert.equal(doc.rating, 2)
})

test('comment only: no rating field', () => {
  const doc = buildStudioFeedback({ uid: 'u1', tool: 'notes', comment: 'Add pictures' })
  assert.equal('rating' in doc, false)
  assert.equal(doc.message, 'Add pictures')
})

test('nothing to send, unknown tool or no uid → null', () => {
  assert.equal(buildStudioFeedback({ uid: 'u1', tool: 'lesson_plan' }), null)
  assert.equal(buildStudioFeedback({ uid: 'u1', tool: 'nope', rating: 3 }), null)
  assert.equal(buildStudioFeedback({ tool: 'lesson_plan', rating: 3 }), null)
})

test('comment is capped at 500 characters', () => {
  const doc = buildStudioFeedback({ uid: 'u1', tool: 'notes', comment: 'x'.repeat(900) })
  assert.equal(doc.message.length, 500)
})

console.log(`\nstudioFeedbackCore: ${pass} passed`)
