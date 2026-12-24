/** Run: node src/features/register/lib/registerWeeksCore.test.js */
import { buildTermDays, resolveTermInfo } from '../../../utils/attendanceCalendarResolver.js'
import { computeLearnerTotals } from '../../../utils/attendanceCalculator.js'
import {
  buildTermWeeks, buildTermWeekSummary, defaultWeekIndex, formatDayMonth,
  learnerWeekTally, weekNumberOf, weekWindowStart,
} from './registerWeeksCore.js'

let failures = 0
const assert = (c, m) => { if (c) console.log(`  ✓ ${m}`); else { failures += 1; console.error(`  ✗ ${m}`) } }

// Term 1, 2027: Monday 11 January to Friday 9 April — thirteen weeks, with
// Women's Day (Mon 8 Mar), Good Friday (26 Mar) and Easter Monday (29 Mar).
const termInfo = resolveTermInfo({ term: 'Term 1', year: 2027 })
const TERM = { startDate: termInfo.startDate, endDate: termInfo.endDate }
const allDays = (todayIso) => buildTermDays({ termInfo, todayIso })

console.log('weeks of the term')
{
  const weeks = buildTermWeeks(allDays('2027-04-30'), termInfo.startDate)
  assert(weeks.length === 13, 'Term 1 2027 is thirteen weeks')
  assert(weeks.map((w) => w.weekNumber).join() === '1,2,3,4,5,6,7,8,9,10,11,12,13', 'numbered 1 to 13 with no gaps')
  assert(weeks[0].label === 'Week 1' && weeks[0].shortLabel === 'Wk 1', 'labelled Week 1 / Wk 1')
  assert(weeks[0].rangeLabel === '11 Jan to 15 Jan', 'week 1 runs 11 Jan to 15 Jan')
  assert(weeks.every((w) => w.slots.length === 5), 'every week shows Monday to Friday')
  assert(weeks[0].slots.map((s) => s.label).join() === 'Mon 11,Tue 12,Wed 13,Thu 14,Fri 15', 'each day carries its name and date')
  const week9 = weeks[8]
  assert(week9.slots[0].kind === 'holiday' && week9.slots[0].note === "Women's Day", 'a public holiday keeps its box, as a holiday')
  assert(week9.slots[4].kind === 'holiday' && week9.slots[4].note === 'Youth Day', 'Youth Day, the same week, is a holiday too')
  assert(week9.schoolDays.length === 3, 'and neither is counted as a school day')
  assert(weeks[10].slots[4].kind === 'holiday' && weeks[11].slots[0].kind === 'holiday', 'Good Friday and Easter Monday are holidays')
  assert(weeks.reduce((n, w) => n + w.schoolDays.length, 0) === 61, 'sixty-one school days in the term')
  assert(formatDayMonth('2027-03-08') === '8 Mar', 'dates read 8 Mar')
  assert(weekNumberOf('2027-01-11', termInfo.startDate) === 1 && weekNumberOf('2027-01-22', termInfo.startDate) === 2 && weekNumberOf('2027-04-09', termInfo.startDate) === 13, 'a date knows its week of the term')
  assert(weekNumberOf('2027-01-04', termInfo.startDate) === null && weekNumberOf(null, termInfo.startDate) === null, 'a date before the term has no week')
}

console.log('a term that starts mid-week, a closure, and a Saturday school day')
{
  const custom = { startDate: '2027-01-13', endDate: '2027-01-29', holidays: [] }
  const days = buildTermDays({
    termInfo: custom,
    closures: [{ start: '2027-01-20', end: '2027-01-21', label: 'Mid-term break' }],
    dayOverrides: { '2027-01-23': 'teaching_day' },
    todayIso: '2027-02-28',
  })
  const weeks = buildTermWeeks(days, custom.startDate)
  assert(weeks.length === 3, 'three weeks')
  assert(weeks[0].slots[0].kind === 'outside' && weeks[0].slots[1].kind === 'outside', 'days before the term opens are outside it')
  assert(weeks[0].rangeLabel === '13 Jan to 15 Jan', 'the range starts on the first day of term')
  assert(weeks[1].slots[2].kind === 'closed' && weeks[1].slots[2].note === 'Mid-term break', 'a closure is closed, with its reason')
  assert(weeks[1].slots.length === 6 && weeks[1].slots[5].label === 'Sat 23', 'a Saturday made a school day gets a column')
  assert(weeks[0].slots.length === 5, 'an ordinary week has no weekend column')
}

