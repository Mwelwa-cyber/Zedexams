/**
 * registerWeeksCore — the term laid out the way the paper register lays it out:
 * Week 1, Week 2 … to the last week, and inside each week Monday to Friday.
 *
 * Pure module (no React / Firebase / DOM); the node suite covers it directly.
 *
 * WHY WEEKS. The register a Zambian class teacher fills in by hand is ruled by
 * week, not by month: thirteen blocks for a thirteen-week term, five boxes in
 * each. The Register Grid and the Term Summary both read this module so the
 * screen has the same shape as the book, and so "Week 7" means the same seven
 * days on both tabs.
 *
 * WHAT A SLOT IS. A week always shows its five weekdays, including the ones
 * nobody teaches on — a public holiday is a box with an H in it, not a missing
 * column, because a missing column makes Tuesday look like Monday. So each
 * weekday is a SLOT, and a slot says what kind of day it is:
 *
 *   school   — a register day (teaching, half or optional day)
 *   holiday  — a public holiday from the school calendar
 *   closed   — the school is shut (mid-term break, a closure, a day switched off)
 *   outside  — the term had not started yet, or had already ended
 *
 * Saturday and Sunday appear only when the school made one a register day.
 *
 * NO ARITHMETIC OF ITS OWN. Every count here comes from computeLearnerTotals,
 * the engine the grid totals, the prints and the exports already use, called
 * once per week instead of once per term. Thirteen weekly figures therefore
 * add up to the term figure by construction, never by coincidence.
 */

import { DAY_CLASSIFICATIONS, resolveAttendancePolicy } from '../../../utils/attendanceConstants.js'
import { addDaysIso, mondayOf } from '../../../utils/attendanceCalendarResolver.js'
import { computeLearnerTotals, countMarkedDays, learnerEligibilityWindow } from '../../../utils/attendanceCalculator.js'

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A week is flagged when a learner came on 60% of its days or fewer. */
export const LOW_WEEK_RATIO = 0.6

/** '2027-01-11' → '11 Jan'. */
export function formatDayMonth(dateIso) {
  if (!dateIso) return ''
  return `${Number(dateIso.slice(8, 10))} ${MONTH_SHORT[Number(dateIso.slice(5, 7)) - 1] || ''}`.trim()
}

/**
 * Which week of the term a date falls in (1-based), counted in Mondays from
 * the term's first week. Null when either date is missing.
 */
export function weekNumberOf(dateIso, termStartDate) {
  if (!dateIso || !termStartDate) return null
  const ms = new Date(`${mondayOf(dateIso)}T00:00:00Z`) - new Date(`${mondayOf(termStartDate)}T00:00:00Z`)
  const n = Math.round(ms / (7 * 86400000)) + 1
  return n >= 1 ? n : null
}

function isRegisterDay(day) {
  return Boolean(day && DAY_CLASSIFICATIONS[day.classification]?.markable)
}

function slotFor(date, day) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  const base = {
    date,
    weekday,
    weekdayLabel: WEEKDAY_SHORT[weekday],
    dayOfMonth: Number(date.slice(8, 10)),
    label: `${WEEKDAY_SHORT[weekday]} ${Number(date.slice(8, 10))}`,
    day: day || null,
    markable: Boolean(day?.markable),
    isFuture: Boolean(day?.isFuture),
    isToday: Boolean(day?.isToday),
  }
  if (!day) return { ...base, kind: 'outside', note: 'Outside the term' }
  if (isRegisterDay(day)) return { ...base, kind: 'school', note: '' }
  if (day.holidayName) return { ...base, kind: 'holiday', note: day.holidayName }
  return { ...base, kind: 'closed', note: day.closureLabel || 'No school' }
}

/**
 * Every week of the term, Monday-based, numbered from the term's first week.
 *
 * @param {Array}  days           the full term day list (buildTermDays shape;
 *                                `records` attached or not — it is carried through)
 * @param {string} termStartDate  ISO date the term opens on
 * @returns {Array<{ key, weekNumber, label, shortLabel, startDate, endDate,
 *                   rangeLabel, slots, schoolDays }>}
 */
