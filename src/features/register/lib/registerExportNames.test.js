// Plain-node tests for what a register export is called.
// Run: npm run test:register-export-names  (auto-discovered by run-all-tests.mjs)
import assert from 'node:assert/strict'
import {
  formatDayMonth,
  exportFileName,
  defaultExportMonthKey,
  exportDatesLabel,
} from './registerExportNames.js'

// ── dates in words ──
assert.equal(formatDayMonth('2027-01-11'), '11 Jan')
assert.equal(formatDayMonth('2027-01-11', true), '11 Jan 2027')
assert.equal(formatDayMonth('2027-12-03', true), '3 Dec 2027')
assert.equal(formatDayMonth(''), '')
assert.equal(formatDayMonth(null), '')

// ── file names ──
assert.equal(exportFileName('Grade 3 Register, January 2027', 'pdf'), 'Grade 3 Register, January 2027.pdf')
assert.equal(exportFileName('Grade 4A / Blue: Register, Term 1 2027', 'xlsx'), 'Grade 4A Blue Register, Term 1 2027.xlsx')
assert.equal(exportFileName('  Grade   3   Register  ', '.csv'), 'Grade 3 Register.csv')
assert.equal(exportFileName('What? "Class" <3>', 'docx'), 'What Class 3.docx')
assert.equal(exportFileName('Ends with dots...', 'pdf'), 'Ends with dots.pdf')
assert.equal(exportFileName('', 'pdf'), 'Register.pdf')
assert.equal(exportFileName(null, 'pdf'), 'Register.pdf')
assert.equal(exportFileName('No extension', ''), 'No extension')

// ── which month the Monthly register opens on ──
const MONTHS = [
  { key: '2027-01', label: 'January 2027' },
  { key: '2027-02', label: 'February 2027' },
  { key: '2027-03', label: 'March 2027' },
  { key: '2027-04', label: 'April 2027' },
]
assert.equal(defaultExportMonthKey(MONTHS, '2027-02-15'), '2027-02', 'this month, when the term has it')
assert.equal(defaultExportMonthKey(MONTHS, '2027-06-01'), '2027-04', 'after the term: its last month')
assert.equal(defaultExportMonthKey(MONTHS, '2026-12-19'), '2027-01', 'before the term: its first month')
assert.equal(defaultExportMonthKey([], '2027-02-15'), 'term', 'no calendar yet')
assert.equal(defaultExportMonthKey(undefined, undefined), 'term')
// A term with a gap month (e.g. a break) falls back to the latest month begun.
assert.equal(defaultExportMonthKey([MONTHS[0], MONTHS[2]], '2027-02-15'), '2027-01')

// ── what the dates are called ──
const days = [{ date: '2027-01-11' }, { date: '2027-01-12' }, { date: '2027-01-22' }]
assert.equal(exportDatesLabel({ rangeMode: 'term', months: MONTHS, days, termName: 'Term 1 2027' }), 'Term 1 2027')
assert.equal(exportDatesLabel({ rangeMode: '2027-02', months: MONTHS, days, termName: 'Term 1 2027' }), 'February 2027')
assert.equal(exportDatesLabel({ rangeMode: 'custom', months: MONTHS, days, termName: 'Term 1 2027' }), '11 Jan to 22 Jan 2027')
assert.equal(exportDatesLabel({ rangeMode: 'custom', months: MONTHS, days: [days[0]], termName: 'Term 1 2027' }), '11 Jan 2027')
assert.equal(exportDatesLabel({ rangeMode: 'custom', months: MONTHS, days: [], termName: 'Term 1 2027' }), 'Term 1 2027', 'no days in range: the term name, never an empty label')
assert.equal(exportDatesLabel({ rangeMode: '2030-01', months: MONTHS, days, termName: 'Term 1 2027' }), 'Term 1 2027', 'an unknown month falls back')

console.log('registerExportNames: all assertions passed')
