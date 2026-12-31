// Run: node src/features/adminAiCosts/lib/limitCore.test.js
import assert from 'node:assert/strict'
import { automaticWords, changeQuestion, isBigJump, nextStart, setWhen, typedProblem, typedUsd, usd } from './limitCore.js'

const automatic = { setUsd: null, automaticUsd: 25, automaticShare: 0.3, minUsd: 10, maxUsd: 300, bigJump: 2 }
const typed = { ...automatic, setUsd: 35 }

// What was typed is taken as it is or not at all.
for (const [text, n] of [['35', 35], [' $35 ', 35], ['035', 35], ['', null], ['35.50', null], ['3,5', null], ['1,000', null], ['-35', null], ['35 dollars', null], ['3e2', null], [null, null]]) {
  assert.equal(typedUsd(text), n, `${text}`)
}
assert.match(typedProblem('', automatic), /Type the new limit/)
assert.match(typedProblem('  ', automatic), /Type the new limit/)
assert.match(typedProblem('35.5', automatic), /whole number/)
assert.match(typedProblem('0', automatic), /lowest limit is \$10/)
assert.match(typedProblem('350', automatic), /highest limit is \$300.*extra zero/)
assert.match(typedProblem('35', typed), /already \$35/)
assert.equal(typedProblem('35', automatic), '')
assert.equal(typedProblem('25', automatic), '', 'the automatic amount can be made fixed')

assert.equal(isBigJump(25, 50, automatic), false)
assert.equal(isBigJump(25, 51, automatic), true)

assert.equal(usd(35), '$35')
assert.equal(usd(27.4), '$27.40')
assert.equal(nextStart('2026-12'), '1 January, 02:00')
assert.equal(nextStart('2027-01'), '1 February, 02:00')
assert.equal(setWhen(Date.UTC(2026, 11, 31, 22, 5)), '1 January 2027, 00:05', 'Lusaka time, 24-hour')
assert.match(automaticWords(automatic), /^\$25 now, and more once 30%/)
assert.equal(automaticWords({ ...automatic, automaticShare: null }), '$25 now')

const ask = (next, limit, budget) => changeQuestion({ next, limit, budget, month: '2026-12' })
const raise = ask(35, automatic, { budgetUsd: 25, monthCostUsd: 23.61, overBudget: false })
assert.equal(raise.title, 'Raise the limit to $35?')
assert.match(raise.lines.join(' '), /up to \$35 in real money every month/)
assert.match(raise.lines.join(' '), /stops following what you earn/)
assert.doesNotMatch(raise.lines.join(' '), /AI stops|starts again/)

// Paused now: raising above the spend starts it again, a number below it does not.
const paused = { budgetUsd: 25, monthCostUsd: 25.2, overBudget: true }
assert.match(ask(35, automatic, paused).lines.join(' '), /starts again/)
const low = ask(20, typed, { budgetUsd: 35, monthCostUsd: 23.61, overBudget: false })
assert.equal(low.title, 'Lower the limit to $20?')
assert.match(low.lines.join(' '), /\$23.61 is already spent.*AI stops for everybody until 1 January, 02:00/)

const back = ask(null, typed, { budgetUsd: 35, monthCostUsd: 30, overBudget: false })
assert.equal(back.title, 'Go back to the automatic limit?')
assert.match(back.lines.join(' '), /Your own limit of \$35 is taken off/)
assert.match(back.lines.join(' '), /AI stops for everybody/)

console.log('limitCore: ok')