console.log('which week opens first')
{
  const before = buildTermWeeks(allDays('2026-12-19'), termInfo.startDate)
  assert(defaultWeekIndex(before, '2026-12-19') === 0, 'before the term starts: week 1')
  const during = buildTermWeeks(allDays('2027-02-03'), termInfo.startDate)
  assert(defaultWeekIndex(during, '2027-02-03') === 3, 'during the term: the week holding today')
  const weekend = buildTermWeeks(allDays('2027-02-06'), termInfo.startDate)
  assert(defaultWeekIndex(weekend, '2027-02-06') === 3, 'on a Saturday: the week just finished')
  const after = buildTermWeeks(allDays('2027-05-20'), termInfo.startDate)
  assert(defaultWeekIndex(after, '2027-05-20') === 12, 'after the term: the last week')
  assert(defaultWeekIndex([], '2027-02-03') === 0, 'no weeks: 0')
  assert(weekWindowStart(0, 3, 13) === 0 && weekWindowStart(12, 3, 13) === 10 && weekWindowStart(5, 3, 13) === 5, 'a three-week window never runs past week 13')
  assert(weekWindowStart(1, 3, 2) === 0, 'a term shorter than the window starts at week 1')
}

console.log('one learner, one week')
{
  const today = '2027-01-20' // Wednesday of week 2
  const days = allDays(today).map((d) => ({ ...d, records: {} }))
  const mark = (date, id, status) => { days.find((d) => d.date === date).records[id] = { status } }
  // Week 1: present Mon–Wed, late Thu, absent Fri.
  for (const date of ['2027-01-11', '2027-01-12', '2027-01-13']) mark(date, 'a', 'present')
  mark('2027-01-14', 'a', 'late')
  mark('2027-01-15', 'a', 'absent')
  // Week 2 so far: Mon present, Tue sick, Wed (today) not marked yet.
  mark('2027-01-18', 'a', 'present')
  mark('2027-01-19', 'a', 'sick')
  const weeks = buildTermWeeks(days, termInfo.startDate)
  const learner = { id: 'a', fullName: 'Bwalya Banda' }

  const w1 = learnerWeekTally({ learner, week: weeks[0], term: TERM })
  assert(w1.text === '4/5' && w1.state === 'counted' && !w1.low, 'late counts as came: 4/5')
  const w2 = learnerWeekTally({ learner, week: weeks[1], term: TERM })
  assert(w2.text === '1/2' && w2.unmarked === 1 && w2.low, 'the week in progress counts only the days marked so far, and flags a low week')
  const old = learnerWeekTally({ learner, week: weeks[1], term: TERM, policy: { unmarkedCountsInDenominator: true } })
  assert(old.text === '1/3', 'a term locked under the old rule still counts the unmarked day')
  const w3 = learnerWeekTally({ learner, week: weeks[2], term: TERM })
  assert(w3.state === 'upcoming' && w3.text === '–', 'a week that has not begun shows a dash')

  const joiner = { id: 'b', fullName: 'Mutale Phiri', joinedClassOn: '2027-01-18' }
  assert(learnerWeekTally({ learner: joiner, week: weeks[0], term: TERM }).text === 'N/A', 'a learner who had not joined yet shows N/A, not absent')
  mark('2027-01-18', 'b', 'not_applicable')
  mark('2027-01-19', 'b', 'present')
  const j2 = learnerWeekTally({ learner: joiner, week: weeks[1], term: TERM })
  assert(j2.text === '1/1' && j2.unmarked === 1, 'a not-applicable day leaves the week’s total')
}

