// What a failed Google Play payment means, and what we may say about it.
// Run: node src/utils/playBillingErrors.test.js
import assert from 'node:assert/strict'
import {
  LOAD_MESSAGES, NOT_SURE_MESSAGE, PENDING_MESSAGE, classifyPurchaseError, describePlayResult, pickPlayResult,
} from './playBillingErrors.js'

// What @capgo/native-purchases really rejects with: one message, the reason in `code`.
const refused = (code) => Object.assign(new Error('Purchase is not purchased'), { code })
for (const [code, kind] of [
  ['USER_CANCELED', 'cancelled'],
  ['ITEM_ALREADY_OWNED', 'owned'],
  ['BILLING_UNAVAILABLE', 'unavailable'],
  ['ITEM_UNAVAILABLE', 'item'],
  // The payment may have gone through: never "cancelled".
  ['NETWORK_ERROR', 'unsure'], ['SERVICE_DISCONNECTED', 'unsure'], ['SERVICE_UNAVAILABLE', 'unsure'],
  ['ERROR', 'unsure'], ['UNKNOWN_ERROR', 'unsure'], [undefined, 'unsure'],
]) assert.equal(classifyPurchaseError(refused(code)), kind, String(code))
// A failed connection comes the other way round: the code is in the message.
assert.equal(classifyPurchaseError(Object.assign(new Error('BILLING_SETUP_FAILED'), { code: 'Billing setup failed' })), 'unavailable')
assert.equal(classifyPurchaseError(new Error('Purchase is pending')), 'pending')
for (const odd of [undefined, null, '', {}]) assert.equal(classifyPurchaseError(odd), 'unsure')

// MONEY RULE: no words of ours say nothing was charged.
const said = [NOT_SURE_MESSAGE, PENDING_MESSAGE, ...Object.values(LOAD_MESSAGES)]
for (const status of ['active', 'wrong_user', 'account_mismatch', 'consent_denied', 'cross_rail_conflict', 'expired', 'not_found', 'unknown_product', 'noop', 'error']) {
  said.push(describePlayResult({ status }).message || '')
}
for (const words of said) assert.doesNotMatch(words, /not (been )?charged|no money|nothing was taken/i, words)

assert.equal(describePlayResult({ status: 'consent_denied' }).kind, 'refused')
assert.equal(describePlayResult({ status: 'account_mismatch' }).kind, 'other_account')
assert.equal(describePlayResult({ status: 'noop' }).kind, 'waiting')
assert.equal(describePlayResult({ status: 'error' }).kind, 'unverified')

// An open plan wins over an old one on the same Google account.
assert.equal(pickPlayResult([{ status: 'expired' }, { status: 'active' }]).kind, 'active')
assert.equal(pickPlayResult([{ status: 'expired' }, { status: 'noop' }]).kind, 'waiting')
assert.equal(pickPlayResult([]).kind, 'unverified')
assert.equal(pickPlayResult(undefined).kind, 'unverified')
console.log('play billing errors: ok')
