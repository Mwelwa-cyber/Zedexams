import assert from 'node:assert/strict'
import {
  STUDY_SECONDS, BREAK_SECONDS, cueRepeats, formatClock, clockLabel, secondsLeft,
  nextPhase, startLabel, sessionsToday, sessionsLine, focusChoices, phaseSeconds,
  STUDY_LENGTHS, DEFAULT_STUDY_MINUTES, breakMinutesFor, normalizeLength,
  initialTimer, normalizeTimer, startTimer, pauseTimer, chooseMode, resetTimer,
  setLength, setPick, settleTimer, LATE_CUE_MS, topicChoices, searchChoices,
  historyEntry, sessionEndText, dayLabel, recentHistory, weekMinutes, minutesText, clock24,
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


test('lengths: 25, 45 or 60 minutes, 45 by default, a 5 minute break after 25', () => {
  assert.deepEqual([...STUDY_LENGTHS], [25, 45, 60])
  assert.equal(DEFAULT_STUDY_MINUTES, 45)
  assert.equal(breakMinutesFor(25), 5)
  assert.equal(breakMinutesFor(45), 15)
  assert.equal(breakMinutesFor(60), 15)
  assert.equal(normalizeLength(30), 45)
  assert.equal(normalizeLength('60'), 60)
  assert.equal(phaseSeconds('study', 25), 1500)
  assert.equal(phaseSeconds('break', 25), 300)
  assert.deepEqual(nextPhase('study', 60), { mode: 'break', left: 900, cue: 'break', finishedStudy: true })
  assert.deepEqual(nextPhase('break', 25), { mode: 'study', left: 1500, cue: 'again', finishedStudy: false })
})

test('a stored timer is cleaned: bad values fall back, a pick keeps only what it needs', () => {
  assert.deepEqual(normalizeTimer(null), initialTimer())
  const t = normalizeTimer({ mode: 'nap', minutes: 99, running: true, endsAt: 'soon', left: 99999, sessionId: 'x', pick: { id: 'a', title: 'y'.repeat(200), to: 'https://evil.example' } })
  assert.equal(t.mode, 'study')
  assert.equal(t.minutes, 45)
  assert.equal(t.running, false)
  assert.equal(t.endsAt, null)
  assert.equal(t.left, 2700)
  assert.equal(t.sessionId, null)
  assert.equal(t.pick.title.length, 80)
  assert.equal(t.pick.to, null)
  const ok = normalizeTimer({ mode: 'break', minutes: 25, running: true, endsAt: 5000, left: 100, sessionId: 'fabc123', pick: { id: 's', title: 'Maths', subject: 'mathematics', to: '/subjects/mathematics' } })
  assert.equal(ok.running, true)
  assert.equal(ok.endsAt, 5000)
  assert.equal(ok.sessionId, 'fabc123')
  assert.equal(ok.pick.to, '/subjects/mathematics')
})

test('start runs from the end time, cues only a fresh phase, and gives a study session an id', () => {
  const a = startTimer(initialTimer(25), 1_000, 'fsess01')
  assert.equal(a.cue, 'study')
  assert.equal(a.state.running, true)
  assert.equal(a.state.endsAt, 1_000 + 1500 * 1000)
  assert.equal(a.state.sessionId, 'fsess01')
  const p = pauseTimer(a.state, 1_000 + 500 * 1000)
  assert.equal(p.running, false)
  assert.equal(p.left, 1000)
  const b = startTimer(p, 2_000_000, 'fsess02')
  assert.equal(b.cue, null, 'carrying on is not a fresh phase')
  assert.equal(b.state.sessionId, 'fsess01', 'carrying on keeps the same session')
  assert.equal(b.state.endsAt, 2_000_000 + 1000 * 1000)
})

test('switching, reset and a new length stop the clock and drop the session', () => {
  const run = startTimer(initialTimer(), 0, 'fsess01').state
  const r = resetTimer(run)
  assert.equal(r.running, false)
  assert.equal(r.left, 2700)
  assert.equal(r.sessionId, null)
  const c = chooseMode(run, 'break')
  assert.equal(c.mode, 'break')
  assert.equal(c.left, 900)
  assert.equal(c.sessionId, null)
  assert.equal(setLength(run, 25), run, 'the length does not change while the clock runs')
  const l = setLength(initialTimer(), 60)
  assert.equal(l.minutes, 60)
  assert.equal(l.left, 3600)
  assert.equal(setPick(initialTimer(), { id: 'a', title: 'Fractions', to: '/notes/a' }).pick.title, 'Fractions')
})

test('settle: nothing until the end, then the paused next phase and the finished session', () => {
  const run = startTimer({ ...initialTimer(25), pick: { id: 'p', title: 'Fractions', subject: 'mathematics', to: null } }, 0, 'fsess01').state
  assert.equal(settleTimer(run, 1_499_999), null)
  const out = settleTimer(run, 1_500_000)
  assert.equal(out.cue, 'break')
  assert.equal(out.late, false)
  assert.equal(out.state.mode, 'break')
  assert.equal(out.state.running, false)
  assert.equal(out.state.left, 300)
  assert.deepEqual(out.finished, { sessionId: 'fsess01', minutes: 25, pick: run.pick, endedAt: 1_500_000 })
  assert.equal(settleTimer(out.state, 9_999_999), null, 'a settled timer settles nothing again')
})

test('settle: a phase that ended while the app was closed is late (no sound), and still counts', () => {
  const run = startTimer(initialTimer(), 0, 'fsess01').state
  const out = settleTimer(run, 2_700_000 + LATE_CUE_MS + 1)
  assert.equal(out.late, true)
  assert.equal(out.finished.sessionId, 'fsess01')
  const brk = startTimer(out.state, 3_000_000, 'unused').state
  const back = settleTimer(brk, 3_000_000 + 900_000)
  assert.equal(back.cue, 'again')
  assert.equal(back.finished, null, 'a break ending is not a study session')
})

test('search: curriculum topics, every word must match, an empty box lists nothing', () => {
  const subjects = [{ id: 'mathematics', label: 'Mathematics' }, { id: 'english', label: 'English' }]
  const topics = topicChoices(subjects, (id) => (id === 'mathematics' ? ['Fractions', 'Decimals', 'Fractions'] : ['Comprehension']))
  assert.deepEqual(topics.map((c) => c.title), ['Fractions', 'Decimals', 'Comprehension'])
  assert.equal(topics[0].to, '/subjects/mathematics')
  assert.equal(topics[0].subject, 'mathematics')
  assert.deepEqual(searchChoices(topics, 'frac').map((c) => c.title), ['Fractions'])
  assert.deepEqual(searchChoices(topics, 'maths decimals').map((c) => c.title), [])
  assert.deepEqual(searchChoices(topics, 'mathematics dec').map((c) => c.title), ['Decimals'])
  assert.deepEqual(searchChoices(topics, '   '), [])
  assert.deepEqual(searchChoices(topics, 'zebra'), [])
})

test('choices open the work: a note, a topic, a subject', () => {
  const list = focusChoices({
    resume: { id: 'n1', kind: 'note', title: 'Conjunctions', subjectLabel: 'English' },
    weakTopic: { topic: 'Fractions', displayTopic: 'Fractions: dividing', subject: 'Mathematics', subjectLabel: 'Mathematics' },
    subjects: [{ id: 'mathematics', label: 'Mathematics' }],
  })
  assert.equal(list[0].to, '/notes/n1')
  assert.match(list[1].to, /^\/study-topic\?subject=[a-z-]+&topic=/)
  assert.equal(list[2].to, '/subjects/mathematics')
  const lesson = focusChoices({ resume: { id: 'l1', kind: 'lesson', title: 'Plants' } })
  assert.equal(lesson[0].to, '/lessons/l1')
  const mixed = focusChoices({ weakTopic: { topic: 'General', untagged: true } })
  assert.equal(mixed[0].to, null)
})

test('a slot or a searched topic opens its own page when it has one', () => {
  const pathFor = ({ subject, topic }) => (topic === 'Decimals' ? `/study-topic?subject=${subject}&topic=decimals` : null)
  const subjects = [{ id: 'mathematics', label: 'Mathematics' }]
  const slot = (id, topic) => ({ id, subject: 'mathematics', topic, start: 960, len: 45, end: 1005, when: 'next' })
  const list = focusChoices({ subjects, slots: [slot('a', 'Decimals'), slot('b', '')], pathFor })
  assert.equal(list[0].to, '/study-topic?subject=mathematics&topic=decimals')
  assert.equal(list[1].to, '/subjects/mathematics')
  const topics = topicChoices(subjects, () => ['Decimals', 'Fractions'], pathFor)
  assert.deepEqual(topics.map((t) => t.to), ['/study-topic?subject=mathematics&topic=decimals', '/subjects/mathematics'])
})

test('a history row keeps the picked topic and the minutes, never typed words', () => {
  const row = historyEntry({ uid: 'u1', finished: { minutes: 25, pick: { title: 'Fractions', subject: 'mathematics' } }, day: '2026-12-20' })
  assert.deepEqual(row, { uid: 'u1', subject: 'mathematics', topic: 'Fractions', minutes: 25, day: '2026-12-20' })
  const none = historyEntry({ uid: 'u1', finished: { minutes: 45, pick: null }, day: '2026-12-20' })
  assert.equal(none.topic, 'Your own work')
  assert.equal(none.subject, null)
  assert.deepEqual(Object.keys(row).sort(), ['day', 'minutes', 'subject', 'topic', 'uid'])
})

test('a session shows the time it ended, not the time it was saved', () => {
  const endedAt = Date.parse('2026-12-20T19:45:00+02:00')
  const row = historyEntry({ uid: 'u1', finished: { minutes: 45, pick: null, endedAt }, day: '2026-12-20' })
  assert.equal(row.endTime, '19:45')
  const nextMorning = Date.parse('2026-12-21T08:00:00+02:00')
  assert.equal(sessionEndText({ ...row, endedAtMs: nextMorning }), '19:45')
  assert.equal(sessionEndText({ day: '2026-12-20', endedAtMs: endedAt }), '19:45', 'an older row, saved the same day')
  assert.equal(sessionEndText({ day: '2026-12-20', endedAtMs: nextMorning }), '', 'an older row, saved the next day')
})

test('history: the last 14 days newest first, this week from Monday, 24-hour times', () => {
  assert.equal(dayLabel('2026-12-20'), 'Sun 20 Dec')
  assert.equal(dayLabel('2026-12-14'), 'Mon 14 Dec')
  assert.equal(dayLabel('bad'), '')
  const rows = [
    { id: 'a', day: '2026-12-20', minutes: 45, endedAtMs: 3 },
    { id: 'b', day: '2026-12-14', minutes: 25, endedAtMs: 2 },
    { id: 'c', day: '2026-12-13', minutes: 60, endedAtMs: 1 },
    { id: 'd', day: '2026-12-06', minutes: 60, endedAtMs: 0 },
  ]
  assert.deepEqual(recentHistory(rows, '2026-12-20').map((r) => r.id), ['a', 'b', 'c'])
  const savedLate = [
    { id: 'late', day: '2026-12-18', endTime: '19:45', minutes: 45, endedAtMs: 9 },
    { id: 'evening', day: '2026-12-20', endTime: '18:00', minutes: 25, endedAtMs: 7 },
    { id: 'noon', day: '2026-12-20', endTime: '12:00', minutes: 25, endedAtMs: 8 },
  ]
  assert.deepEqual(recentHistory(savedLate, '2026-12-20').map((r) => r.id), ['evening', 'noon', 'late'], 'by when it ended, not when it was saved')
  assert.equal(weekMinutes(rows, '2026-12-20'), 70, 'Monday 14 to Sunday 20')
  assert.equal(weekMinutes(rows, '2026-12-14'), 25)
  assert.equal(minutesText(45), '45 min')
  assert.equal(minutesText(90), '1 h 30 min')
  assert.equal(minutesText(120), '2 h')
  assert.equal(clock24(Date.UTC(2026, 11, 20, 14, 5)), '16:05')
  assert.equal(clock24(Date.UTC(2026, 11, 20, 22, 30)), '00:30')
})

console.log(`focus-room-core: ${passed} tests passed`)

// Today's timetable slots come first; a slot that has already ended does not.
{
  const list = focusChoices({
    subjects: [{ id: 'mathematics', label: 'Mathematics' }, { id: 'english', label: 'English' }],
    slots: [
      { id: 'a', subject: 'mathematics', topic: 'Fractions', start: 960, len: 45, end: 1005, when: 'next' },
      { id: 'b', subject: 'english', topic: '', start: 480, len: 30, end: 510, when: 'earlier' },
      { id: 'c', subject: 'english', topic: '', start: 1080, len: 60, end: 1140, when: 'later' },
    ],
  })
  if (list[0].id !== 'slot:a' || list[0].title !== 'Fractions') throw new Error('timetable slot first')
  if (list[0].sub !== "Mathematics · From today's timetable, 16:00 to 16:45") throw new Error(`slot sub: ${list[0].sub}`)
  if (list.some((c) => c.id === 'slot:b')) throw new Error('an ended slot is left out')
  if (list[1].id !== 'slot:c' || list[1].title !== 'English' || list[1].sub !== "From today's timetable, 18:00 to 19:00") throw new Error('subject-only slot')
  if (list[0].to !== '/subjects/mathematics') throw new Error('slot opens its subject')
}