console.log('the term summary table')
{
  const today = '2027-01-22' // Friday of week 2 — two full weeks marked
  const days = allDays(today).map((d) => ({ ...d, records: {} }))
  const learners = [
    { id: 'a', fullName: 'Bwalya Banda' },
    { id: 'b', fullName: 'Chanda Mulenga' },
    { id: 'c', fullName: 'Thandiwe Daka' },
  ]
  const school = days.filter((d) => d.markable)
  for (const d of school) {
    d.records.a = { status: 'present' }
    d.records.b = { status: d.date === '2027-01-19' ? 'absent' : 'present' }
    // c misses three days of week 2.
    d.records.c = { status: ['2027-01-19', '2027-01-20', '2027-01-21'].includes(d.date) ? 'absent' : 'present' }
  }
  const weeks = buildTermWeeks(days, termInfo.startDate)
  const summary = buildTermWeekSummary({ learners, weeks, days, term: TERM })

  assert(summary.rows.length === 3 && summary.rows[0].weeks.length === 13, 'one row per learner, one tally per week')
  assert(summary.rows[2].weeks[1].text === '2/5' && summary.rows[2].weeks[1].low, 'a 2/5 week is flagged')
  assert(summary.classRow.weeks[0].percentage === 100, 'class row: week 1 is 100%')
  assert(Math.round(summary.classRow.weeks[1].percentage) === 73, 'class row: week 2 is 11 of 15, 73%')
  assert(summary.classRow.attended === 26 && summary.classRow.eligible === 30, 'class total 26 of 30')
  assert(summary.lowestWeek.weekNumber === 2, 'the lowest week is week 2')
  assert(summary.belowThreshold.length === 1 && summary.belowThreshold[0].learner.id === 'c', 'one learner is below 80%')
  assert(summary.daysMarked.marked === 10 && summary.daysMarked.soFar === 10 && summary.daysMarked.total === 61, 'ten of sixty-one school days are marked')
  assert(summary.shortWeeks.map((w) => `${w.weekNumber}:${w.schoolDays}`).join() === '9:3,11:4,12:4', 'the short weeks are named with their day counts')

  // The thirteen weekly figures add up to the engine's own term figure.
  for (const row of summary.rows) {
    const engine = computeLearnerTotals({ learner: row.learner, days: school, term: TERM })
    const attended = row.weeks.reduce((n, w) => n + w.attended, 0)
    const eligible = row.weeks.reduce((n, w) => n + w.eligible, 0)
    assert(attended === engine.attendedDays && eligible === engine.eligibleDays, `${row.learner.fullName}: weeks add up to the term total`)
  }

  // A day with one learner still unmarked is not a marked day.
  delete days.find((d) => d.date === '2027-01-22').records.b
  const partial = buildTermWeekSummary({ learners, weeks: buildTermWeeks(days, termInfo.startDate), days, term: TERM })
  assert(partial.marking.part === 1 && partial.marking.none === 0 && partial.marking.soFar === 10, 'and is told apart from a day with no marks at all')
  assert(partial.daysMarked.marked === 9, 'a day with a learner still unmarked is not counted as marked')

  // Nothing marked at all: no rates, nobody "below 80%", no lowest week.
  const blankDays = allDays(today).map((d) => ({ ...d, records: {} }))
  const blank = buildTermWeekSummary({ learners, weeks: buildTermWeeks(blankDays, termInfo.startDate), days: blankDays, term: TERM })
  assert(blank.classRow.percentage === null && blank.lowestWeek === null && blank.belowThreshold.length === 0, 'an unmarked register has no rates and accuses nobody')
  assert(blank.rows[0].weeks[0].state === 'unmarked' && blank.rows[0].weeks[0].text === '·' && !blank.rows[0].weeks[0].low, 'a week nobody marked shows a dot, never 0/5')
  assert(blank.rows[0].weeks[0].eligible === 0 && blank.rows[0].weeks[0].unmarked === 5 && blank.rows[0].hasMarks === false, 'its days are reported as not marked, never as days away')
  assert(blank.daysMarked.marked === 0 && blank.daysMarked.soFar === 10, 'and none of the ten days so far is marked')

  const empty = buildTermWeekSummary({ learners: [], weeks, days, term: TERM })
  assert(empty.rows.length === 0 && empty.classRow.percentage === null && empty.lowestWeek === null, 'an empty class has no rates and no lowest week')
}

if (failures) { console.error(`\n${failures} failed`); process.exit(1) }
console.log('\nregisterWeeksCore: all passed')
