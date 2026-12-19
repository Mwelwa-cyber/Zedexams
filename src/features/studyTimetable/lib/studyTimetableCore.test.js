import assert from 'node:assert/strict'
import {
  formatTime, normalizeSlot, normalizeBusy, normalizeTimetable, toStoredTimetable, newId,
  clashesFor, clashText, dayRows, studySlotsOn, weekRangeLabel, withSlot, withoutSlot,
  withBusy, withoutBusy, daysLabel, busyName, MAX_SLOTS,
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

console.log(`study-timetable-core: ${passed} tests passed`)