export function buildTermWeeks(days, termStartDate) {
  const list = Array.isArray(days) ? days.filter((d) => d?.date) : []
  if (!list.length) return []
  const byDate = new Map(list.map((d) => [d.date, d]))
  const firstDate = list[0].date
  const lastDate = list[list.length - 1].date
  const firstMonday = mondayOf(termStartDate || firstDate)

  const weeks = []
  // Hard cap of 60 weeks guards against a bad custom range looping forever.
  for (let i = 0, monday = firstMonday; i < 60 && monday <= lastDate; i += 1, monday = addDaysIso(monday, 7)) {
    const slots = []
    for (let offset = 0; offset < 7; offset += 1) {
      const date = addDaysIso(monday, offset)
      const day = byDate.get(date) || null
      const weekend = offset >= 5
      // Weekends are columns only when the school turned one into a register day.
      if (weekend && !isRegisterDay(day)) continue
      slots.push(slotFor(date, day))
    }
    const inTerm = slots.filter((s) => s.kind !== 'outside')
    if (!inTerm.length) continue
    const schoolDays = slots.filter((s) => s.kind === 'school').map((s) => s.day)
    const weekNumber = weeks.length + 1
    weeks.push({
      key: monday,
      weekNumber,
      label: `Week ${weekNumber}`,
      shortLabel: `Wk ${weekNumber}`,
      startDate: inTerm[0].date,
      endDate: inTerm[inTerm.length - 1].date,
      rangeLabel: `${formatDayMonth(inTerm[0].date)} to ${formatDayMonth(inTerm[inTerm.length - 1].date)}`,
      slots,
      schoolDays,
    })
  }
  return weeks
}

/**
 * The week to open on: the one holding today; else the latest week that has a
 * day which can already be marked; else the first week (term not started).
 */
export function defaultWeekIndex(weeks, todayIso) {
  if (!Array.isArray(weeks) || !weeks.length) return 0
  if (todayIso) {
    const current = weeks.findIndex((w) => todayIso >= w.key && todayIso <= addDaysIso(w.key, 6))
    if (current !== -1) return current
  }
  for (let i = weeks.length - 1; i >= 0; i -= 1) {
    if (weeks[i].schoolDays.some((d) => d.markable)) return i
  }
  return 0
}

/**
 * Keep a window of `size` consecutive weeks that contains `index`, without
 * running off either end of the term.
 */
export function weekWindowStart(index, size, total) {
  const span = Math.max(1, Math.min(size, total))
  return Math.max(0, Math.min(index, total - span))
}

/**
 * One learner's week: the days they came out of the days they could have.
 *
 * state:
 *   'counted'       — text is 'attended/eligible'
 *   'unmarked'      — the week has passed (or begun) and nothing is marked for
 *                     this learner yet. The box shows a dot, not "0/5":
 *                     unmarked is not absent, and by the percentage rule
 *                     (attendanceConstants) those days are not in `eligible`.
 *                     Only a term locked under the old rule still counts them.
 *   'not_enrolled'  — the learner was not in the class that week (N/A)
 *   'upcoming'      — no day of the week can be marked yet
 *   'closed'        — the week has no school day at all
 *
 * `marked` is how many of the learner's days in the week carry any mark.
 */
export function learnerWeekTally({ learner, week, term, policy }) {
  const markable = week.schoolDays.filter((d) => d.markable)
  if (!week.schoolDays.length) return { state: 'closed', text: '–', attended: 0, eligible: 0, unmarked: 0, marked: 0, low: false }
  if (!markable.length) return { state: 'upcoming', text: '–', attended: 0, eligible: 0, unmarked: 0, marked: 0, low: false }

  const window = learnerEligibilityWindow(learner, term)
  const enrolledDays = window
    ? markable.filter((d) => d.date >= window.start && d.date <= window.end).length
    : 0
  const totals = computeLearnerTotals({ learner, days: markable, term, policy })
  const marked = enrolledDays - totals.unmarkedDays
  if (!enrolledDays || (totals.eligibleDays <= 0 && marked > 0)) {
    return { state: 'not_enrolled', text: 'N/A', attended: 0, eligible: 0, unmarked: totals.unmarkedDays, marked, low: false }
  }
  const attended = totals.attendedDays
  const eligible = totals.eligibleDays
  if (marked <= 0) {
    return { state: 'unmarked', text: '·', attended, eligible, unmarked: totals.unmarkedDays, marked: 0, low: false }
  }
  return {
    state: 'counted',
    text: `${attended}/${eligible}`,
    attended,
    eligible,
    unmarked: totals.unmarkedDays,
    marked,
    low: eligible > 0 && attended / eligible <= LOW_WEEK_RATIO,
  }
}

