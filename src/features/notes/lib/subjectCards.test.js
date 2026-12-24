// Run: npm run test:notes-subject-cards  (also via npm run test:all)
//
// The Notes hub's Pick a subject cards: each subject's colour, the real
// "N/M completed" count, and the download card's line and ring.

import assert from 'node:assert/strict'
import { comingSoonSubjects, offlineMegabytes, offlineSummary, subjectCardTone, subjectCompleted, subjectKeyOf } from './subjectCards.js'
import { getGradeSubjects } from '../../../config/curriculum.js'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

test('the four subjects in the owner\'s picture take its colours', () => {
  assert.equal(subjectCardTone('english').name, 'purple')
  assert.equal(subjectCardTone('mathematics').name, 'blue')
  assert.equal(subjectCardTone('social-studies').name, 'amber')
  assert.equal(subjectCardTone('science').name, 'green')
  assert.match(subjectCardTone('science').tone, /^var\(--lhx-/)
  assert.match(subjectCardTone('science').ink, /^var\(--lhx-/)
})

test('a subject with no colour of its own takes one by its place, never undefined', () => {
  assert.equal(subjectCardTone('cinyanja', 0).name, 'purple')
  assert.equal(subjectCardTone('cinyanja', 1).name, 'blue')
  assert.equal(subjectCardTone('cinyanja', 7).name, 'blue')
  assert.ok(subjectCardTone(undefined, -3).tone)
})

test('completed counts only real notes the learner finished', () => {
  const rows = [
    { id: 'a', downloadable: true },
    { id: 'b', downloadable: true },
    { id: 'c', downloadable: true },
    { id: '__reader-demo__', downloadable: false },
  ]
  const progress = { a: { status: 'completed' }, b: { status: 'in-progress', percent: 90 } }
  assert.deepEqual(subjectCompleted(rows, progress), { done: 1, total: 3, label: '1/3 completed' })
  assert.deepEqual(subjectCompleted(rows, {}), { done: 0, total: 3, label: '0/3 completed' })
})

test('a subject with only the demo row has no completed pill', () => {
  assert.equal(subjectCompleted([{ id: '__reader-demo__', downloadable: false }], {}), null)
  assert.equal(subjectCompleted([], {}), null)
  assert.equal(subjectCompleted(undefined), null)
})

test('the download card counts notes, never a made-up size', () => {
  assert.deepEqual(offlineSummary({ saved: 0, total: 12 }), {
    line: '12 notes · read them without data', fill: 0, busy: false, complete: false,
  })
  assert.equal(offlineSummary({ saved: 0, total: 1 }).line, '1 note · read them without data')
  const some = offlineSummary({ saved: 3, total: 12 })
  assert.equal(some.line, '3 of 12 notes saved on this device')
  assert.equal(some.fill, 0.25)
  const all = offlineSummary({ saved: 12, total: 12 })
  assert.equal(all.line, 'Available offline · all 12 notes')
  assert.equal(all.complete, true)
  assert.equal(all.fill, 1)
  for (const s of [offlineSummary({ saved: 0, total: 12 }), some, all]) assert.doesNotMatch(s.line, /MB|KB/)
})

test('while saving, the line and the ring follow the download', () => {
  const s = offlineSummary({ saved: 0, total: 12, saving: { done: 3, total: 12 } })
  assert.equal(s.line, 'Saving 3 of 12 notes…')
  assert.equal(s.fill, 0.25)
  assert.equal(s.busy, true)
})

test('the line says about how much data the rest will use, and nothing once all is saved', () => {
  assert.equal(offlineSummary({ saved: 0, total: 12, megabytes: 3 }).line, '12 notes · read them without data · about 3 MB')
  assert.equal(offlineSummary({ saved: 3, total: 12, megabytes: 2 }).line, '3 of 12 notes saved on this device · about 2 MB left')
  assert.equal(offlineSummary({ saved: 12, total: 12, megabytes: 2 }).line, 'Available offline · all 12 notes')
  assert.equal(offlineMegabytes(Array.from({ length: 105 }, () => ({ pictures: 4.45 }))), 25)
  assert.equal(offlineMegabytes([{ pictures: 0 }]), 1)
  assert.equal(offlineMegabytes([]), 0)
  assert.equal(offlineMegabytes([{ id: 'no-count' }]), 0)
})

test('the Android app counts only the words it downloads, and does not promise every picture', () => {
  const grade = Array.from({ length: 105 }, () => ({ pictures: 4.45 }))
  assert.equal(offlineMegabytes(grade, { withPictures: false }), 2)
  const all = offlineSummary({ saved: 12, total: 12, picturesInApp: true })
  assert.equal(all.line, 'All 12 notes saved. Some newer pictures still need internet.')
  assert.equal(all.complete, true)
})

test('a run that could not save everything says so', () => {
  const s = offlineSummary({ saved: 7, total: 12, failed: 5, megabytes: 2 })
  assert.equal(s.line, '7 of 12 notes saved. The rest did not save. Check your internet and tap to try again.')
  assert.equal(s.complete, false)
  assert.equal(offlineSummary({ saved: 12, total: 12, failed: 1 }).complete, true)
})

test('subjects with no notes come back in the grade order, to show as coming soon', () => {
  const grade7 = [
    { id: 'english', label: 'English' },
    { id: 'mathematics', label: 'Mathematics' },
    { id: 'science', label: 'Integrated Science' },
    { id: 'social-studies', label: 'Social Studies' },
    { id: 'technology', label: 'Technology Studies' },
    { id: 'expressive-arts', label: 'Expressive Arts' },
    { id: 'home-economics', label: 'Home Economics' },
  ]
  assert.deepEqual(
    comingSoonSubjects(grade7, ['english', 'mathematics', 'social-studies', 'science']),
    [
      { key: 'technology', label: 'Technology Studies' },
      { key: 'expressive-arts', label: 'Expressive Arts' },
      { key: 'home-economics', label: 'Home Economics' },
    ],
  )
  assert.deepEqual(comingSoonSubjects(grade7, grade7.map((s) => s.id)), [])
  assert.deepEqual(comingSoonSubjects(undefined, ['english']), [])
})

test('a note\'s subject keys to its curriculum id, whatever form it is stored in', () => {
  // The seed sets and the importer store the display label; older notes the
  // id; the knowledge base an underscore slug. All must land on one key.
  for (const s of getGradeSubjects(7)) {
    for (const stored of [s.id, s.label, s.label.toUpperCase(), s.id.replace(/-/g, '_'), ` ${s.label} `]) {
      assert.equal(subjectKeyOf(stored), s.id, `${JSON.stringify(stored)} should key to ${s.id}`)
    }
  }
  assert.equal(subjectKeyOf('integrated_science'), 'science')
  // A value the catalogue does not know keeps its own key, never dropped.
  assert.equal(subjectKeyOf('Astronomy'), 'astronomy')
  assert.equal(subjectKeyOf(''), 'other')
  assert.equal(subjectKeyOf(undefined), 'other')
})

test('a subject whose notes are stored under its label is never also "coming soon"', () => {
  // The duplicate the owner found on 2026-12-21: real notes tagged with the
  // label, and an empty card for the same subject under its id.
  const grade7 = getGradeSubjects(7)
  const soon = comingSoonSubjects(grade7, grade7.slice(0, 4).map((s) => s.label))
  assert.deepEqual(soon.map((s) => s.key), grade7.slice(4).map((s) => s.id))
})

console.log(`\nsubjectCards: ${pass} passed${process.exitCode ? ' (with failures)' : ''}`)
