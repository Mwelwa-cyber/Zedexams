/**
 * reportsCore — the admin Reports inbox's ordering, filters and labels.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import {
  countOpen,
  filterReports,
  isChildSafety,
  isProblemReport,
  reportStatus,
  sortReports,
  sourceLabel,
} from './reportsCore.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
  } catch (err) {
    console.error(`✗ ${name}`)
    throw err
  }
}

const at = (seconds) => ({ seconds })

const safety = { id: 's', source: 'learner-wrong-guardian', category: 'child_safety', priority: 'urgent', status: 'new', createdAt: at(100) }
const problem = { id: 'p', source: 'settings-report', createdAt: at(300) }
const website = { id: 'w', source: 'marketing-page', createdAt: at(200), echoClassification: 'sales' }
const doneBug = { id: 'd', source: 'teacher-help-contact', status: 'done', echoClassification: 'bug', createdAt: at(400) }

test('a missing or unknown status reads as New', () => {
  assert.equal(reportStatus({}), 'new')
  assert.equal(reportStatus({ status: 'weird' }), 'new')
  assert.equal(reportStatus({ status: 'in_progress' }), 'in_progress')
  assert.equal(reportStatus({ status: 'done' }), 'done')
})

test('a wrong-guardian report is child safety, by category or by source', () => {
  assert.equal(isChildSafety(safety), true)
  assert.equal(isChildSafety({ source: 'learner-wrong-guardian' }), true)
  assert.equal(isChildSafety({ category: 'child_safety' }), true)
  assert.equal(isChildSafety(problem), false)
})

test('problem reports: the report rows, or what Echo filed as a bug', () => {
  assert.equal(isProblemReport(problem), true)
  assert.equal(isProblemReport({ source: 'teacher-help-report' }), true)
  assert.equal(isProblemReport(doneBug), true)
  assert.equal(isProblemReport(website), false)
})

test('an open child-safety report comes first, even when older', () => {
  const order = sortReports([website, problem, safety, doneBug]).map((m) => m.id)
  assert.deepEqual(order, ['s', 'd', 'p', 'w'])
})

test('a finished child-safety report is not pinned', () => {
  const closed = { ...safety, status: 'done' }
  assert.deepEqual(sortReports([closed, problem]).map((m) => m.id), ['p', 's'])
})

test('filters', () => {
  const all = [safety, problem, website, doneBug]
  assert.deepEqual(filterReports(all, 'open').map((m) => m.id), ['s', 'p', 'w'])
  assert.deepEqual(filterReports(all, 'child_safety').map((m) => m.id), ['s'])
  assert.deepEqual(filterReports(all, 'problems').map((m) => m.id), ['p', 'd'])
  assert.equal(filterReports(all, 'all').length, 4)
  assert.equal(filterReports(all).length, 3)
  assert.equal(countOpen(all), 3)
  assert.deepEqual(filterReports(null, 'all'), [])
})

test('source labels, with a readable fallback', () => {
  assert.equal(sourceLabel('learner-wrong-guardian'), 'Learner: wrong guardian linked')
  assert.equal(sourceLabel('marketing-page'), 'Website contact form')
  assert.equal(sourceLabel('pricing-school_plan'), 'Pricing school plan')
  assert.equal(sourceLabel(''), 'Contact form')
})

test('sorting does not change the list it was given', () => {
  const list = [website, safety]
  sortReports(list)
  assert.deepEqual(list.map((m) => m.id), ['w', 's'])
})

console.log(`reportsCore: ${passed} passed`)
