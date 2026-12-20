// Record of Work — planned-vs-actual comparison states (pure, unit-testable).
//
// Phase 2 of the Record of Work thread: derive a per-week comparison state from
// what the teacher RECORDED (coverage) and where the week sits against the live
// School Calendar. States are computed at render time — never stored on the
// document — and the teacher's recorded coverage always outranks anything
// date-derived (a planned topic alone never marks a week as taught).
//
// Indicators are text + icon, never colour alone (statutory-record review).
//
// Run tests: npm run test:record-of-work-status

/**
 * Where "now" sits relative to a record's term, as a comparable week number:
 *   - the live week number when the record IS the current term + year
 *     (0 when that term hasn't opened yet — forecastWeek.inTerm === false)
 *   - Infinity for a past term/year (every week is due)
 *   - 0 for a future term/year (no week is due yet)
 *   - null when the calendar can't place today (no date-derived states at all)
 *
 * @param {{term:number|string, year:number|string}} header  record header
 * @param {{year:number, termNumber:number, weekNumber:number}|null} forecastWeek
 *        getCurrentForecastWeek() result
 */
export function currentWeekForRecord(header, forecastWeek) {
  if (!forecastWeek || !Number.isInteger(forecastWeek.weekNumber)) return null
  // Blank strings coerce to 0 via Number(''), so require non-empty raw values.
  const rawYear = String(header?.year ?? '').trim()
  const rawTerm = String(header?.term ?? '').trim()
  if (!rawYear || !rawTerm) return null
  const recYear = Number(rawYear)
  const recTerm = Number(rawTerm)
  if (!Number.isFinite(recYear) || !Number.isFinite(recTerm)) return null
  const nowYear = Number(forecastWeek.year)
  const nowTerm = Number(forecastWeek.termNumber)
  if (recYear === nowYear && recTerm === nowTerm) {
    // In the holidays the calendar points at week 1 of the coming term, but
    // that term hasn't opened — nothing in it is due yet.
    return forecastWeek.inTerm === false ? 0 : forecastWeek.weekNumber
  }
  if (recYear < nowYear || (recYear === nowYear && recTerm < nowTerm)) return Infinity
  return 0
}

/**
 * The comparison state for one week row. Recorded coverage wins; date-derived
 * states apply only when nothing is recorded yet.
 *
 *   completed    coverage 'full'    — completed as planned
 *   partial      coverage 'partial' — partially covered, review
 *   not-covered  coverage 'none'    — recorded as not covered
 *   due          no coverage, this is the live week
 *   overdue      no coverage, the week has passed
 *   future       no coverage, the week hasn't arrived
 *   pending      no coverage and no calendar context (never guessed)
 *
 * @param {{week, coverage}} w         record week row
 * @param {number|null} currentWeek    currentWeekForRecord() result
 */
export function weekComparisonStatus(w, currentWeek) {
  const coverage = String(w?.coverage || '').trim()
  if (coverage === 'full') return 'completed'
  if (coverage === 'partial') return 'partial'
  if (coverage === 'none') return 'not-covered'
  const weekNum = Number(w?.week)
  if (currentWeek == null || !Number.isFinite(weekNum)) return 'pending'
  if (weekNum === currentWeek) return 'due'
  if (weekNum < currentWeek) return 'overdue'
  return 'future'
}

/** Text + icon per state (never colour alone). `tone` keys the chip styling. */
export const WEEK_STATUS_META = {
  completed: { icon: '✅', label: 'Completed as planned', tone: 'good' },
  partial: { icon: '🟡', label: 'Partially covered — review', tone: 'warn' },
  'not-covered': { icon: '❗', label: 'Not covered', tone: 'bad' },
  due: { icon: '🔵', label: 'Due this week', tone: 'info' },
  overdue: { icon: '🔴', label: 'Overdue — not recorded', tone: 'bad' },
  future: { icon: '⚪', label: 'Not yet due', tone: 'muted' },
  pending: { icon: '⚪', label: 'Not recorded', tone: 'muted' },
}

/**
 * The week a "Record of Work is behind" deep-link should open: the OLDEST week
 * that is due (or overdue) with nothing recorded yet — not simply today's week,
 * since an earlier unrecorded week is usually the real cause of the behind
 * status. Returns null when nothing is due-and-unrecorded or when there's no
 * calendar context (recorded coverage always outranks date-derived states, so a
 * 'partial'/'none' week is already recorded and never targeted).
 */
export function oldestDueIncompleteWeek(weeks, currentWeek) {
  if (currentWeek == null) return null
  let oldest = null
  for (const w of Array.isArray(weeks) ? weeks : []) {
    const status = weekComparisonStatus(w, currentWeek)
    if (status !== 'due' && status !== 'overdue') continue
    const n = Number(w.week)
    if (oldest == null || n < oldest) oldest = n
  }
  return oldest
}

/**
 * Term coverage rollup (Phase 3 slice 3) — planned vs actually-recorded
 * coverage across the term, for a compact Dashboard summary.
 *
 * Semantics (statutory-record review):
 *   - Denominator = DUE teaching weeks with planned work: week ≤ currentWeek
 *     AND (a planned topic exists OR the teacher recorded coverage). A due week
 *     with nothing planned and nothing recorded is not counted as missed, and
 *     future weeks are never counted — only reported separately.
 *   - covered  = recorded 'full'   · partial = recorded 'partial'
 *   - behind   = the rest of the denominator ('none' + due-but-unrecorded)
 *   - Completion comes ONLY from recorded coverage — never inferred from
 *     lesson-plan/worksheet creation or a passed date.
 * Returns null when there's no calendar context or nothing is due yet, so the
 * Dashboard shows nothing rather than a guessed 0%.
 */
export function termCoverageSummary(weeks, currentWeek) {
  if (currentWeek == null) return null
  const list = Array.isArray(weeks) ? weeks : []
  let covered = 0
  let partial = 0
  let behind = 0
  let future = 0
  for (const w of list) {
    const status = weekComparisonStatus(w, currentWeek)
    if (status === 'future') { future += 1; continue }
    if (status === 'pending') continue
    const hasPlan = Boolean(String(w?.topic || '').trim())
    const recorded = status === 'completed' || status === 'partial' || status === 'not-covered'
    if (!hasPlan && !recorded) continue // due, nothing planned, nothing recorded — not "missed"
    if (status === 'completed') covered += 1
    else if (status === 'partial') partial += 1
    else behind += 1 // recorded 'none', or planned work still unrecorded (due/overdue)
  }
  const due = covered + partial + behind
  if (due === 0) return null
  return {
    due,
    covered,
    partial,
    behind,
    future,
    percent: Math.round((covered / due) * 100),
  }
}

/**
 * Compact "what needs attention" summary for the studio header:
 * how many past weeks still have nothing recorded, and how many were partial.
 * Returns '' when there's nothing to flag (or no calendar context).
 */
export function recordAttentionSummary(weeks, currentWeek) {
  if (currentWeek == null) return ''
  const list = Array.isArray(weeks) ? weeks : []
  const overdue = list.filter((w) => weekComparisonStatus(w, currentWeek) === 'overdue').length
  const partial = list.filter((w) => weekComparisonStatus(w, currentWeek) === 'partial').length
  const bits = []
  if (overdue > 0) bits.push(`${overdue} past week${overdue === 1 ? '' : 's'} not recorded yet`)
  if (partial > 0) bits.push(`${partial} partially covered`)
  return bits.join(' · ')
}
