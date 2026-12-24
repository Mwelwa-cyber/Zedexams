import assert from 'node:assert/strict'
import { subjectScores } from './subjectScores.js'
import {
  formatTime, normalizeSlot, normalizeBusy, normalizeTimetable, toStoredTimetable, newId,
  clashesFor, clashText, dayRows, studySlotsOn, weekRangeLabel, withSlot, withoutSlot,
  withBusy, withoutBusy, daysLabel, busyName, MAX_SLOTS,
  hourChoices, minuteChoices, withHour, dueReminders, reminderKey, reminderText, slotsForToday, REMINDER_WINDOW,
  withoutSlotDay, firstFreeStart, nextSubjectFor, WEEK_TIMES, makeWeek, weakestFirst,
} from './studyTimetableCore.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

const maths = { id: 's1', subject: 'mathematics', topic: 'Unit 1: Fractions', start: 960, len: 45, days: [0, 1, 2, 3, 4] }
const english = { id: 's2', subject: 'english', topic: '', start: 1020, len: 45, days: [0, 3] }
const chores = { id: 'b1', kind: 'chores', start: 1140, end: 1200, days: [0, 1, 2, 3, 4] }

test('times are 24-hour', () => {
  assert.equal(formatTime(960), '16:00')
  assert.equal(formatTime(5), '00:05')
  assert.equal(formatTime(1439), '23:59')
  assert.equal(formatTime(1440), '00:00')
})

test('a slot keeps only what is stored, and a bad one is dropped', () => {
  assert.deepEqual(normalizeSlot({ ...maths, extra: 1, days: [4, 0, 0, 9] }), { ...maths, days: [0, 4] })
  assert.equal(normalizeSlot({ ...maths, len: 10 }), null)
  assert.equal(normalizeSlot({ ...maths, len: 200 }), null)
  assert.equal(normalizeSlot({ ...maths, start: 1430 }), null, 'runs past midnight')
  assert.equal(normalizeSlot({ ...maths, days: [] }), null)
  assert.equal(normalizeSlot({ ...maths, subject: '' }), null)
  assert.equal(normalizeSlot({ ...maths, topic: 'x'.repeat(200) }).topic.length, 80)
})

test('busy times come from a fixed list of kinds, never free text', () => {
  assert.deepEqual(normalizeBusy(chores), chores)
  assert.equal(normalizeBusy({ ...chores, kind: 'my secret plans' }), null)
  assert.equal(normalizeBusy({ ...chores, end: 1140 }), null)
  assert.equal(busyName('sport'), 'Sport')
  assert.equal(busyName('nope'), 'Busy')
})

test('what is stored is the uid, the slots and the busy times only', () => {
  const stored = toStoredTimetable('u1', { slots: [maths, { bad: true }], busy: [chores], name: 'x' })
  assert.deepEqual(Object.keys(stored).sort(), ['busy', 'slots', 'uid'])
  assert.equal(stored.slots.length, 1)
  const many = Array.from({ length: 60 }, (_, i) => ({ ...maths, id: `s${i}` }))
  assert.equal(normalizeTimetable({ slots: many }).slots.length, MAX_SLOTS)
  assert.deepEqual(normalizeTimetable(null), { slots: [], busy: [] })
})

test('ids are short', () => {
  const id = newId('s', () => 0.5)
  assert.ok(id.startsWith('s') && id.length <= 20)
})

test('a day lists study, the break after it, and busy times, in time order', () => {
  const t = { slots: [english, maths], busy: [chores] }
  const rows = dayRows(t, 0)
  assert.deepEqual(rows.map((r) => `${r.type} ${formatTime(r.start)}-${formatTime(r.end)}`), [
    'study 16:00-16:45', 'break 16:45-17:00', 'study 17:00-17:45', 'break 17:45-18:00', 'busy 19:00-20:00',
  ])
  assert.deepEqual(dayRows(t, 6), [])
  assert.deepEqual(studySlotsOn(t, 3).map((s) => s.id), ['s1', 's2'])
})

test('no break is drawn where the next thing starts too soon', () => {
  const t = { slots: [maths, { ...english, start: 1010 }], busy: [] }
  const rows = dayRows(t, 0)
  assert.deepEqual(rows.map((r) => r.type), ['study', 'study', 'break'])
})

test('a clash with another slot or a busy time is named', () => {
  const t = { slots: [maths], busy: [chores] }
  const draft = { id: 'new', subject: 'english', start: 990, len: 45, days: [1] }
  const c = clashesFor(draft, t)
  assert.equal(c.length, 1)
  assert.equal(clashText(c), 'This runs into another study slot on Tuesday (16:00 to 16:45).')
  const late = { id: 'new', subject: 'english', start: 1170, len: 45, days: [2] }
  assert.equal(clashText(clashesFor(late, t)), 'This runs into Chores on Wednesday (19:00 to 20:00).')
  assert.deepEqual(clashesFor({ ...draft, start: 1080 }, t), [])
  // A slot does not clash with itself while it is being edited.
  assert.deepEqual(clashesFor(maths, t), [])
})

