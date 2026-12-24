import assert from 'node:assert/strict'
import {
  describeOrderMix, findOrderGiveaways, mixOrderGiveaways, mixQuestionOrder, orderGiveawayWarnings,
} from './orderGiveaway.js'

const matching = (extra = {}) => ({
  localId: 'm1', type: 'matching', text: 'Match.',
  matchingLeft: ['Heart', 'Lungs', 'Kidney', ''],
  matchingRight: ['pumps blood', 'breathing', 'cleans blood', ''],
  matchingAnswer: [0, 1, 2, -1], ...extra,
})
const sequence = (extra = {}) => ({
  localId: 's1', type: 'sequence', text: 'Put in order.',
  sequenceItems: ['egg', 'larva', 'pupa', 'adult'], sequenceAnswer: [1, 2, 3, 4], ...extra,
})
const paper = (...questions) => questions.map((question, i) => ({ id: `x${i}`, kind: 'standalone', question }))

// Found: answers straight across, and an order already solved.
assert.deepEqual(findOrderGiveaways(paper(matching(), sequence())).map(f => f.number), [1, 2])
// Not found: already mixed, unfinished, locked, or kept as printed on a scan.
assert.equal(findOrderGiveaways(paper(
  matching({ matchingAnswer: [1, 0, 2, -1] }),
  matching({ matchingAnswer: [-1, -1, -1, -1] }),
  sequence({ sequenceAnswer: [2, 1, 3, 4] }),
  sequence({ sequenceAnswer: [0, 0, 0, 0] }),
  matching({ locked: true }),
  sequence({ sourcePage: 2 }),
  { localId: 'q', type: 'mcq', options: ['a', 'b'] },
)).length, 0)

// The key still points at the same words after the fix.
const pairs = q => q.matchingLeft.map((l, i) => (q.matchingAnswer[i] >= 0 ? `${l}=${q.matchingRight[q.matchingAnswer[i]]}` : null)).filter(Boolean)
const mixed = mixQuestionOrder(matching())
assert.deepEqual(pairs(mixed), pairs(matching()))
assert.notDeepEqual(mixed.matchingRight, matching().matchingRight)
assert.equal(mixed.matchingRight[3], '', 'the empty row stays where it was')
assert.deepEqual(mixed.matchingLeft, matching().matchingLeft)

const order = q => q.sequenceItems.map((t, i) => [q.sequenceAnswer[i], t]).sort((a, b) => a[0] - b[0]).map(x => x[1])
const jumbled = mixQuestionOrder(sequence())
assert.deepEqual(order(jumbled), order(sequence()))
assert.notDeepEqual(jumbled.sequenceItems, sequence().sequenceItems)

// Two rows can only be swapped; every length ends up out of order.
for (let n = 2; n <= 8; n += 1) {
  const items = Array.from({ length: n }, (_, i) => `i${i}`)
  const next = mixQuestionOrder(sequence({ localId: `n${n}`, sequenceItems: items, sequenceAnswer: items.map((_, i) => i + 1) }))
  assert.equal(findOrderGiveaways(paper(next)).length, 0, `${n} items`)
  assert.deepEqual(order(next), items)
}

// The same paper gets the same fix, and a paper with nothing to fix is untouched.
const before = paper(matching(), sequence(), { localId: 'q', type: 'mcq', options: ['a', 'b'] })
const result = mixOrderGiveaways(before)
assert.deepEqual(result.sections, mixOrderGiveaways(before).sections)
assert.equal(result.sections[2], before[2])
assert.equal(findOrderGiveaways(result.sections).length, 0)
assert.equal(mixOrderGiveaways(result.sections).sections, result.sections)
// Under a passage too.
const passage = [{ id: 'p', kind: 'passage', passage: { questions: [matching()] } }]
assert.equal(findOrderGiveaways(mixOrderGiveaways(passage).sections).length, 0)

assert.equal(orderGiveawayWarnings([]).length, 0)
assert.match(orderGiveawayWarnings(findOrderGiveaways(before))[0].message, /^Questions 1 and 2 print with/)
assert.match(orderGiveawayWarnings(findOrderGiveaways(paper(matching())))[0].message, /^Question 1 prints with/)
assert.match(describeOrderMix(result), /questions 1 and 2/)

console.log('orderGiveaway: all checks passed')
