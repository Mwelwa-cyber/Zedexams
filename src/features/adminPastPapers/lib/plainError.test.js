// node src/features/adminPastPapers/lib/plainError.test.js  (test:admin-plain-error)
import assert from 'node:assert/strict'
import { plainError } from './plainError.js'

const FALLBACK = 'The drafts could not be written. Please try again.'
const fail = (code, message) => plainError({ code, message }, FALLBACK)

// The reported bug: the admin read "INTERNAL [500]".
assert.equal(fail('functions/internal', 'INTERNAL'), FALLBACK)
assert.equal(fail('functions/unknown', 'whatever'), FALLBACK)
// A code standing in for a sentence.
assert.equal(fail('functions/permission-denied', 'PERMISSION_DENIED'), FALLBACK)
// Firestore's own English is not ours either.
assert.equal(fail('permission-denied', 'Missing or insufficient permissions.'), FALLBACK)
assert.equal(plainError(new Error('x is not a function'), FALLBACK), FALLBACK)
assert.equal(plainError(null, FALLBACK), FALLBACK)
// Our own refusals reach the reader word for word.
assert.equal(
  fail('functions/failed-precondition', 'An import is already running for this paper.'),
  'An import is already running for this paper.',
)
assert.match(fail('functions/deadline-exceeded', 'deadline-exceeded'), /^The drafts could not be written\. Please try again\. It took too long/)
console.log('plainError: ok')
