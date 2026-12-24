import { useState, useEffect } from 'react'
import {
  MOE_CALENDAR,
  daysUntil,
  fmtDate,
  getActiveTerm,
  getCurrentForecastWeek,
  getNextTerm,
  getTermStatus,
  getTermWeeks,
} from '../../../utils/moeCalendar'
import { teachingDaysLeft } from '../../../shared/utils/dashboardV2Data'
import './schoolCalendar.css'

/** The year to open on: the active term's, else the next term's (in December
 *  that is next year), else today's year or 2026. */
function detectCurrentYear() {
  const current = getActiveTerm() ?? getNextTerm()
  if (current) return current.year
  const y = new Date().getFullYear()
  return MOE_CALENDAR[y] ? y : 2026
}

/** Initialise the selected term index for a given year. */
function detectCurrentTerm(year) {
  const active = getActiveTerm()
  if (active && active.year === year) return active.termIndex
  // Not currently in a term: pick the first one still to come.
  const terms = MOE_CALENDAR[year]?.terms ?? []
  const upcomingIdx = terms.findIndex((t) => getTermStatus(t) === 'upcoming')
  return upcomingIdx !== -1 ? upcomingIdx : 0
}

const days = (n, noun = 'day') => `${n} ${noun}${n === 1 ? '' : 's'}`

const STATUS_LABEL = { active: 'Now', upcoming: 'Coming up', past: 'Finished' }

function StatusBadge({ status }) {
  return <span className={`sc-pill is-${status}`}>{STATUS_LABEL[status]}</span>
}

/** "Week 5 of 13 · 41 teaching days left", from the same helpers Home uses. */
function weekLine(year, term) {
  const week = getCurrentForecastWeek()
  if (!week?.inTerm || week.year !== year || week.termNumber !== term.number) return ''
  const total = getTermWeeks(year, term.number).length
  const left = teachingDaysLeft(term)
  return [
    total ? `Week ${week.weekNumber} of ${total}` : `Week ${week.weekNumber}`,
    Number.isFinite(left) ? `${days(left, 'teaching day')} left` : '',
  ].filter(Boolean).join(' · ')
}

function CountdownChip({ term, status }) {
  if (status === 'past') return null

  if (status === 'upcoming') {
    const d = daysUntil(term.open)
    return <span className="sc-count">{d === 1 ? 'Opens tomorrow' : `Opens in ${days(d)}`}</span>
  }

  const d = daysUntil(term.close)
  // pct uses residentDays (the full calendar span, same as LearnerCalendar)
  // so it agrees with the calendar-day delta d. Using workingDays here mixes
  // units and clamps the bar to 0% for the first ~4 weeks of a term.
  const pct = Math.max(0, Math.min(100, Math.round(((term.residentDays - d) / term.residentDays) * 100)))
  return (
    <span className="sc-count">
      <span className="sc-count-row">
        <span>{d === 0 ? 'Closes today' : `${days(d)} left`}</span>
        <span className="sc-muted">{`${pct}% elapsed`}</span>
      </span>
      <span className="sc-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
    </span>
  )
}

function holidayWhen(date) {
  const delta = daysUntil(date)
  if (delta === 0) return 'Today'
  if (delta === 1) return 'Tomorrow'
  return fmtDate(date, 'day')
}

function HolidayList({ holidays, past }) {
  const shown = past
    ? holidays
    : holidays.filter((h) => daysUntil(h.date) >= 0).sort((a, b) => daysUntil(a.date) - daysUntil(b.date))

  if (shown.length === 0) {
    return <p className="sc-muted" style={{ margin: 0 }}>No more public holidays this term.</p>
  }
  return (
    <div>
      {shown.map((h) => (
        <div key={h.date + h.name} className="sc-row is-holiday">
          <span>{h.name}</span>
          <span>{past ? fmtDate(h.date, 'day') : holidayWhen(h.date)}</span>
        </div>
      ))}
    </div>
  )
}

