/**
 * "The money kept from a payment" is one rule with a copy on each side:
 * functions/paymentMoneyCore.js (the AI budget) and
 * src/shared/utils/paymentMoney.js (every figure on a screen). They must
 * agree, and nothing else may add the amount fields up by hand, or a refund
 * would still count as income somewhere.
 *
 * Run: node scripts/test-payment-money-mirror.mjs  (test:payment-money-mirror)
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as client from '../src/shared/utils/paymentMoney.js'

const require = createRequire(import.meta.url)
const server = require('../functions/paymentMoneyCore.js')
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

const ROWS = [
  null, {}, { amountZMW: 50 }, { amountZMW: '45' }, { amountZMW: 50, amountReceivedZMW: 15 },
  { amountZMW: 50, amountReceivedZMW: 0 }, { amountZMW: 50, refund: { amountZMW: 50 } },
  { amountZMW: 50, amountReceivedZMW: 15.5, refund: { amountZMW: 0.1 } }, { amountZMW: 5, refund: { amountZMW: 9 } },
  { amountZMW: 50, status: 'refunded' }, { amountZMW: 0, provider: 'manual_grant', source: 'admin_grant' },
]

test('both sides give the same answer for every kind of payment', () => {
  for (const row of ROWS) {
    for (const fn of ['arrivedZMW', 'refundedZMW', 'keptZMW', 'isFreeGrant', 'isRefunded']) {
      assert.equal(Boolean(client[fn](row)) && client[fn](row), Boolean(server[fn](row)) && server[fn](row), `${fn}(${JSON.stringify(row)})`)
    }
  }
})

test('the button is offered exactly where the server accepts the whole amount', () => {
  for (const status of ['successful', 'confirmed', 'pending', 'rejected', 'amount_mismatch', 'refunded']) {
    for (const row of ROWS.filter(Boolean)) {
      const pay = { status, ...row }
      assert.equal(client.canRefund(pay), server.refundProblem(pay, server.arrivedZMW(pay)) === null, JSON.stringify(pay))
    }
  }
})

test('no other file works the money out by itself', () => {
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(rel) }
      else if (/\.jsx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) files.push(rel)
    }
  }
  walk('src')
  walk('functions')
  assert.ok(files.length > 1000, 'the scan went blind')
  const COPIES = ['src/shared/utils/paymentMoney.js', 'functions/paymentMoneyCore.js']
  const bad = files.filter((rel) => {
    if (COPIES.includes(rel)) return false
    const text = readFileSync(path.join(ROOT, rel), 'utf8')
    // A sum: "+=" or a reduce, reading an amount field on the same line.
    return text.split('\n').some((line) => /\+=|\bsum \+/.test(line) && /amount(Received)?ZMW/.test(line))
  })
  assert.deepEqual(bad, [], 'use keptZMW: it takes refunds away')
})

console.log(`\n${passed} passed`)
