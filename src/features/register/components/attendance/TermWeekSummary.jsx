/**
 * TermWeekSummary — the term on one page, the way the back of the paper
 * register sets it out: every learner's details on the left, then one column
 * for each week of the term (Week 1 … Week 13) holding the days they came out
 * of the school days in that week, then the term total and the rate. The class
 * row underneath says how much of the class came each week.
 *
 * Four figures sit above the table, each one a question a head teacher asks:
 * how is attendance overall, is the register fully marked, who is below the
 * warning level, and which week was the worst.
 *
 * Every number comes from registerWeeksCore, which itself only calls the
 * shared attendance engine once per week — so thirteen boxes add up to the
 * "Present" column, and the "Present" column is the same figure the Register
 * Grid, the print and the exports show.
 *
 * On a phone the names stay pinned, the rate moves next to the name, and the
 * weeks scroll sideways.
 */

import { useMemo } from 'react'
import { ATTENDANCE_STATUSES } from '../../../../utils/attendanceConstants'
import { formatPercent } from '../../../../utils/attendanceCalculator'
import { classPercentageNote, countsMarkedDaysOnly } from '../../../../utils/attendanceMarkingText'
import { buildTermWeekSummary, buildTermWeeks, formatDayMonth } from '../../lib/registerWeeksCore'
import useIsMobile from '../../../../shared/hooks/useIsMobile'

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const GENDER_LABEL = { M: 'Boy', F: 'Girl', other: 'Other' }

function dayMonthLong(dateIso) {
  if (!dateIso) return ''
  return `${Number(dateIso.slice(8, 10))} ${MONTH_NAMES[Number(dateIso.slice(5, 7)) - 1]}`
}

/** 'Bwalya Banda' → 'Bwalya B.' — a pinned column on a phone has no room for more. */
function shortName(fullName) {
  const words = String(fullName || '').trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) return words[0] || ''
  return `${words[0]} ${words[words.length - 1][0]}.`
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

function StatCard({ label, value, hint, tone = null }) {
  return (
    <div className="theme-card border theme-border rounded-radius-md px-3 py-2.5 sm:px-4 sm:py-3.5 min-w-0">
      <p className="theme-text-muted text-xs sm:text-[13px] font-black">{label}</p>
      <p className="theme-text font-black text-xl sm:text-[28px] sm:leading-9 tabular-nums truncate"
        style={tone ? { color: tone } : undefined}>
        {value}
      </p>
      {hint && <p className="theme-text-muted text-xs sm:text-[13px] sm:truncate" title={hint}>{hint}</p>}
    </div>
  )
}

function WeekCell({ tally }) {
  if (tally.state === 'counted') {
    return tally.low ? (
      <span className="inline-block px-1.5 py-0.5 rounded-md font-black bg-red-100 text-red-800">{tally.text}</span>
    ) : tally.text
  }
  const title = tally.state === 'not_enrolled' ? 'Not in the class this week'
    : tally.state === 'unmarked' ? 'Not marked yet'
      : tally.state === 'upcoming' ? 'This week has not started' : 'No school this week'
  return <span className="theme-text-muted" title={title}>{tally.text}</span>
}

