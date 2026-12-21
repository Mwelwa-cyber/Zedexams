// Where the upgrade pop-up after a win may open, and what it says.
// Run: npm run test:win-upgrade-core
import assert from 'node:assert/strict'
import { WIN } from '../../../shared/utils/learnerWins.js'
import { SUPPRESSION } from '../../../services/entitlements/interruptionBudget.js'
import { MOMENT_OF_WIN_EVENTS, resolveGateCopy } from '../../../services/entitlements/gates.js'
import {
  WIN_LIFETIME_MS, WIN_SETTLE_MS, isCalmAfterWin, refusalMayPass, winHasPassed, winIsSettled, winUpgradeCopy,
} from './winUpgradeCore.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

test('opens on the front page of each learner tab', () => {
  for (const path of ['/dashboard', '/papers', '/notes', '/games', '/progress', '/notes/']) {
    assert.equal(isCalmAfterWin(path, '/quiz/a'), true, path)
  }
})

test('never on results, a run, a reader, a game or anywhere outside the tabs', () => {
  for (const path of [
    '/results/r1', '/exam-results/e1', '/quiz/a', '/quizzes', '/take-quiz', '/daily', '/papers/p1',
    '/papers/p1/quiz', '/topics/7/maths/fractions', '/notes/n1', '/games/play/g1', '/games/duel/live',
    '/games/bee/c1/play', '/my-subscription', '/setup', '/teacher', '/admin', '/', '', null,
  ]) {
    assert.equal(isCalmAfterWin(path, null), false, String(path))
  }
})

test('never on the page the win was earned on', () => {
  assert.equal(isCalmAfterWin('/dashboard', '/dashboard'), false)
  assert.equal(isCalmAfterWin('/dashboard/', '/dashboard'), false)
  assert.equal(isCalmAfterWin('/notes', '/dashboard'), true)
})

test('waits for the toast, and forgets an old win', () => {
  const win = { event: WIN.QUIZ, at: 1000 }
  assert.equal(winIsSettled(win, 1000 + WIN_SETTLE_MS - 1), false)
  assert.equal(winIsSettled(win, 1000 + WIN_SETTLE_MS), true)
  assert.equal(winHasPassed(win, 1000 + WIN_LIFETIME_MS), false)
  assert.equal(winHasPassed(win, 1000 + WIN_LIFETIME_MS + 1), true)
  assert.equal(winHasPassed(null, 0), true)
})

test('only a refusal that ends in seconds is worth waiting out', () => {
  const waits = Object.values(SUPPRESSION).filter(refusalMayPass)
  assert.deepEqual(waits.sort(), [SUPPRESSION.APP_OPEN_QUIET, SUPPRESSION.BLOCKED_CONTEXT].sort())
})

test('every win may open the full-screen modal', () => {
  for (const event of Object.values(WIN)) assert.ok(MOMENT_OF_WIN_EVENTS.includes(event), event)
})

test('names the win', () => {
  assert.equal(winUpgradeCopy({ event: WIN.QUIZ, streak: 1 }).title, 'You finished a quiz!')
  assert.equal(winUpgradeCopy({ event: WIN.STREAK, streak: 5 }).title, '5 days in a row!')
})

test('sells what is paid: no past papers, no price', () => {
  const sheet = resolveGateCopy('AFTER_WIN')
  for (const under18 of [true, false]) {
    const copy = winUpgradeCopy({ event: WIN.QUIZ }, { under18 })
    const words = [copy.title, copy.body, copy.cta, sheet.title, sheet.body].join(' ')
    assert.doesNotMatch(words, /paper/i)
    assert.doesNotMatch(words, /\bK\s?\d/)
    assert.match(copy.body, /study note/)
    assert.match(copy.body, /listen/)
    assert.equal(/parent or guardian/.test(copy.body), under18)
  }
})

console.log(`win upgrade core: ${passed} checks passed`)
