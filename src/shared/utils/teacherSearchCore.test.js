/* Plain-node tests for teacherSearchCore (npm run test:teacher-search). */
import assert from 'node:assert/strict'
import { searchAll, searchEntries, searchTokens, moveHighlight, mergeByAddress, GROUP_LIMIT } from './teacherSearchCore.js'

const tools = [
  { id: 'schemes', label: 'Schemes of Work', to: '/a', keywords: ['sow', 'term plan'] },
  { id: 'tests', label: 'Assessments', to: '/b', keywords: ['test', 'exam', 'homework', 'worksheet'] },
  { id: 'record', label: 'Record of Work', to: '/c', keywords: ['coverage'] },
  { id: 'register', label: 'Class Register', to: '/d', keywords: 'attendance present' },
]
const labels = (list) => list.map((e) => e.label)

assert.deepEqual(searchTokens('  Term-2,  test '), ['term', '2', 'test'])
assert.deepEqual(searchTokens(''), [])

// Word order does not matter, and every word must be found.
assert.deepEqual(labels(searchEntries(tools, 'work record')), ['Record of Work'])
assert.deepEqual(labels(searchEntries(tools, 'record coverage')), ['Record of Work'])
assert.deepEqual(labels(searchEntries(tools, 'record biscuits')), [])
// What a tool is for finds it, and so does the name of a removed tool.
assert.deepEqual(labels(searchEntries(tools, 'attendance')), ['Class Register'])
assert.deepEqual(labels(searchEntries(tools, 'homework')), ['Assessments'])
// Names first, then given order.
assert.deepEqual(labels(searchEntries(tools, 'work')), ['Schemes of Work', 'Record of Work', 'Assessments'])
// Nothing typed finds nothing.
assert.deepEqual(searchEntries(tools, '   '), [])

// Groups: empty ones left out, and a document's title beats a tool's extra words.
const documents = [
  { id: 'd1', label: 'Fractions test', to: '/x', detail: 'Test Paper • Grade 5' },
  { id: 'd2', label: 'Forces', to: '/y', detail: 'Lesson Plan • Grade 7 • Integrated Science' },
]
const classes = [{ id: 'c1', label: 'Grade 5 Blue', to: '/z' }]
const all = (q) => searchAll({ tools, documents, classes }, q)
assert.deepEqual(all('test').map((g) => g.id), ['documents', 'tools'])
assert.deepEqual(all('schemes').map((g) => g.id), ['tools'])
assert.deepEqual(all('grade 5').map((g) => g.id), ['classes', 'documents'])
assert.deepEqual(labels(all('science forces')[0].items), ['Forces'])
assert.deepEqual(all(''), [])
// Lists still loading are simply not there yet.
assert.deepEqual(searchAll({ tools, documents: null }, 'forces'), [])
assert.equal(searchEntries(Array.from({ length: 30 }, (_, i) => ({ label: `Test ${i}` })), 'test').length, GROUP_LIMIT)

assert.equal(moveHighlight(0, -1, 3), 2)
assert.equal(moveHighlight(2, 1, 3), 0)
assert.equal(moveHighlight(4, 1, 0), 0)

// One address, one row; the second name still finds it.
const merged = mergeByAddress([
  { label: 'Assessments', to: '/b' }, { label: 'Test papers', to: '/b', detail: 'Build tests', keywords: ['mock'] }, { label: 'No address' },
])
assert.equal(merged.length, 1)
assert.equal(merged[0].detail, 'Build tests')
assert.deepEqual(labels(searchEntries(merged, 'papers mock')), ['Assessments'])

console.log('teacherSearchCore: ok')