function TermCard({ year, term, index, isSelected, onClick }) {
  const status = getTermStatus(term)
  const week = weekLine(year, term)
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onClick}
      className={`sc-term sc-term-${index + 1} ${isSelected ? 'is-on' : ''}`}
    >
      <span className="sc-term-top">
        <span>
          <span className="sc-term-no">Term {index + 1}</span>
          <span className="sc-term-name">{term.name}</span>
        </span>
        <StatusBadge status={status} />
      </span>
      {week ? <span className="sc-week">{week}</span> : null}

      <span className="sc-facts">
        {[
          ['Opens', fmtDate(term.open, 'short')],
          ['Closes', fmtDate(term.close, 'short')],
          ['Working days', term.workingDays],
          ['Holiday after', days(term.holidayLength)],
        ].map(([label, value]) => (
          <span key={label}>
            <span className="sc-k">{label}</span>
            <span className="sc-v">{value}</span>
          </span>
        ))}
      </span>

      <CountdownChip term={term} status={status} />
    </button>
  )
}

function InfoRow({ label, value }) {
  return (
    <div className="sc-row">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}

export default function SchoolCalendar() {
  const [year, setYear] = useState(detectCurrentYear)
  const [termIdx, setTermIdx] = useState(() => detectCurrentTerm(detectCurrentYear()))

  // Re-detect term when year changes.
  useEffect(() => {
    setTermIdx(detectCurrentTerm(year))
  }, [year])

  // detectCurrentYear() always resolves to a year present in MOE_CALENDAR, so
  // this never reads `.terms` off undefined even if `year` drifts out of range.
  const yearData = MOE_CALENDAR[year] || MOE_CALENDAR[detectCurrentYear()]
  const terms = yearData.terms
  const selected = terms[termIdx]
  const status = getTermStatus(selected)
  const total = (key) => terms.reduce((sum, t) => sum + t[key], 0)

  return (
    <div className="moe-calendar sc-cal">
      <header className="sc-head">
        <div className="sc-head-row">
          <div>
            <h1>School Calendar</h1>
            <p>Ministry of Education dates for early childhood, primary and secondary</p>
          </div>
          <p className="sc-today">
            Today: {new Date().toLocaleDateString('en-ZM', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>

        <div className="sc-years" role="group" aria-label="Year">
          {Object.keys(MOE_CALENDAR).map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={+y === year}
              onClick={() => setYear(+y)}
              className={`sc-year ${+y === year ? 'is-on' : ''}`}
            >
              {y}
            </button>
          ))}
        </div>
      </header>

      <div className="sc-terms">
        {terms.map((term, i) => (
          <TermCard
            key={term.id}
            year={year}
            term={term}
            index={i}
            isSelected={termIdx === i}
            onClick={() => setTermIdx(i)}
          />
        ))}
      </div>

      <section className="sc-panel" aria-label={`Term ${termIdx + 1} in full`}>
        <div className="sc-panel-head">
          <h2>Term {termIdx + 1}, {year}</h2>
          <StatusBadge status={status} />
        </div>

        <div className="sc-cols">
          <div>
            <h3>Term dates</h3>
            <div>
              <InfoRow label="Opens" value={fmtDate(selected.open, 'short')} />
              <InfoRow label="Closes" value={fmtDate(selected.close, 'short')} />
              <InfoRow label="Resident days" value={selected.residentDays} />
              <InfoRow label="Working days" value={selected.workingDays} />
              <InfoRow label="Holiday after" value={days(selected.holidayLength)} />
            </div>
            <h3>Early childhood mid-term break</h3>
            <div>
              <InfoRow label="Starts" value={fmtDate(selected.eceMidStart, 'short')} />
              <InfoRow label="Ends" value={fmtDate(selected.eceMidEnd, 'short')} />
            </div>
          </div>

          <div>
            <h3>{status === 'past' ? 'Public holidays' : 'Coming public holidays'}</h3>
            <HolidayList holidays={selected.holidays} past={status === 'past'} />
          </div>
        </div>

        <div className="sc-foot">
          <span><strong>{total('residentDays')}</strong> resident days in {year}</span>
          <span><strong>{total('workingDays')}</strong> working days in {year}</span>
          <span className="sc-muted">From the Ministry of Education calendar, 2026 to 2030</span>
        </div>
      </section>
    </div>
  )
}
