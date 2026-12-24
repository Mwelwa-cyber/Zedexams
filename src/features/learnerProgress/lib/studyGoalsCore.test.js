/**
 * src/features/learnerProgress/lib/studyGoalsCore.test.js → test:study-goals
 *
 * Plain node. What a study goal is, which dates a learner can pick, what is
 * stored (nothing typed freely), and how My progress draws each goal.
 */
import assert from 'node:assert/strict'
import {
  GOAL_TARGETS, MAX_GOALS, dayString, shortDay, dateChoices, goalSummary,
  cleanGoal, normalizeGoals, goalFor, goalsFull, setGoal, removeGoal, toStoredGoals,
  labelFromKey, goalRow, studyTopicPath, splitWorkFirst, findTopics,
} from './studyGoalsCore.js'

let failures = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failures += 1
    console.error(`  ✗ ${name}\n    ${err.message}`)
  }
}

const term = { open: '2027-01-11', close: '2027-04-09', eceMidStart: '2027-02-22' }
const goal = { subject: 'mathematics', topic: 'fractions', target: 80, by: '2027-04-09' }

test('the mockup\'s targets: 70 Steady, 80 Strong, 90 Top', () => {
  assert.deepEqual(GOAL_TARGETS.map((t) => [t.value, t.word]), [[70, 'Steady'], [80, 'Strong'], [90, 'Top']])
})

test('days are written and shown the plain way', () => {
  assert.equal(dayString(new Date(2026, 11, 19, 23, 30)), '2026-12-19')
  assert.equal(shortDay('2027-04-09'), '9 Apr')
  assert.equal(shortDay('nope'), '')
})

test('Reach it by: two weeks, the mid-term break and the end of term', () => {
  assert.deepEqual(dateChoices(new Date(2026, 11, 19), term).map((c) => [c.label, c.day, c.sub]), [
    ['In 2 weeks', '2027-01-02', '2 Jan'],
    ['Mid-term', '2027-02-22', '22 Feb'],
    ['End of term', '2027-04-09', '9 Apr'],
  ])
})

test('a date already past is not offered, and no term leaves two weeks only', () => {
  assert.deepEqual(dateChoices(new Date(2027, 2, 1), term).map((c) => c.label), ['In 2 weeks', 'End of term'])
  assert.deepEqual(dateChoices(new Date(2027, 2, 1), null).map((c) => c.label), ['In 2 weeks'])
})

test('the summary under the choices', () => {
  assert.equal(goalSummary({ target: 80, day: '2027-04-09', now: 45 }), 'Aim for 80% by 9 Apr. You are at 45% now.')
  assert.equal(goalSummary({ target: 80, day: '2027-04-09', now: null }), 'Aim for 80% by 9 Apr. Take a quiz on it to see where you are.')
  assert.equal(goalSummary({ target: 75, day: '2027-04-09' }), '')
})

test('only a whole, known goal is kept: no free text, no other targets', () => {
  assert.deepEqual(cleanGoal(goal), goal)
  assert.equal(cleanGoal({ ...goal, target: 75 }), null)
  assert.equal(cleanGoal({ ...goal, topic: 'Fractions and stuff' }), null)
  assert.equal(cleanGoal({ ...goal, subject: 'Maths!' }), null)
  assert.equal(cleanGoal({ ...goal, by: 'next week' }), null)
  assert.deepEqual(cleanGoal({ ...goal, note: 'hi' }), goal)
})

test('one goal per topic, at most ten', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ...goal, topic: `t${i}` }))
  assert.equal(normalizeGoals({ goals: many }).length, MAX_GOALS)
  assert.equal(normalizeGoals({ goals: [goal, { ...goal, target: 90 }] }).length, 1)
  assert.deepEqual(normalizeGoals(null), [])
})

test('setting a goal replaces the one on that topic and goes first', () => {
  const other = { ...goal, topic: 'decimals' }
  const list = setGoal([other, goal], { ...goal, target: 90 })
  assert.deepEqual(list.map((g) => [g.topic, g.target]), [['fractions', 90], ['decimals', 80]])
  assert.deepEqual(goalFor(list, { subject: 'mathematics', topic: 'fractions' }).target, 90)
  assert.deepEqual(removeGoal(list, { subject: 'mathematics', topic: 'fractions' }).map((g) => g.topic), ['decimals'])
  const full = Array.from({ length: MAX_GOALS }, (_, i) => ({ ...goal, topic: `t${i}` }))
  assert.equal(setGoal(full, goal), null)
  assert.equal(goalsFull(full, goal), true)
  assert.equal(goalsFull(full, full[0]), false) // changing one of the ten
  assert.equal(goalsFull(full.slice(1), goal), false)
  assert.equal(setGoal([], { ...goal, target: 1 }), null)
})

test('what is stored: the uid and the cleaned goals', () => {
  assert.deepEqual(toStoredGoals('u1', [goal, { bad: true }]), { uid: 'u1', goals: [goal] })
})

test('My goals: the bar fills to the score, the line sits at the target', () => {
  assert.deepEqual(goalRow(goal, { now: 45, label: 'Fractions', subjectLabel: 'Mathematics' }), {
    key: 'mathematics/fractions',
    label: 'Fractions',
    subjectLabel: 'Mathematics',
    target: 80,
    by: '9 Apr',
    now: 45,
    fill: 45,
    reached: false,
    line: '45% → 80%',
  })
  assert.equal(goalRow(goal, { now: 85 }).reached, true)
  const untried = goalRow(goal, { now: null })
  assert.equal(untried.fill, 0)
  assert.equal(untried.line, 'Not tried yet → 80%')
  assert.equal(untried.label, 'Fractions')
  assert.equal(labelFromKey('fractions-dividing'), 'Fractions dividing')
})

test('the Study a topic link', () => {
  assert.equal(studyTopicPath({ subject: 'mathematics', topic: 'fractions' }), '/study-topic?subject=mathematics&topic=fractions')
  assert.equal(studyTopicPath({}), '/study-topic')
})

test('the picker: up to three topics under 60% first, lowest first, then the rest in order', () => {
  const topics = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({ key, label: `Topic ${key.toUpperCase()}` }))
  const scores = { a: 90, b: 55, c: 20, d: 40, e: 59 }
  const { first, rest } = splitWorkFirst(topics, (t) => scores[t.key] ?? null)
  assert.deepEqual(first.map((r) => r.topic.key), ['c', 'd', 'b'])
  assert.deepEqual(rest.map((r) => r.topic.key), ['a', 'e', 'f'])
  assert.equal(rest[2].score, null) // not tried is not weak
  assert.deepEqual(splitWorkFirst(null, () => null), { first: [], rest: [] })
  assert.deepEqual(splitWorkFirst([topics[0]], () => 60).first, []) // 60% is not under 60%
})

test('finding a topic by part of its name', () => {
  const topics = [{ key: 'a', label: 'Operations on Fractions' }, { key: 'b', label: 'Decimals' }]
  assert.deepEqual(findTopics(topics, ' FRACT ').map((t) => t.key), ['a'])
  assert.equal(findTopics(topics, '').length, 2)
  assert.deepEqual(findTopics(topics, 'zz'), [])
})

if (failures) {
  console.error(`study goals — ${failures} failed`)
  process.exit(1)
}
console.log('study goals — all passed')
