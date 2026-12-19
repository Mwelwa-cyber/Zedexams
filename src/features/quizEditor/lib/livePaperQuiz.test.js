/**
 * Regression test for the "past paper quiz goes offline after an edit" outage.
 *
 * A quiz published from the Past Paper Studio was live (`isPublished: true`)
 * but still labelled `status: 'draft'`. The Quiz Editor trusted the label,
 * kept autosave on, and autosave wrote `isPublished: false`: the paper stayed
 * up, its quiz answered "Quiz not available". Eleven Grade 7 quizzes carried
 * that label on 2026-12-18, two of them already offline.
 *
 * Run: node src/features/quizEditor/lib/livePaperQuiz.test.js
 */
import assert from 'node:assert/strict'
import {
  editorStatusOf,
  linkedPaperIdOf,
  offlineWarning,
  wouldTakePaperQuizOffline,
} from './livePaperQuiz.js'

let passed = 0
function t(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

console.log('livePaperQuiz')

// ── editorStatusOf ────────────────────────────────────────────────────────

t('a live quiz still labelled draft opens as published (the outage)', () => {
  // The exact shape the Studio left behind: live for learners, labelled draft.
  assert.equal(editorStatusOf({ status: 'draft', isPublished: true }), 'published')
})

t('a live quiz opens as published whatever the stale label says', () => {
  assert.equal(editorStatusOf({ status: 'pending', isPublished: true }), 'published')
  assert.equal(editorStatusOf({ status: 'rejected', isPublished: true }), 'published')
  assert.equal(editorStatusOf({ isPublished: true }), 'published')
  assert.equal(editorStatusOf({ status: 'published', isPublished: true }), 'published')
})

t('a quiz that is not live keeps its stored status', () => {
  assert.equal(editorStatusOf({ status: 'draft', isPublished: false }), 'draft')
  assert.equal(editorStatusOf({ status: 'pending', isPublished: false }), 'pending')
  assert.equal(editorStatusOf({ status: 'pending' }), 'pending')
  // Unchanged from before this fix: the stored label is still read as-is for
  // a quiz that is not live.
  assert.equal(editorStatusOf({ status: 'published', isPublished: false }), 'published')
})

t('no status and not live is a draft; a missing quiz is a draft', () => {
  assert.equal(editorStatusOf({}), 'draft')
  assert.equal(editorStatusOf({ isPublished: false }), 'draft')
  assert.equal(editorStatusOf(null), 'draft')
  assert.equal(editorStatusOf(undefined), 'draft')
})

t('only a real true counts as live', () => {
  // The Firestore rules compare with `== true`; a string would not open the
  // quiz for a learner, so it must not promote the label either.
  assert.equal(editorStatusOf({ status: 'draft', isPublished: 'true' }), 'draft')
})

// ── linkedPaperIdOf ───────────────────────────────────────────────────────

t('reads the paper link from either field, Studio field first', () => {
  assert.equal(linkedPaperIdOf({ linkedPaperId: 'p1' }), 'p1')
  assert.equal(linkedPaperIdOf({ sourcePastPaperId: 'p2' }), 'p2')
  assert.equal(linkedPaperIdOf({ linkedPaperId: 'p1', sourcePastPaperId: 'p2' }), 'p1')
  assert.equal(linkedPaperIdOf({ linkedPaperId: '  p1  ' }), 'p1')
})

t('an empty or missing link is no link', () => {
  assert.equal(linkedPaperIdOf({ linkedPaperId: null }), null)
  assert.equal(linkedPaperIdOf({ linkedPaperId: '   ' }), null)
  assert.equal(linkedPaperIdOf({ linkedPaperId: 42 }), null)
  assert.equal(linkedPaperIdOf({}), null)
  assert.equal(linkedPaperIdOf(null), null)
})

// ── wouldTakePaperQuizOffline ─────────────────────────────────────────────

const paperQuiz = { linkedPaperId: 'p1' }

t('saving a live paper quiz as a draft is held for confirmation', () => {
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'draft', quiz: paperQuiz }), true)
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'pending', quiz: paperQuiz }), true)
  assert.equal(
    wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'draft', quiz: { sourcePastPaperId: 'p9' } }),
    true,
  )
})

t('updating a live paper quiz in place is never held', () => {
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'published', quiz: paperQuiz }), false)
})

t('a paper quiz that is not live saves without a question', () => {
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'draft', nextStatus: 'draft', quiz: paperQuiz }), false)
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'pending', nextStatus: 'draft', quiz: paperQuiz }), false)
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'draft', nextStatus: 'published', quiz: paperQuiz }), false)
})

t('an ordinary practice quiz is never held, live or not', () => {
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'draft', quiz: {} }), false)
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'draft', quiz: { linkedPaperId: null } }), false)
  assert.equal(wouldTakePaperQuizOffline({ quizStatus: 'published', nextStatus: 'draft' }), false)
  assert.equal(wouldTakePaperQuizOffline(), false)
})

// ── offlineWarning ────────────────────────────────────────────────────────

t('the warning says the paper stays up and names the safe way out', () => {
  for (const action of ['draft', 'pending', 'unpublish']) {
    const copy = offlineWarning(action)
    assert.match(copy.message, /paper stays visible/i)
    assert.match(copy.message, /Quiz not available/)
    assert.match(copy.message, /cancel and/)
    assert.ok(copy.title && copy.confirmLabel && copy.cancelLabel)
    // The confirm button must name the consequence, not just "OK".
    assert.match(copy.confirmLabel, /offline/i)
  }
  assert.match(offlineWarning('draft').message, /^Saving it as a draft/)
  assert.match(offlineWarning('draft').message, /use Update instead/)
  assert.match(offlineWarning('pending').message, /^Submitting it for review/)
  assert.match(offlineWarning('pending').message, /use Update instead/)
  // Unpublish has a different safe route: hide paper and quiz together.
  assert.match(offlineWarning('unpublish').message, /^Unpublishing it/)
  assert.match(offlineWarning('unpublish').message, /Past Paper Studio/)
})

console.log(`\n${passed} passed`)