function percentage(attended, eligible) {
  return eligible > 0 ? (attended / eligible) * 100 : null
}

/**
 * The whole Term Summary table: one row per learner with a tally per week and
 * the term total, plus the class row underneath and the four headline figures.
 *
 * `days` and `weeks` must come from the same day list (records attached).
 */
export function buildTermWeekSummary({
  learners = [], weeks = [], days = [], term = null, policy: policyOverrides,
} = {}) {
  const policy = resolveAttendancePolicy(policyOverrides)
  const roster = Array.isArray(learners) ? learners : []
  const schoolDays = (Array.isArray(days) ? days : []).filter(isRegisterDay)
  const markable = schoolDays.filter((d) => d.markable)

  // `hasMarks` gates every rate: a learner (or a week, or a class) with no
  // mark at all has nothing to say, and "0%" would read as "never came".
  const rows = roster.map((learner) => {
    const weekTallies = weeks.map((week) => learnerWeekTally({ learner, week, term, policy }))
    return {
      learner,
      weeks: weekTallies,
      totals: computeLearnerTotals({ learner, days: markable, term, policy }),
      hasMarks: weekTallies.some((t) => t.marked > 0),
    }
  })

  const classWeeks = weeks.map((week, i) => {
    let attended = 0
    let eligible = 0
    let marked = 0
    for (const row of rows) {
      attended += row.weeks[i].attended
      eligible += row.weeks[i].eligible
      marked += row.weeks[i].marked
    }
    return {
      weekNumber: week.weekNumber, attended, eligible, marked,
      percentage: marked > 0 ? percentage(attended, eligible) : null,
    }
  })

  let attended = 0
  let eligible = 0
  for (const row of rows) {
    attended += row.totals.attendedDays
    eligible += row.totals.eligibleDays
  }
  const anyMarks = rows.some((r) => r.hasMarks)

  const belowThreshold = rows
    .filter((r) => r.hasMarks && r.totals.attendancePercentage != null
      && r.totals.attendancePercentage < policy.warningThresholdPercent)
    .sort((a, b) => a.totals.attendancePercentage - b.totals.attendancePercentage)

  const counted = classWeeks.filter((w) => w.percentage != null)
  const lowestWeek = counted.length
    ? counted.reduce((low, w) => (w.percentage < low.percentage ? w : low))
    : null

  // A day is "marked" when nobody who should be on it is still unmarked.
  let fullyMarked = 0
  for (const day of markable) {
    const onDay = roster.filter((l) => {
      const window = learnerEligibilityWindow(l, term)
      return window && day.date >= window.start && day.date <= window.end
    })
    if (onDay.length && onDay.every((l) => day.records?.[l.id]?.status)) fullyMarked += 1
  }

  const fullWeek = weeks.reduce((max, w) => Math.max(max, w.schoolDays.length), 0)
  const shortWeeks = weeks
    .filter((w) => w.schoolDays.length > 0 && w.schoolDays.length < fullWeek)
    .map((w) => ({ weekNumber: w.weekNumber, schoolDays: w.schoolDays.length }))

  return {
    rows,
    classRow: {
      weeks: classWeeks, attended, eligible, hasMarks: anyMarks,
      percentage: anyMarks ? percentage(attended, eligible) : null,
    },
    belowThreshold,
    threshold: policy.warningThresholdPercent,
    lowestWeek,
    daysMarked: {
      marked: fullyMarked,
      soFar: markable.length,
      total: schoolDays.length,
    },
    // The same days, told apart: no marks at all, or only some learners.
    marking: countMarkedDays({ learners: roster, days: markable, term }),
    shortWeeks,
  }
}
