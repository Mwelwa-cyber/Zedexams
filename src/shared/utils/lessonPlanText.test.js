import assert from 'node:assert/strict'
import { cellLine, formatPlanDate, pupilCounts } from './lessonPlanText.js'

assert.equal(formatPlanDate('2027-01-11'), '11 January 2027')
assert.equal(formatPlanDate('2027-01-11', { short: true }), '11 Jan 2027')
assert.equal(formatPlanDate('2027-01-11T08:00:00Z'), '11 January 2027')
assert.equal(formatPlanDate('11/01/2027'), '11/01/2027', 'a typed date is kept')
assert.equal(formatPlanDate('2027-13-40'), '2027-13-40')
assert.equal(formatPlanDate(undefined), '')

assert.deepEqual(cellLine('1. A bulb needs power.'), { mark: '1.', text: 'A bulb needs power.' })
assert.deepEqual(cellLine('– 2) Draw it'), { mark: '2.', text: 'Draw it' })
assert.deepEqual(cellLine('3)Name it'), { mark: '3.', text: 'Name it' })
assert.deepEqual(cellLine('11.5.1.3 Distinguish roles'), { mark: '–', text: '11.5.1.3 Distinguish roles' }, 'a syllabus code is kept')
assert.deepEqual(cellLine('- Greets the class'), { mark: '–', text: 'Greets the class' })
assert.deepEqual(cellLine('1.5 litres of water'), { mark: '–', text: '1.5 litres of water' }, 'a decimal is not a number line')
assert.deepEqual(cellLine('Question 1: Define a cell.'), { mark: '', text: 'Question 1: Define a cell.' })

assert.deepEqual(pupilCounts({ boys: 21, girls: '19' }), { boys: '21', girls: '19', total: '40' })
assert.deepEqual(pupilCounts({ boys: '', girls: null }), { boys: '______', girls: '______', total: '______' })
assert.equal(pupilCounts({ boys: 'x', girls: 0 }).girls, '0')

console.log('lessonPlanText: all checks passed')