test('slots and busy times are added, changed and removed', () => {
  let t = withSlot({ slots: [], busy: [] }, maths)
  t = withSlot(t, { ...maths, len: 60 })
  assert.equal(t.slots.length, 1)
  assert.equal(t.slots[0].len, 60)
  t = withoutSlot(t, 's1')
  assert.equal(t.slots.length, 0)
  t = withBusy(t, chores)
  assert.equal(t.busy.length, 1)
  assert.equal(withoutBusy(t, 'b1').busy.length, 0)
  assert.equal(withSlot(t, { bad: 1 }).slots.length, 0)
})

test('labels', () => {
  assert.equal(weekRangeLabel('2026-12-14'), '14 to 20 Dec')
  assert.equal(weekRangeLabel('2026-12-28'), '28 Dec to 3 Jan')
  assert.equal(daysLabel([0, 1, 2, 3, 4]), 'Mon to Fri')
  assert.equal(daysLabel([0, 1, 2, 3, 4, 5, 6]), 'Every day')
  assert.equal(daysLabel([5, 6]), 'Sat, Sun')
})

test('the time picker jumps by hour and quarter, inside the day it allows', () => {
  const EARLIEST = 5 * 60
  const LATEST = 22 * 60 + 45
  assert.deepEqual(hourChoices(EARLIEST, LATEST)[0], 5)
  assert.equal(hourChoices(EARLIEST, LATEST).at(-1), 22)
  assert.deepEqual(minuteChoices(22, EARLIEST, LATEST), [0, 15, 30, 45])
  assert.deepEqual(minuteChoices(5, 5 * 60 + 15, LATEST), [15, 30, 45])
  // 16:30 -> 19 keeps the half hour.
  assert.equal(withHour(16 * 60 + 30, 19, EARLIEST, LATEST), 19 * 60 + 30)
  // 16:00 -> 5 when 05:00 is not allowed moves to the nearest allowed quarter.
  assert.equal(withHour(16 * 60, 5, 5 * 60 + 15, LATEST), 5 * 60 + 15)
  // A busy end that may reach 23:45.
  assert.equal(withHour(19 * 60 + 45, 23, EARLIEST + 15, 23 * 60 + 45), 23 * 60 + 45)
})

test('a reminder is due from the slot start for a few minutes, once', () => {
  const t = { slots: [maths, english], busy: [] }
  const at = (minutes, fired = []) => dueReminders(t, { day: 3, minutes, dayKey: '2026-12-17' }, fired).map((s) => s.id)
  assert.deepEqual(at(959), [])
  assert.deepEqual(at(960), ['s1'])
  assert.deepEqual(at(960 + REMINDER_WINDOW - 1), ['s1'])
  assert.deepEqual(at(960 + REMINDER_WINDOW), [])
  assert.deepEqual(at(961, [reminderKey('2026-12-17', maths)]), [])
  assert.deepEqual(at(1020), ['s2'])
  // English is not on Tuesday.
  assert.deepEqual(dueReminders(t, { day: 1, minutes: 1020, dayKey: '2026-12-15' }, []), [])
  assert.equal(reminderKey('2026-12-17', maths), '2026-12-17:s1:960')
})

test('the reminder words name the subject, the topic and 24-hour times', () => {
  assert.equal(reminderText(maths, 'Mathematics'), 'Time to study Mathematics: Unit 1: Fractions, 16:00 to 16:45')
  assert.equal(reminderText(english, 'English'), 'Time to study English, 17:00 to 17:45')
})

test("today's slots say now, next, later or earlier, and never done", () => {
  const t = { slots: [maths, english], busy: [] }
  const at = (minutes) => slotsForToday(t, { day: 3, minutes }).map((s) => `${s.id}:${s.when}`)
  assert.deepEqual(at(900), ['s1:next', 's2:later'])
  assert.deepEqual(at(970), ['s1:now', 's2:next'])
  assert.deepEqual(at(1010), ['s1:earlier', 's2:next'])
  assert.deepEqual(at(1200), ['s1:earlier', 's2:earlier'])
  assert.equal(slotsForToday(t, { day: 3, minutes: 900 })[0].end, 1005)
  assert.deepEqual(slotsForToday(t, { day: 6, minutes: 900 }), [])
})

test('one day comes off a repeating slot; the last day takes the slot with it', () => {
  const t = { slots: [{ ...maths, days: [0, 3] }, english], busy: [] }
  const monday = withoutSlotDay(t, 's1', 3)
  assert.deepEqual(monday.slots.map((s) => [s.id, s.days]), [['s1', [0]], ['s2', english.days]])
  assert.deepEqual(withoutSlotDay(monday, 's1', 0).slots.map((s) => s.id), ['s2'])
  assert.deepEqual(withoutSlotDay(t, 'nope', 3).slots, t.slots)
})

