#!/usr/bin/env node
/**
 * Every field in the checkout dialogs has an accessible name. The one-time
 * code inputs carried only a placeholder ("123456"), which a screen reader
 * does not reliably announce, and the top-up number's <label> was not tied
 * to its input. Text-level: the modals pull in Firebase and the payment
 * callables, so a render test would be mostly mocks.
 */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (rel) => readFileSync(new URL(`../src/features/subscription/components/${rel}`, import.meta.url), 'utf8')
let n = 0
for (const file of ['UpgradeModal.jsx', 'TopUpModal.jsx']) {
  const src = read(file)
  for (const m of src.matchAll(/<input\b(?:(?!\/>).)*?autoComplete="one-time-code"(?:(?!\/>).)*\/>/gs)) {
    assert.match(m[0], /aria-label=|id=/, `${file}: a verification-code input has no accessible name`)
    n++
  }
}
assert.ok(n >= 2, 'expected an OTP input in each checkout dialog')
const topUp = read('TopUpModal.jsx')
assert.match(topUp, /htmlFor="topup-number"/)
assert.match(topUp, /id="topup-number"/)
console.log(`payment-input-labels: ${n + 2} assertions passed`)
