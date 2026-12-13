/**
 * Plain-node tests for the studio guide's "seen" rules.
 * Run: npm run test:studio-guide
 */
import assert from 'node:assert/strict'
import {
  STUDIO_GUIDE_KEY_PREFIX,
  STUDIO_GUIDE_SEEN,
  hasSeenStudioGuide,
  markStudioGuideSeen,
  shouldAutoOpenStudioGuide,
  studioGuideKey,
} from './studioGuideCore.js'

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  }
}

function throwingStorage() {
  return {
    getItem() { throw new Error('SecurityError: localStorage is disabled') },
    setItem() { throw new Error('QuotaExceededError') },
  }
}

let passed = 0
function check(name, fn) {
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

check('each studio has its own key', () => {
  assert.equal(studioGuideKey('lesson_plan'), `${STUDIO_GUIDE_KEY_PREFIX}lesson_plan`)
  assert.notEqual(studioGuideKey('lesson_plan'), studioGuideKey('assessment'))
})

check('a missing studio id has no key and never auto-opens', () => {
  assert.equal(studioGuideKey(''), '')
  assert.equal(studioGuideKey(null), '')
  assert.equal(hasSeenStudioGuide(fakeStorage(), ''), true)
  assert.equal(markStudioGuideSeen(fakeStorage(), ''), false)
})

check('a fresh device has not seen the guide', () => {
  assert.equal(hasSeenStudioGuide(fakeStorage(), 'lesson_plan'), false)
})

check('marking seen is remembered, for that studio only', () => {
  const storage = fakeStorage()
  assert.equal(markStudioGuideSeen(storage, 'lesson_plan'), true)
  assert.equal(hasSeenStudioGuide(storage, 'lesson_plan'), true)
  assert.equal(hasSeenStudioGuide(storage, 'assessment'), false)
  assert.deepEqual(storage.dump(), { [studioGuideKey('lesson_plan')]: STUDIO_GUIDE_SEEN })
})

check('unreadable storage counts as seen, so the guide cannot reopen on every visit', () => {
  assert.equal(hasSeenStudioGuide(throwingStorage(), 'lesson_plan'), true)
  assert.equal(markStudioGuideSeen(throwingStorage(), 'lesson_plan'), false)
})

check('auto-opens only on an unseen, unblocked visit', () => {
  assert.equal(shouldAutoOpenStudioGuide({ seen: false }), true)
  assert.equal(shouldAutoOpenStudioGuide({ seen: true }), false)
  assert.equal(shouldAutoOpenStudioGuide({ seen: false, blocked: true }), false)
  // Unknown is not "unseen": only an explicit false opens the guide.
  assert.equal(shouldAutoOpenStudioGuide({}), false)
  assert.equal(shouldAutoOpenStudioGuide(), false)
})

console.log(`\nstudioGuideCore: ${passed} checks passed`)
