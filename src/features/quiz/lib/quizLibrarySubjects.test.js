/**
 * The learner quiz library gives every subject the quiz editor offers a tile,
 * so no published quiz is dropped from the grid for want of one.
 *
 * Run: node src/features/quiz/lib/quizLibrarySubjects.test.js
 */
import assert from 'node:assert/strict'
import { PAPER_SUBJECTS } from '../../../config/curriculum.js'
import { buildLibrarySubjects, SUBJECT_PRESENTATION, FALLBACK_PRESENTATION } from './quizLibrarySubjects.js'
import { createQuizAssignment } from '../../../utils/quizClassification.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

test('every subject the quiz editor offers has a library tile', () => {
  const tiles = new Set(buildLibrarySubjects(PAPER_SUBJECTS).map((s) => s.id))
  for (const s of PAPER_SUBJECTS) {
    assert.ok(tiles.has(s.label), `"${s.label}" has no tile, so its quizzes would never show`)
  }
})

test('Creative and Technology Studies has its own tile', () => {
  const cts = PAPER_SUBJECTS.find((s) => s.id === 'creative-technology-studies')
  assert.ok(cts, 'expected creative-technology-studies in PAPER_SUBJECTS')
  assert.ok(SUBJECT_PRESENTATION[cts.id], 'expected its own presentation, not the fallback')
})

test('a subject with no presentation falls back instead of being dropped', () => {
  const [tile] = buildLibrarySubjects([{ id: 'new-subject', label: 'New Subject' }])
  assert.equal(tile.id, 'New Subject')
  assert.equal(tile.slug, 'new-subject')
  assert.equal(tile.mascot, FALLBACK_PRESENTATION.mascot)
})

test('a tile filters on the catalogue label, keeping its own slug', () => {
  const [tile] = buildLibrarySubjects([{ id: 'social-studies', label: 'Social Studies' }])
  assert.equal(tile.id, 'Social Studies')
  assert.equal(tile.slug, 'social')
})

test('publishing from Create quiz puts a short quiz in the practice library', () => {
  const patch = createQuizAssignment({ publish: true, questionCount: 10 })
  assert.equal(patch.quizType, 'practice')
  assert.equal(patch.examOnly, false)
})

test('publishing a 50-question quiz from Create quiz makes it exam-only', () => {
  const patch = createQuizAssignment({ publish: true, questionCount: 50 })
  assert.equal(patch.quizType, null)
  assert.equal(patch.examOnly, true)
})

test('a draft or a submission from Create quiz carries no classification', () => {
  assert.deepEqual(createQuizAssignment({ publish: false, questionCount: 10 }), {})
})

console.log(`\n${passed} passed`)
