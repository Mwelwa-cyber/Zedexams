import assert from 'node:assert/strict'
import {
  STUDY_SECONDS, BREAK_SECONDS, cueRepeats, formatClock, clockLabel, secondsLeft,
  nextPhase, startLabel, sessionsToday, sessionsLine, focusChoices, phaseSeconds,
} from './focusRoomCore.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

test('the rhythm is 45 minutes of study and a 15 minute break', () => {
  assert.equal(STUDY_SECONDS, 2700)
  assert.equal(BREAK_SECONDS, 900)
  assert.equal(phaseSeconds('study'), 2700)
  assert.equal(phaseSeconds('break'), 900)
})

test('cues play once, twice, three times', () => {
  assert.equal(cueRepeats('study'), 1)
  assert.equal(cueRepeats('break'), 2)
  assert.equal(cueRepeats('again'), 3)
  assert.equal(cueRepeats('test'), 1)
})

test('the clock reads minutes and seconds, never negative', () => {
  assert.equal(formatClock(2700), '45:00')
  assert.equal(formatClock(61), '01:01')
  assert.equal(formatClock(0), '00:00')
  assert.equal(formatClock(-5), '00:00')
  assert.equal(clockLabel(2670), '44 minutes 30 seconds left')
  assert.equal(clockLabel(61), '1 minute 1 second left')
})

test('time left comes from the end time, rounded up', () => {
  assert.equal(secondsLeft(10_500, 10_000), 1)
  assert.equal(secondsLeft(12_000, 10_000), 2)
  assert.equal(secondsLeft(10_000, 10_000), 0)
  assert.equal(secondsLeft(5_000, 10_000), 0)
  assert.equal(secondsLeft(undefined, 10_000), 0)
})

test('a finished study phase becomes a paused break, and the other way round', () => {
  assert.deepEqual(nextPhase('study'), { mode: 'break', left: 900, cue: 'break', finishedStudy: true })
  assert.deepEqual(nextPhase('break'), { mode: 'study', left: 2700, cue: 'again', finishedStudy: false })
})

test('the button says Start, Pause or Keep going', () => {
  assert.equal(startLabel({ running: false, left: 2700, mode: 'study' }), 'Start')
  assert.equal(startLabel({ running: true, left: 2000, mode: 'study' }), 'Pause')
  assert.equal(startLabel({ running: false, left: 2000, mode: 'study' }), 'Keep going')
  assert.equal(startLabel({ running: false, left: 900, mode: 'break' }), 'Start')
})

test('the count of sessions belongs to one day', () => {
  assert.equal(sessionsToday({ day: '2026-12-19', count: 2 }, '2026-12-19'), 2)
  assert.equal(sessionsToday({ day: '2026-12-18', count: 2 }, '2026-12-19'), 0)
  assert.equal(sessionsToday(null, '2026-12-19'), 0)
  assert.equal(sessionsToday({ day: '2026-12-19', count: 'x' }, '2026-12-19'), 0)
  assert.equal(sessionsLine(0), 'No study session finished yet today')
  assert.equal(sessionsLine(1), '1 study session finished today')
  assert.equal(sessionsLine(3), '3 study sessions finished today')
})

test('choices: what was being read, the topic to work on, then each subject', () => {
  const list = focusChoices({
    resume: { id: 'n1', kind: 'note', title: 'Conjunctions', subjectLabel: 'English' },
    weakTopic: { topic: 'Fractions', displayTopic: 'Fractions: dividing', subjectLabel: 'Mathematics' },
    subjects: [{ id: 'mathematics', label: 'Mathematics' }, { id: 'english', label: 'English' }, {}],
  })
  assert.deepEqual(list.map((c) => c.title), ['Conjunctions', 'Fractions: dividing', 'Mathematics', 'English'])
  assert.equal(list[0].sub, 'English · carry on reading')
  assert.equal(list[1].sub, 'Mathematics · a topic to work on')
  assert.equal(new Set(list.map((c) => c.id)).size, list.length)
})

test('a quiz in progress is not a reading choice, and untagged questions read as mixed', () => {
  const list = focusChoices({
    resume: { id: 'q1', kind: 'quiz', title: 'Quiz 3' },
    weakTopic: { topic: 'General', untagged: true, subjectLabel: 'English' },
  })
  assert.deepEqual(list.map((c) => c.title), ['Mixed questions'])
  assert.deepEqual(focusChoices(), [])
})

console.log(`focus-room-core: ${passed} tests passed`)
