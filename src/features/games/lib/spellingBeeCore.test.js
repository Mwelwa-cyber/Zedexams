/**
 * Spelling Bee challenge — the client helpers, and the ONE rule the client
 * shares with the server: how a typed answer is tidied before it is marked.
 * If the two drifted, the play screen would say "right" to a word the
 * server marks wrong.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  normaliseAnswer, isRight, tidyCode, formatBeeTime, initials, screenFor,
  groupChallenges, resultHeadline, finishedLine, reasonText, splitSentence,
  BEE_GRADE, beeOpenForGrade,
} from './spellingBeeCore.js'
import { SPELLING_GRADE } from '../../../data/spellingBank.js'

const require = createRequire(import.meta.url)
const server = require('../../../../functions/spellingBee/spellingBeeCore.js')
const { BEE_WORDS_GRADE } = require('../../../../functions/spellingBee/beeWords.js')

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (err) {
    console.error(`  ✗   ${name}\n      ${err.message}`)
    process.exitCode = 1
  }
}

test('normaliseAnswer matches the server for every shape', () => {
  for (const raw of ['February', ' necessary ', 'Gov-ern-ment', 'RECEIVE', '', null, 'abc123', 'x'.repeat(60)]) {
    assert.equal(normaliseAnswer(raw), server.normaliseAnswer(raw), String(raw))
  }
})

test('isRight: case-insensitive, empty is wrong', () => {
  assert.equal(isRight('February', 'february'), true)
  assert.equal(isRight('necessary', 'neccessary'), false)
  assert.equal(isRight('necessary', ''), false)
})

test('tidyCode keeps 5 upper-case letters and numbers', () => {
  assert.equal(tidyCode(' kd-48 2x'), 'KD482')
  assert.equal(tidyCode('ab'), 'AB')
})

test('formatBeeTime: Lusaka clock, 24-hour', () => {
  // 16:00 UTC = 18:00 in Lusaka (UTC+2).
  assert.equal(formatBeeTime(Date.UTC(2026, 11, 19, 16, 0)), 'Sat 19 Dec, 18:00')
  assert.equal(formatBeeTime(Date.UTC(2026, 11, 20, 22, 5)), 'Mon 21 Dec, 00:05')
  assert.equal(formatBeeTime(0), '')
})

test('initials', () => {
  assert.equal(initials('Swift Kudu'), 'SK')
  assert.equal(initials('Swift Kudu 2'), 'SK')
  assert.equal(initials(''), '?')
})

const open = { state: 'open', iPlayed: false, sentByMe: false }
test('screenFor and groupChallenges sort every state', () => {
  assert.equal(screenFor(open), 'invite')
  assert.equal(screenFor({ ...open, sentByMe: true }), 'myTurn')
  assert.equal(screenFor({ ...open, iPlayed: true }), 'waiting')
  assert.equal(screenFor({ state: 'done', result: { outcome: 'won' } }), 'result')
  assert.equal(screenFor({ state: 'closed' }), 'closed')
  assert.equal(screenFor(null), 'missing')
  const g = groupChallenges([
    open, { ...open, sentByMe: true }, { ...open, iPlayed: true },
    { state: 'done', result: {} }, { state: 'closed', iPlayed: true }, { state: 'closed', iPlayed: false },
  ])
  assert.deepEqual([g.invites.length, g.myTurn.length, g.waiting.length, g.finished.length], [1, 1, 1, 2])
})

test('result lines', () => {
  assert.equal(resultHeadline({ outcome: 'won' }), 'You won the bee!')
  assert.equal(resultHeadline({ outcome: 'draw' }), 'It’s a draw!')
  assert.equal(finishedLine({ theirName: 'Swift Kudu', result: { outcome: 'lost', myCorrect: 6, theirCorrect: 8 } }), 'Swift Kudu won, 8 to 6')
  assert.equal(finishedLine({ theirName: 'Swift Kudu' }), 'Swift Kudu did not play this one')
})

test('every refusal the server can send has words', () => {
  for (const reason of ['bad_code', 'not_found', 'own_code', 'unavailable', 'other_grade', 'too_many_today',
    'already_open', 'nobody_free', 'guardian_off', 'grade_not_open', 'not_learner', 'no_grade', 'closed', 'expired']) {
    assert.notEqual(reasonText(reason), reasonText('???'), reason)
  }
})

test('splitSentence finds the gap', () => {
  assert.deepEqual(splitSentence('We marked it on the ___.'), { before: 'We marked it on the ', after: '.', hasGap: true })
  assert.equal(splitSentence('no gap').hasGap, false)
})

test('the hub entry shows only in the grade the bank serves, and all three copies agree', () => {
  assert.equal(BEE_GRADE, SPELLING_GRADE)
  assert.equal(BEE_GRADE, BEE_WORDS_GRADE)
  assert.equal(beeOpenForGrade(7), true)
  assert.equal(beeOpenForGrade('7'), true)
  assert.equal(beeOpenForGrade(6), false)
  assert.equal(beeOpenForGrade(null), false)
})

console.log(`spellingBeeCore (client): ${passed} passed`)
