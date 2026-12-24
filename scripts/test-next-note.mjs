// "Up next" at the end of a note — which note follows which.
// Run: node scripts/test-next-note.mjs   (npm run test:next-note)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  nextSubjectNote, orderSubjectNotes, nextNoteInOrder, subjectIdOf,
} from '../src/features/learnerHome/lib/subjectProgressCore.js'

let checks = 0
const check = (name, fn) => { fn(); checks += 1; console.log(`  ok  ${name}`) }

// The shipped Grade 7 seed, as the published notes it becomes.
const raw = JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8'))
const seed = Array.isArray(raw) ? raw : (raw.notes || Object.values(raw)[0])
const published = seed.map((n) => ({
  id: n.seedKey || n.title, title: n.title, subject: n.subject, grade: '7', noteFormat: 'study', term: '',
}))
const notesOf = (subject) => published.filter((n) => n.subject === subject)
const idOf = (subject, title) => notesOf(subject).find((n) => n.title === title).id
const next = (subject, title, completed = []) => nextSubjectNote({
  subjectId: subjectIdOf(subject), grade: 7, notes: notesOf(subject),
  currentId: idOf(subject, title), completedIds: new Set(completed),
})

check('a stored label and a stored id both resolve to the curriculum id', () => {
  assert.equal(subjectIdOf('Integrated Science'), 'science')
  assert.equal(subjectIdOf('science'), 'science')
  assert.equal(subjectIdOf('Social Studies'), 'social-studies')
  assert.equal(subjectIdOf('Underwater Basketry'), null)
  assert.equal(subjectIdOf(''), null)
})

check('Science follows the term plan across the year, one note per row', () => {
  const ordered = orderSubjectNotes({ subjectId: 'science', grade: 7, notes: notesOf('Integrated Science') })
  assert.equal(ordered.length, 16)
  assert.deepEqual(ordered.map((n) => n.term), [1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3])
  assert.equal(ordered[0].title, '1.1 The Digestive System')
  assert.equal(ordered[15].title, '5.6 Mining')
  assert.equal(new Set(ordered.map((n) => n.id)).size, 16)
})

check('a numbered note is followed by the next number, across a term boundary', () => {
  assert.equal(next('Integrated Science', '4.1 The Flower').title, '4.2 Pollination and Fertilisation')
  assert.equal(next('Integrated Science', '3.2 Water Supply Systems').title, '4.1 The Flower')
})

check('Social Studies is one row per note across the year, in the book\'s order', () => {
  // Five of its headings share no words with their notes, so twelve notes had
  // no row; config/gradeTermPlan's SUBTOPIC_PARTS now says which is which.
  const ordered = orderSubjectNotes({ subjectId: 'social-studies', grade: 7, notes: notesOf('Social Studies') })
  assert.equal(ordered.length, notesOf('Social Studies').length)
  assert.deepEqual(ordered.map((n) => n.title), [...ordered].map((n) => n.title).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })))
})

check('a Social Studies note is followed by the next number', () => {
  assert.equal(next('Social Studies', '4.1 Family Ties').title, '4.2 Parents and Children')
  assert.equal(next('Social Studies', '1.1 What is Democracy?').title, '1.2 How Government Works')
  assert.equal(next('Social Studies', '4.2 Parents and Children').title, '5.1 The Prairies')
})

check('10 sorts after 9, not after 1', () => {
  const notes = ['1.10 Ten', '1.2 Two', '1.9 Nine'].map((title) => ({ id: title, title, noteFormat: 'study' }))
  const after = (id) => nextSubjectNote({ subjectId: 'science', grade: 7, notes, currentId: id })?.title
  assert.equal(after('1.2 Two'), '1.9 Nine')
  assert.equal(after('1.9 Nine'), '1.10 Ten')
})

check('a finished note is skipped; the last unread has no next', () => {
  const skip = idOf('Integrated Science', '4.2 Pollination and Fertilisation')
  assert.equal(next('Integrated Science', '4.1 The Flower', [skip]).title, '4.3 Fruits and Seeds')
  assert.equal(next('Integrated Science', '5.6 Mining'), null)
})

check('it never wraps back to an earlier unread note', () => {
  assert.equal(next('Integrated Science', '5.6 Mining', []), null)
})

check('a note with no number follows the term plan', () => {
  assert.equal(next('Mathematics', 'Addition of Fractions').title, 'Subtraction of Fractions')
})

check('a note in neither order gets no suggestion', () => {
  assert.equal(next('Integrated Science', 'How to Study & Exam Tips'), null)
})

check('an unknown current note, an empty list and a slide lesson give null', () => {
  assert.equal(nextSubjectNote({ subjectId: 'science', grade: 7, notes: notesOf('Integrated Science'), currentId: 'nope' }), null)
  assert.equal(nextSubjectNote({ subjectId: 'science', grade: 7, notes: [], currentId: 'x' }), null)
  const slides = [{ id: 'a', title: '1.1 A', noteFormat: 'study' }, { id: 'b', title: '1.2 B', slides: [{}] }]
  assert.equal(nextSubjectNote({ subjectId: 'science', grade: 7, notes: slides, currentId: 'a' }), null)
})

check('nextNoteInOrder accepts an array of finished ids', () => {
  const ordered = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.equal(nextNoteInOrder({ ordered, currentId: 'a', completedIds: ['b'] }).id, 'c')
})

console.log(`\ntest-next-note: ${checks} checks passed`)
