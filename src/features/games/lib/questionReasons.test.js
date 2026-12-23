/**
 * questionReasons.test.js — every Grade 7 quiz and punctuation question has a
 * reason, and a reason never shows for an answer it does not explain.
 */
import assert from 'node:assert/strict'
import { GAMES_SEED } from '../../../data/gamesSeed.js'
import { FALLBACK_ITEMS } from './punctuationCore.js'
import { punctuationReason, quizReason } from './questionReasons.js'

let checked = 0
for (const game of GAMES_SEED.filter((g) => g.grade === 7 && g.active !== false)) {
  for (const q of game.questions || []) {
    if (game.type === 'timed_quiz') assert.ok(quizReason(game.id, q.question, q.answer), `${game.id}: no reason for "${q.question}"`)
    else if (game.type === 'punctuation') assert.ok(punctuationReason(q.answer), `no reason for "${q.answer}"`)
    else continue
    checked += 1
  }
}
for (const item of FALLBACK_ITEMS) assert.ok(punctuationReason(item.answer), `no reason for "${item.answer}"`)
assert.ok(checked >= 50)

// An admin changed the answer, or the question: no reason rather than a wrong one.
assert.equal(quizReason('math_integers_g7', '6 − 10 = ?', '4'), '')
assert.equal(quizReason('math_integers_g7', '6 − 11 = ?', '−5'), '')
assert.equal(quizReason('some_new_game', '6 − 10 = ?', '−4'), '')
assert.equal(punctuationReason('A new sentence.'), '')

console.log(`questionReasons: ${checked} questions ok`)
