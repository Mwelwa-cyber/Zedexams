import assert from 'node:assert/strict'
import { phoneReminderList, phoneReminderSignature, MAX_PHONE_REMINDERS } from './phoneReminders.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

const maths = { id: 's1', subject: 'mathematics', topic: 'Unit 1: Fractions', start: 960, len: 45, days: [0, 2] }
const english = { id: 's2', subject: 'english', topic: '', start: 1020, len: 45, days: [0] }
const labels = { mathematics: 'Mathematics', english: 'English' }
const labelOf = (id) => labels[id]

test('one phone reminder per slot per day, in day and time order', () => {
  const list = phoneReminderList({ slots: [english, maths], busy: [] }, labelOf)
  assert.deepEqual(list.map((r) => r.key), ['s1:0', 's2:0', 's1:2'])
  assert.deepEqual(list[0], {
    key: 's1:0',
    weekday: 0,
    minute: 960,
    title: 'ZedExams',
    text: 'Time to study Mathematics: Unit 1: Fractions, 16:00 to 16:45',
    path: '/subjects/mathematics',
  })
  assert.equal(list[1].text, 'Time to study English, 17:00 to 17:45')
})

test('busy times never ring, and a broken slot is left out', () => {
  const t = { slots: [maths, { id: 'bad', subject: 'x', start: 2000, len: 30, days: [1] }], busy: [{ id: 'b1', kind: 'sport', start: 900, end: 960, days: [0] }] }
  assert.deepEqual(phoneReminderList(t, labelOf).map((r) => r.key), ['s1:0', 's1:2'])
})

test('an empty or missing timetable gives no reminders', () => {
  assert.deepEqual(phoneReminderList(null), [])
  assert.deepEqual(phoneReminderList({ slots: [], busy: [] }), [])
})

test('a subject with no label is named by its id', () => {
  assert.equal(phoneReminderList({ slots: [english] }, () => undefined)[0].text, 'Time to study english, 17:00 to 17:45')
})

test('the list never passes the phone limit', () => {
  const slots = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, subject: 'english', start: i * 30, len: 15, days: [0, 1, 2, 3, 4, 5, 6] }))
  const list = phoneReminderList({ slots }, labelOf)
  assert.equal(list.length, MAX_PHONE_REMINDERS)
})

test('the signature changes when a time or text changes, not otherwise', () => {
  const a = phoneReminderList({ slots: [maths] }, labelOf)
  const b = phoneReminderList({ slots: [maths] }, labelOf)
  const c = phoneReminderList({ slots: [{ ...maths, start: 975 }] }, labelOf)
  assert.equal(phoneReminderSignature(a), phoneReminderSignature(b))
  assert.notEqual(phoneReminderSignature(a), phoneReminderSignature(c))
  assert.equal(phoneReminderSignature(null), '')
})

test('a slot with a topic page sends it beside the plain subject page', () => {
  const topic = '/study-topic?subject=mathematics&topic=fractions'
  const linkOf = (slot) => (slot.topic ? topic : `/subjects/${slot.subject}`)
  const list = phoneReminderList({ slots: [english, maths] }, labelOf, linkOf)
  assert.deepEqual(list.map((r) => [r.path, r.link]), [
    ['/subjects/mathematics', topic], ['/subjects/english', undefined], ['/subjects/mathematics', topic],
  ])
  assert.notEqual(phoneReminderSignature(list), phoneReminderSignature(phoneReminderList({ slots: [english, maths] }, labelOf)))
})

console.log(`study-timetable-phone-reminders: ${passed} tests passed`)