export default function TermWeekSummary({ registerHook, policy }) {
  const { roster, termInfo, daysWithRecords } = registerHook
  const isMobile = useIsMobile()

  const learners = useMemo(
    () => [...roster].sort((a, b) => (a.order || 0) - (b.order || 0)),
    [roster],
  )
  const weeks = useMemo(
    () => buildTermWeeks(daysWithRecords, termInfo?.startDate),
    [daysWithRecords, termInfo],
  )
  const summary = useMemo(() => buildTermWeekSummary({
    learners,
    weeks,
    days: daysWithRecords,
    term: { startDate: termInfo?.startDate, endDate: termInfo?.endDate },
    policy,
  }), [learners, weeks, daysWithRecords, termInfo, policy])

  const { daysMarked, marking, classRow, belowThreshold, threshold, lowestWeek, shortWeeks } = summary
  const termOver = daysMarked.total > 0 && daysMarked.soFar === daysMarked.total
  const notFullyMarked = daysMarked.soFar - daysMarked.marked
  const rateHint = classRow.percentage == null ? 'fills in as you mark'
    : !termOver ? 'so far this term'
      : notFullyMarked > 0 && countsMarkedDaysOnly(policy) ? 'of the days marked' : 'for the whole term'
  const daysHint = notFullyMarked > 0
    ? `${plural(notFullyMarked, 'day')} so far not fully marked`
    : termOver
      ? 'every school day is marked'
      : daysMarked.soFar === 0
        ? 'the term has not started'
        : `${plural(daysMarked.total - daysMarked.soFar, 'school day')} still to come`

  const good = ATTENDANCE_STATUSES.present.screenColor
  const bad = ATTENDANCE_STATUSES.absent.screenColor
  const rateTone = (pct) => (pct == null ? undefined : pct < threshold ? bad : good)

  if (!termInfo) return null

  const headCell = 'px-1 py-2 text-center align-bottom'
  const weekHead = (week) => (
    <th key={week.key} scope="col" className={`${headCell} min-w-[46px]`} title={`${week.label} · ${week.rangeLabel}`}>
      <span className="block theme-text text-xs font-black">{week.shortLabel}</span>
      <span className="block theme-text-muted text-[10px] font-bold whitespace-nowrap">{formatDayMonth(week.startDate)}</span>
    </th>
  )
  const stickyName = 'sticky left-0 z-10 theme-card'

  return (
    <section aria-labelledby="term-weeks-title" className="space-y-3">
      <h3 id="term-weeks-title" className="sr-only">Term summary by week</h3>

      <p className="inline-flex flex-wrap gap-x-1.5 theme-bg-subtle theme-text rounded-full px-3 py-1.5 text-xs sm:text-[13px] font-black">
        <span>{termInfo.termLabel || 'Term'} {termInfo.year || termInfo.startDate.slice(0, 4)}</span>
        <span aria-hidden="true">·</span>
        <span>{dayMonthLong(termInfo.startDate)} to {dayMonthLong(termInfo.endDate)} {termInfo.endDate.slice(0, 4)}</span>
        <span aria-hidden="true">·</span>
        <span>{plural(weeks.length, 'week')}</span>
        <span aria-hidden="true">·</span>
        <span>{plural(daysMarked.total, 'school day')}</span>
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5">
        <StatCard
          label="Class attendance"
          value={classRow.percentage == null ? '—' : formatPercent(classRow.percentage)}
          hint={rateHint}
        />
        <StatCard
          label="Days marked"
          value={`${daysMarked.marked} of ${daysMarked.total}`}
          hint={daysHint}
        />
        <StatCard
          label={`Below ${threshold}%`}
          value={plural(belowThreshold.length, 'learner')}
          tone={belowThreshold.length ? bad : null}
          hint={belowThreshold.length
            ? belowThreshold.slice(0, 2)
              .map((r) => `${r.learner.fullName}, ${formatPercent(r.totals.attendancePercentage)}`)
              .join(' · ') + (belowThreshold.length > 2 ? ` · and ${belowThreshold.length - 2} more` : '')
            : classRow.percentage == null ? 'fills in as you mark' : 'nobody below the warning level'}
        />
        <StatCard
          label="Lowest week"
          value={lowestWeek ? `Week ${lowestWeek.weekNumber}` : '—'}
          hint={lowestWeek ? `${Math.round(lowestWeek.percentage)}% of the class came` : 'no week marked yet'}
        />
      </div>

      {learners.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-lg p-8 text-center">
          <p className="theme-text font-black">No learners on this register yet.</p>
          <p className="theme-text-muted text-sm mt-1">Add learners on the Class List and they appear here.</p>
        </div>
      ) : (
        <>
          <div className="theme-card border theme-border rounded-radius-lg overflow-x-auto">
            <table className="w-full border-collapse text-xs theme-text tabular-nums" data-testid="term-week-table">
              <thead>
                <tr className="border-b theme-border">
                  {!isMobile && <th scope="col" className={`${headCell} w-10 theme-text-muted text-[11px] font-black`}>No.</th>}
                  <th scope="col" className={`${stickyName} px-3 py-2 text-left align-bottom theme-text-muted text-[11px] font-black min-w-[118px]`}>Learner</th>
                  {isMobile ? (
                    <th scope="col" className={`${headCell} min-w-[52px] theme-text-muted text-[11px] font-black`}>Rate</th>
                  ) : (
                    <>
                      <th scope="col" className="px-2 py-2 text-left align-bottom theme-text-muted text-[11px] font-black whitespace-nowrap">Adm. no.</th>
                      <th scope="col" className="px-2 py-2 text-left align-bottom theme-text-muted text-[11px] font-black">Gender</th>
                    </>
                  )}
                  {weeks.map(weekHead)}
                  {!isMobile && (
                    <>
                      <th scope="col" className={`${headCell} px-2 theme-text-muted text-[11px] font-black`}>Present</th>
                      <th scope="col" className={`${headCell} px-2 theme-text-muted text-[11px] font-black`}>Rate</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((row, i) => {
                  const { learner, totals } = row
                  const hasFigure = row.hasMarks && totals.eligibleDays > 0
                  const rate = (
                    <span className="font-black" style={{ color: rateTone(totals.attendancePercentage) }}>
                      {hasFigure ? formatPercent(totals.attendancePercentage) : '—'}
                    </span>
                  )
                  return (
                    <tr key={learner.id} className="border-b theme-border last:border-b-0">
                      {!isMobile && <td className="px-1 py-2 text-center theme-text-muted">{i + 1}</td>}
                      <th scope="row" title={learner.fullName}
                        className={`${stickyName} px-3 py-2 text-left font-bold whitespace-nowrap text-[13px]`}>
                        {isMobile ? shortName(learner.fullName) : learner.fullName}
                      </th>
                      {isMobile ? (
                        <td className="px-1 py-2 text-center">{rate}</td>
                      ) : (
                        <>
                          <td className="px-2 py-2 theme-text-muted whitespace-nowrap">{learner.admissionNumber || '—'}</td>
                          <td className="px-2 py-2 theme-text-muted">{GENDER_LABEL[learner.gender] || '—'}</td>
                        </>
                      )}
                      {row.weeks.map((tally, w) => (
                        <td key={weeks[w].key} className="px-0.5 py-2 text-center whitespace-nowrap">
                          <WeekCell tally={tally} />
                        </td>
                      ))}
                      {!isMobile && (
                        <>
                          <td className="px-2 py-2 text-center font-black whitespace-nowrap">
                            {hasFigure ? `${totals.attendedDays}/${totals.eligibleDays}` : '—'}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap">{rate}</td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 theme-border font-black">
                  {!isMobile && <td />}
                  <th scope="row" className={`${stickyName} px-3 py-2.5 text-left text-[13px]`}>Class</th>
                  {isMobile ? (
                    <td className="px-1 py-2.5 text-center">
                      {classRow.percentage == null ? '—' : formatPercent(classRow.percentage)}
                    </td>
                  ) : (<><td /><td /></>)}
                  {classRow.weeks.map((w) => (
                    <td key={w.weekNumber} className="px-0.5 py-2.5 text-center whitespace-nowrap">
                      {w.percentage == null ? <span className="theme-text-muted">–</span> : `${Math.round(w.percentage)}%`}
                    </td>
                  ))}
                  {!isMobile && (
                    <>
                      <td className="px-2 py-2.5 text-center whitespace-nowrap">
                        {classRow.hasMarks && classRow.eligible > 0 ? `${classRow.attended}/${classRow.eligible}` : '—'}
                      </td>
                      <td className="px-2 py-2.5 text-center whitespace-nowrap">
                        {classRow.percentage == null ? '—' : formatPercent(classRow.percentage)}
                      </td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="theme-text text-xs sm:text-[13px] font-bold">{classPercentageNote(marking, policy)}</p>

          <p className="theme-text-muted text-xs sm:text-[13px]">
            {isMobile && 'Swipe the table to see every week. Names stay in place. '}
            Each box shows the days a learner came that week, out of {countsMarkedDaysOnly(policy) ? 'the days marked' : 'its school days'}.
            {shortWeeks.length > 0 && ` Shorter weeks: ${shortWeeks
              .map((w) => `Week ${w.weekNumber} (${plural(w.schoolDays, 'day')})`).join(', ')}.`}
          </p>
        </>
      )}
    </section>
  )
}
