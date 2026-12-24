import assert from 'node:assert/strict'
import { shortChoicesSuggestion } from './shortChoices.js'

const q = (options, extra = {}) => ({ id: Math.random(), kind: 'standalone', question: { type: 'mcq', options, ...extra } })
const short = () => q(['red', 'blue', 'green', 'pink'])
const long = () => q(['a sentence that needs its own line', 'b', 'c', 'd'])

assert.deepEqual(shortChoicesSuggestion([short(), short(), short(), short(), short()]), { short: 5, total: 5 })
// Already on one line, too few questions, mostly long, or pictures: nothing to offer.
assert.equal(shortChoicesSuggestion([short(), short(), short(), short(), short()], { mcqOptionLayout: 'horizontal' }), null)
assert.equal(shortChoicesSuggestion([short(), short()]), null)
assert.equal(shortChoicesSuggestion([short(), short(), short(), long(), long()]), null)
assert.equal(shortChoicesSuggestion(Array.from({ length: 6 }, () => q(['a', 'b', 'c', 'd'], { optionMedia: [{ imageUrl: 'u' }] }))), null)
// Blank questions and other types say nothing either way.
assert.equal(shortChoicesSuggestion(Array.from({ length: 6 }, () => q(['', '', '', '']))), null)
assert.equal(shortChoicesSuggestion(Array.from({ length: 6 }, () => q([], { type: 'essay' }))), null)

console.log('shortChoices: all checks passed')
