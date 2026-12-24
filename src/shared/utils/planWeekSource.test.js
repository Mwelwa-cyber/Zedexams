#!/usr/bin/env node
/** Run: npm run test:plan-week-source */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  forecastForWeek, schemesForTerm, schemeRow, nextInScheme, plainSubtopic, namedForecastDays,
} from './planWeekSource.js'
import { getCurrentForecastWeek } from '../../utils/moeCalendar.js'

const inTerm = getCurrentForecastWeek(new Date(2026, 10, 4)) // Wed 4 Nov 2026
const holiday = getCurrentForecastWeek(new Date(2026, 11, 24))

const forecast = (id, header, status = 'complete') => ({
  id, status, output: { header, days: [{ day: '1', topic: 'Food', subtopic: 'Stomach' }] },
})
const scheme = (id, header) => ({
  id,
  status: 'complete',
  output: {
    header,
    weeks: [
      { week: 9, topic: 'Food', subtopic: 'Stomach (cont.)' },
      { week: 10, topic: 'Food', subtopic: 'Small intestine' },
      { week: 11, topic: '', subtopic: '' },
    ],
  },
})

test('the calendar puts these dates where the tests need them', () => {
  assert.deepEqual([inTerm.year, inTerm.termNumber, inTerm.weekNumber, inTerm.inTerm], [2026, 3, 9, true])
  assert.deepEqual([holiday.year, holiday.termNumber, holiday.weekNumber, holiday.inTerm], [2027, 1, 1, false])
})

test('only a forecast for this very week is used', () => {
  const w9 = forecast('w9', { year: '2026', term: 3, weekNumber: 9 })
  const w3 = forecast('w3', { year: '2026', term: 3, weekNumber: 3 })
  assert.equal(forecastForWeek([w3, w9], inTerm).id, 'w9')
  assert.equal(forecastForWeek([w3], inTerm), null)
  // In the holidays last term's forecast is not "this week's lesson".
  assert.equal(forecastForWeek([w9, w3], holiday), null)
  assert.equal(forecastForWeek([forecast('old', { year: '2025', term: 3, weekNumber: 9 })], inTerm), null)
  assert.equal(forecastForWeek([forecast('busy', { year: '2026', term: 3, weekNumber: 9 }, 'generating')], inTerm), null)
  assert.equal(forecastForWeek(null, inTerm), null)
  assert.equal(forecastForWeek([w9], null), null)
})

test('schemes of another term or year are left out', () => {
  const rows = [
    scheme('t2', { grade: '7', subject: 'Science', term: 2, year: '2026', curriculum: 'obc' }),
    scheme('t3', { grade: '5', subject: 'Science', term: 3, year: '2026', curriculum: 'cbc' }),
  ]
  const got = schemesForTerm(rows, inTerm)
  assert.deepEqual(got.map((s) => s.id), ['t3'])
  assert.equal(got[0].curriculumMode, 'cbc')
  assert.deepEqual(got[0].weeks.map((w) => w.week), [9, 10])
  assert.equal(schemeRow(got[0], 9).subtopic, 'Stomach')
  assert.equal(schemeRow(got[0], 4), null)
  assert.deepEqual(schemesForTerm(rows, holiday), [])
})

test('the next row skips what already has a plan, and never goes back', () => {
  const [s] = schemesForTerm([scheme('t3', { term: 3, year: '2026' })], inTerm)
  assert.equal(nextInScheme(s, 9).subtopic, 'Stomach')
  assert.equal(nextInScheme(s, 9, (r) => r.subtopic === 'Stomach').week, 10)
  assert.equal(nextInScheme(s, 9, () => true), null)
  assert.equal(nextInScheme(null, 9), null)
})

test('small readings', () => {
  assert.equal(plainSubtopic('4.1.2 Blood (Cont.)'), '4.1.2 Blood')
  assert.deepEqual(namedForecastDays([{ day: '3' }, { day: 'Friday' }]).map((d) => d.day), ['Wednesday', 'Friday'])
})