test('a new slot starts at the first time that is really free', () => {
  const slot = (id, start, len) => ({ id, subject: 'mathematics', topic: '', start, len, days: [3] })
  const free = (slots, busy = [], day = 3) => formatTime(firstFreeStart({ slots, busy }, day, 45))
  assert.equal(free([]), '16:00')
  // 16:00 to 16:45, then its break.
  assert.equal(free([slot('a', 960, 45)]), '17:00')
  assert.equal(free([slot('a', 960, 45)], [], 4), '16:00')
  // The new slot keeps its own break before the next one.
  assert.equal(free([slot('a', 1015, 45)]), '18:00')
  const chores = { id: 'b', kind: 'chores', start: 990, end: 1080, days: [3] }
  assert.equal(free([], [chores]), '18:00')
  // A full evening: the latest free time earlier in the day.
  assert.equal(free([], [{ ...chores, start: 960, end: 1260 }]), '15:15')
  // A full day: 16:00, and the form says what it runs into.
  assert.equal(free([], [{ ...chores, start: 300, end: 1380 }]), '16:00')
  // Whatever it offers does not clash.
  const t = { slots: [slot('a', 960, 60), slot('c', 1050, 30)], busy: [] }
  assert.deepEqual(clashesFor({ ...slot('n', firstFreeStart(t, 3, 45), 45) }, t), [])
})

test('a new slot takes a subject the week does not have, else the one it has least', () => {
  const t = { slots: [{ ...maths, days: [0, 3] }, { ...english, days: [3] }], busy: [] }
  assert.equal(nextSubjectFor(t, ['english', 'mathematics', 'science']), 'science')
  assert.equal(nextSubjectFor(t, ['mathematics', 'english']), 'english')
  assert.equal(nextSubjectFor(null, ['english', 'mathematics']), 'english')
  assert.equal(nextSubjectFor(t, []), '')
})

test('weakest subject first; one with no scores sits between the weak and the strong', () => {
  assert.deepEqual(weakestFirst(['a', 'b', 'c', 'd', 'e'], { a: 90, c: 30, d: 55 }), ['c', 'd', 'b', 'e', 'a'])
  assert.deepEqual(weakestFirst(['a', 'b']), ['a', 'b'])
  assert.deepEqual(weakestFirst(null), [])
})

test('subject scores are the average of the results read, by id or by name', () => {
  assert.deepEqual(subjectScores([
    { subject: 'mathematics', percentage: 40 }, { subject: 'Mathematics', percentage: 60 },
    { subject: 'english', percentage: 80 }, { subject: 'english' }, { subject: 'nothing real', percentage: 10 },
  ]), { mathematics: 50, english: 80 })
  assert.deepEqual(subjectScores(null), {})
})

let made = 0
const makeId = () => { made += 1; return `m${made}` }
const ids = ['science', 'mathematics', 'english']

test('"Make a week": Monday to Friday, one 45-minute slot a day, subjects in turn', () => {
  for (const time of WEEK_TIMES) {
    const week = makeWeek(null, { when: time.id, subjectIds: ids, makeId })
    assert.equal(week.added, 5)
    assert.deepEqual(week.skipped, [])
    assert.deepEqual(week.timetable.slots.map((s) => s.days), [[0], [1], [2], [3], [4]])
    assert.deepEqual(week.timetable.slots.map((s) => s.subject), ['science', 'mathematics', 'english', 'science', 'mathematics'])
    assert.ok(week.timetable.slots.every((s) => s.len === 45 && s.start === time.from && s.start + s.len <= time.until))
    assert.equal(new Set(week.timetable.slots.map((s) => s.id)).size, 5)
    // What would be saved is a valid timetable, unchanged by the cleaning.
    assert.deepEqual(normalizeTimetable(week.timetable), week.timetable)
  }
})

test('a week never lands on a busy time: later that day, else that day is left out', () => {
  const busy = [
    { id: 'b1', kind: 'chores', start: 960, end: 1000, days: [0] },
    { id: 'b2', kind: 'sport', start: 900, end: 1080, days: [2] },
  ]
  const week = makeWeek({ slots: [], busy }, { when: 'after', subjectIds: ids, makeId })
  assert.equal(week.timetable.slots[0].start, 1005) // 16:45, after the chores
  assert.deepEqual(week.skipped, [2])
  assert.equal(week.added, 4)
  // The day left out does not use up a subject.
  assert.deepEqual(week.timetable.slots.map((s) => s.subject), ['science', 'mathematics', 'english', 'science'])
  for (const s of week.timetable.slots) assert.deepEqual(clashesFor(s, week.timetable), [])
  assert.deepEqual(week.timetable.busy, busy)
})

test('a week adds nothing past the most slots a timetable holds, or with nothing to go on', () => {
  const slots = Array.from({ length: MAX_SLOTS - 1 }, (_, i) => ({ ...maths, id: `x${i}`, days: [6] }))
  const week = makeWeek({ slots, busy: [] }, { when: 'evening', subjectIds: ids, makeId })
  assert.equal(week.timetable.slots.length, MAX_SLOTS)
  assert.deepEqual(week.skipped, [1, 2, 3, 4])
  assert.equal(makeWeek(null, { when: 'midnight', subjectIds: ids }).added, 0)
  assert.equal(makeWeek(null, { when: 'after', subjectIds: [] }).added, 0)
})

console.log(`study-timetable-core: ${passed} tests passed`)
