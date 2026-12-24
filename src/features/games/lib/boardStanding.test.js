/** Run by: npm run test:board-standing (plain node). */
import assert from 'node:assert/strict'
import { STANDING, boardStanding, savedScoreLine, unsavedScoreLine, scoreRefused, whyNotOnBoard } from './boardStanding.js'

const learner = (extra = {}) => ({ role: 'learner', isMinor: true, grade: 7, ...extra })
const consent = (consentStatus, effective) => ({ guardian: { consentStatus, ...(effective ? { effective } : {}) } })

const cases = [
  ['no profile yet', null, STANDING.UNKNOWN],
  ['no role', { grade: 7 }, STANDING.UNKNOWN],
  ['admin', { role: 'admin' }, STANDING.STAFF],
  ['approved', learner(consent('granted')), STANDING.SHOWN],
  ['before consent existed', learner(), STANDING.SHOWN],
  ['an adult', learner({ isMinor: false }), STANDING.SHOWN],
  ['pending', learner(consent('pending')), STANDING.PENDING],
  ['expired', learner(consent('expired')), STANDING.PENDING],
  ['approved by a linked guardian', learner(consent('pending', { approved: true })), STANDING.SHOWN],
  ['the rules mirror says no', learner(consent('granted', { approved: false })), STANDING.PENDING],
  ['guardian turned it off', learner(consent('granted', { approved: true, permissions: { leaderboard: false } })), STANDING.GUARDIAN_OFF],
  ['denied', learner(consent('denied')), STANDING.UNKNOWN],
  ['hidden', learner({ learnerSettings: { privacy: { profileVisibility: 'private' } } }), STANDING.HIDDEN],
]
for (const [name, profile, want] of cases) assert.equal(boardStanding(profile), want, name)

// Only a learner who really is added is told so.
for (const standing of Object.values(STANDING)) {
  const { text } = savedScoreLine(standing)
  assert.equal(/Added to/.test(text), standing === STANDING.SHOWN, standing)
  // A skipped round is never added later, so nothing may promise it.
  assert.doesNotMatch(text, /this score will|will appear|will show/i)
}
assert.equal(whyNotOnBoard(STANDING.SHOWN), null)
assert.equal(savedScoreLine(STANDING.PENDING).link.to, '/settings/guardian')

// A score the rules refused is not a connection fault.
assert.match(unsavedScoreLine(STANDING.PENDING, 'permission-denied'), /parent or guardian/)
assert.match(unsavedScoreLine(STANDING.SHOWN, 'permission-denied'), /connection/)
assert.match(unsavedScoreLine(STANDING.PENDING, 'unavailable'), /connection/)

assert.equal(scoreRefused({ ok: false, reason: 'permission-denied' }), true)
assert.equal(scoreRefused({ ok: false, reason: 'unavailable' }), false)
assert.equal(scoreRefused({ ok: true }), false)
assert.equal(scoreRefused(null), false)

console.log(`boardStanding: ${cases.length} accounts ok`)
