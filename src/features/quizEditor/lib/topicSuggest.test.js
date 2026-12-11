import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSuggestBatches,
  knownTopicsFrom,
  buildReviewRows,
  acceptedChanges,
} from './topicSuggest.js'

// Test stand-in for getRichPlainText: drop tags until nothing changes.
function strip(v) {
  let text = String(v ?? '')
  let previous
  do {
    previous = text
    text = text.replace(/<[^>]*>/g, '')
  } while (text !== previous)
  return text
}

test('buildSuggestBatches sends plain text, skips empty questions, batches', () => {
  const items = [
    { id: 's1', question: { text: '<p>What is <b>soil</b>?</p>', options: ['<p>Rock</p>', '', 'Sand'] } },
    { id: 's2', question: { text: '<p></p>' } },
    { id: '', question: { text: 'no id' } },
    ...Array.from({ length: 4 }, (_, i) => ({ id: `x${i}`, question: { text: `Q${i}` } })),
  ]
  const batches = buildSuggestBatches(items, { toPlainText: strip, size: 3 })
  assert.equal(batches.length, 2)
  assert.deepEqual(batches[0][0], { id: 's1', text: 'What is soil?', options: ['Rock', 'Sand'] })
  assert.equal(batches.flat().length, 5)
})

test('knownTopicsFrom lists each topic once', () => {
  assert.deepEqual(
    knownTopicsFrom([{ topic: 'Plants' }, { topic: ' plants ' }, { topic: '' }, { topic: 'Soil' }]),
    ['Plants', 'Soil'],
  )
})

test('buildReviewRows starts every row unticked', () => {
  const rows = buildReviewRows(
    [
      { id: 's1', number: 1, question: { topic: '' } },
      { id: 's2', number: 2, question: { topic: 'Plants' } },
      { id: 's3', number: 3, question: { topic: '' } },
    ],
    [{ id: 's1', topic: 'Soil', known: true }, { id: 's2', topic: 'plants', known: true }],
  )
  assert.equal(rows.every(r => r.ticked === false), true)
  assert.equal(rows[0].suggested, 'Soil')
  assert.equal(rows[0].known, true)
  assert.equal(rows[1].same, true)
  assert.equal(rows[2].suggested, '')
})

test('acceptedChanges takes only ticked rows with a new, non-empty topic', () => {
  const rows = [
    { id: 's1', current: '', suggested: 'Soil', ticked: true },
    { id: 's2', current: 'Plants', suggested: 'Plants', ticked: true },
    { id: 's3', current: '', suggested: '  ', ticked: true },
    { id: 's4', current: '', suggested: 'Weather', ticked: false },
    { id: 's5', current: 'Old', suggested: '  Changes   of State ', ticked: true },
  ]
  assert.deepEqual(acceptedChanges(rows), [
    { id: 's1', topic: 'Soil' },
    { id: 's5', topic: 'Changes of State' },
  ])
})
