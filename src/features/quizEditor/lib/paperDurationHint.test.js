import assert from 'node:assert/strict'
import { paperDurationHint, OLD_DEFAULT_DURATION } from './paperDurationHint.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const paper = { grade: '7', subject: 'mathematics', durationMinutes: 75 }

test('offers the paper\'s typed time on a quiz still at the old default', () => {
  const hint = paperDurationHint({ paperId: 'p1', duration: 30, paper })
  assert.equal(hint.minutes, 75)
  assert.equal(hint.message, 'This paper is 75 minutes — use that?')
  assert.equal(hint.actionLabel, 'Use 75 minutes')
})

test('uses the time printed on the cover when none was typed', () => {
  const hint = paperDurationHint({
    paperId: 'p1', duration: 30, paper: { grade: '7', subject: 'mathematics', printedSpec: { durationMinutes: 60 } },
  })
  assert.equal(hint.minutes, 60)
})

test('a typed time stored as text or as zero is read the way the Studio reads it', () => {
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: { ...paper, durationMinutes: '45' } }).minutes, 45)
  const cover = { grade: '7', subject: 'mathematics', durationMinutes: 0, printedSpec: { durationMinutes: 60 } }
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: cover }).minutes, 60)
})

test('a quiz with no linked paper gets no hint', () => {
  assert.equal(paperDurationHint({ paperId: null, duration: 30, paper }), null)
  assert.equal(paperDurationHint({ paperId: '', duration: 30, paper }), null)
})

test('a duration somebody already changed is left alone', () => {
  for (const duration of [45, 60, 75, 90, '60']) {
    assert.equal(paperDurationHint({ paperId: 'p1', duration, paper }), null)
  }
})

test('the default counts whether stored as a number or as text', () => {
  assert.equal(OLD_DEFAULT_DURATION, 30)
  assert.ok(paperDurationHint({ paperId: 'p1', duration: '30', paper }))
})

test('no hint when the paper does not state its own time', () => {
  // No typed or printed time and no grade/subject to look an official one up.
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: {} }), null)
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: null }), null)
})

test('no hint when the paper really is 30 minutes', () => {
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: { ...paper, durationMinutes: 30 } }), null)
})

test('a dismissed hint stays away', () => {
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper, dismissed: true }), null)
})

test('the offered time is always one the quiz rule accepts (5–180)', () => {
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: { ...paper, durationMinutes: 400 } }).minutes, 180)
  assert.equal(paperDurationHint({ paperId: 'p1', duration: 30, paper: { ...paper, durationMinutes: 2 } }).minutes, 5)
})

console.log(`\npaperDurationHint: ${passed} passed`)
