/**
 * Tests for src/features/notes/lib/notePreview.js — the free preview of a
 * note: how many sections a learner who has not paid may read.
 */
import assert from 'node:assert/strict'
import { FREE_NOTE_SECTIONS, resolveNotePreview, withinPreview } from '../src/features/notes/lib/notePreview.js'
import { assignRevealSteps } from '../src/features/notes/reader/readerCore.js'
import { FEATURE_GATES } from '../src/services/entitlements/gates.js'

let n = 0
const test = (name, fn) => { fn(); n += 1; console.log(`  ✓ ${name}`) }

test('a long note locks after the free sections and counts what is behind the wall', () => {
  const r = resolveNotePreview(FREE_NOTE_SECTIONS + 3, false)
  assert.deepEqual(r, { limit: FREE_NOTE_SECTIONS, locked: true, lockedSections: 3 })
})

test('a paying (unlocked) account is never limited', () => {
  assert.deepEqual(resolveNotePreview(9, true), { limit: null, locked: false, lockedSections: 0 })
})

test('a note that fits inside the preview shows no lock', () => {
  for (const total of [0, 1, FREE_NOTE_SECTIONS]) {
    assert.equal(resolveNotePreview(total, false).locked, false, `total=${total}`)
  }
})

test('garbage input fails open to "no lock", never to a wall on nothing', () => {
  assert.equal(resolveNotePreview(undefined, false).locked, false)
  assert.equal(resolveNotePreview(NaN, false).locked, false)
})

test('the preview ends on a section boundary: step N means N headings', () => {
  const blocks = [
    { type: 'paragraph', text: 'intro' },
    { type: 'heading', level: 2, text: 'one' }, { type: 'paragraph', text: 'a' },
    { type: 'heading', level: 2, text: 'two' }, { type: 'paragraph', text: 'b' },
    { type: 'heading', level: 2, text: 'three' }, { type: 'paragraph', text: 'c' },
  ]
  const { steps, maxStep } = assignRevealSteps(blocks)
  const entries = blocks.map((block, i) => ({ block, step: steps[i] }))
  const kept = withinPreview(entries, FREE_NOTE_SECTIONS).map((e) => e.block.text)
  assert.deepEqual(kept, ['intro', 'one', 'a', 'two', 'b'])
  assert.equal(resolveNotePreview(maxStep, false).lockedSections, 1)
  assert.equal(withinPreview(entries, null).length, entries.length)
})

test('NOTES_CONTINUE is a registered inline gate with no quota', () => {
  const g = FEATURE_GATES.NOTES_CONTINUE
  assert.ok(g, 'gate must be registered')
  assert.equal(g.surface, 'note-inline')
  assert.equal(g.quota, undefined)
})

console.log(`\n${n} passed`)
