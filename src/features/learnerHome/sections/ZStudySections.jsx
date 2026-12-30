/**
 * Two blocks of the Z-Study Home (mockup, 2026-12): Today's plan and the
 * Study tools.
 *
 * TODAY'S PLAN is three rows — read, practise, one past-paper section —
 * built by `buildTodayPlan` (zStudyHomeCore), picked for this learner. Each
 * row may carry a `why` line (what it was picked from), and the card a note
 * (`planNote`) that says so and why the rows are shorter in the evening.
 * A row shows Done only when
 * something of its kind was finished today; the learner cannot tick one by
 * hand. The whole of a row that is not done answers a tap (its one Start
 * button is stretched over it), and a done row keeps a quiet way back in.
 * A row for the note the Continue card already shows says "the note above"
 * instead of its title again, and is not the row a closed card shows while
 * another is left.
 *
 * The count says how many are done and the suggested minutes still left. On a
 * phone it has its own line, with a mark for each row that fills in green.
 *
 * On a phone the card shows the next row not yet done, with "See all 3"
 * to open the rest, so the plan never pushes Home past two screens. Until the
 * learner's work has loaded (`loading`) the rows are grey bars: "0 of 3 done"
 * over a generic plan would be untrue, and then change under their finger.
 *
 * Under the three rows, "From your timetable" lists today's study slots from
 * the learner's own My timetable (`slots`, from useTimetableToday). They carry
 * NO tick and are not counted in "N of 3 done" or the minutes: a slot is a
 * time the learner planned, and nothing records whether they studied in it.
 * On a phone the closed card shows only the slot that is on now or next, and
 * no heading over nothing once the day's last slot has passed (`is-over`).
 * Each slot opens its own topic, or its subject when that topic has no page.
 *
 * STUDY TOOLS are doors to screens that exist today. The mockup's My
 * timetable and Focus room are their own builds and join this grid when they
 * ship; until then the tools are Study a topic (Notes), Take a quiz, the
 * Study Plan and the exam timetable.
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { capture } from '../../../utils/analytics'
import { formatTime, loadSlotTopics, slotPath } from '../../studyTimetable'
import { SectionSkeleton } from '../components/LearnerPrimitives'
import { planMinutesLeft } from '../lib/zStudyHomeCore'

const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
)
const TickIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
)

function PlanRow({ row, isNext, above, onStart }) {
  const detail = above ? 'Read the note above' : row.detail
  return (
    <li className={`zs-plan-row${row.done ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}>
      <span className="zs-plan-mark" aria-hidden="true">
        {row.done ? <span className="zs-plan-tick"><TickIcon /></span> : <span className="zs-plan-ring" />}
      </span>
      <span className="zs-plan-text">
        <span className="zs-plan-title">{row.title}</span>
        <span className="zs-plan-detail">{row.mins ? `${detail} · ${row.mins}\u00a0min` : detail}</span>
      </span>
      {row.why && <span className="zs-plan-why">{row.why}</span>}
      {row.done ? (
        <span className="zs-plan-end">
          <span className="zs-plan-done">Done</span>
          <Link className="zs-plan-again" to={row.to} aria-label={`Open again: ${row.detail}`}>Open again</Link>
        </span>
      ) : (
        <button
          type="button"
          className={`lhx-btn lhx-btn-sm ${isNext ? 'lhx-btn-primary' : 'lhx-btn-second'} zs-plan-start`}
          onClick={() => onStart(row)}
          aria-label={`Start: ${row.detail}`}
        >
          Start<ArrowIcon />
        </button>
      )}
    </li>
  )
}

function TimetableSlots({ slots, subjectLabel, grade }) {
  const hasSlots = Array.isArray(slots) && slots.length > 0
  // Which topics have a page. Read only when there is a slot to link; until
  // then, and if it cannot be read, a slot opens its subject.
  const [topicSubjects, setTopicSubjects] = useState([])
  useEffect(() => {
    if (!hasSlots || !grade) return undefined
    let live = true
    loadSlotTopics(grade).then((t) => { if (live) setTopicSubjects(t) }).catch(() => {})
    return () => { live = false }
  }, [hasSlots, grade])

  if (!hasSlots) return null
  const over = !slots.some((slot) => slot.when === 'now' || slot.when === 'next')
  return (
    <div className={`zs-plan-tt${over ? ' is-over' : ''}`}>
      <h3 className="zs-plan-tt-title">From your timetable</h3>
      <ul className="zs-plan-tt-list">
        {slots.map((slot) => {
          const label = subjectLabel ? subjectLabel(slot.subject) : slot.subject
          const time = `${formatTime(slot.start)} to ${formatTime(slot.end)}`
          const marker = slot.when === 'now' ? 'Now' : slot.when === 'next' ? 'Next' : null
          return (
            <li key={`${slot.id}-${slot.start}`} className={`zs-plan-tt-item is-${slot.when}`}>
              <Link
                className={`zs-plan-tt-row is-${slot.when}`}
                to={slotPath(slot, { topicSubjects, subjectLabel: label })}
              >
                <span className="zs-plan-tt-time">{time}</span>
                <span className="zs-plan-tt-subject">
                  {label}{slot.topic ? <span className="zs-plan-tt-topic"> · {slot.topic}</span> : null}
                </span>
                {marker && <span className="zs-plan-tt-when">{marker}</span>}
                <span className="zs-plan-tt-chev" aria-hidden="true">›</span>
              </Link>
            </li>
          )
        })}
      </ul>
      <Link className="zs-plan-tt-link" to="/study-timetable">Open My timetable</Link>
    </div>
  )
}

export function TodayPlanCard({ rows, note = null, slots = [], subjectLabel = null, grade = null, loading = false, continueTo = null, showAll = false, onShowAll }) {
  const navigate = useNavigate()
  const list = Array.isArray(rows) ? rows : []
  const done = list.filter((r) => r.done).length
  const allDone = list.length > 0 && done === list.length
  const isAbove = (r) => !r.done && continueTo != null && r.to === continueTo
  const nextKey = (list.find((r) => !r.done && !isAbove(r)) || list.find((r) => !r.done))?.key ?? null
  const minsLeft = planMinutesLeft(list)

  if (loading) {
    return (
      <section className="zs-card zs-plan" aria-labelledby="zs-plan-title" aria-busy="true">
        <div className="zs-card-head">
          <h2 id="zs-plan-title" className="zs-card-title">Today’s plan</h2>
        </div>
        <div style={{ marginTop: 10 }}><SectionSkeleton lines={2} height={34} /></div>
        <TimetableSlots slots={slots} subjectLabel={subjectLabel} grade={grade} />
      </section>
    )
  }

  const start = (row) => {
    capture('today_plan_started', { row: row.key })
    navigate(row.to)
  }

  return (
    <section
      className={`zs-card zs-plan${showAll ? ' is-open' : ''}${allDone ? ' is-all-done' : ''}`}
      aria-labelledby="zs-plan-title"
    >
      <div className="zs-card-head">
        <h2 id="zs-plan-title" className="zs-card-title" tabIndex={-1}>Today’s plan</h2>
        <span className="zs-plan-progress">
          <span className="zs-plan-pips" aria-hidden="true">
            {list.map((r, i) => <i key={r.key} className={i < done ? 'is-on' : undefined} />)}
          </span>
          <span className="zs-plan-count">{done} of {list.length} done{minsLeft ? ` · ${minsLeft} min left` : ''}</span>
        </span>
        {/* Phone only (CSS): the closed card shows the next row that is not
            done yet; this opens the rest. */}
        <button
          type="button"
          className="zs-plan-toggle"
          aria-expanded={showAll}
          aria-controls="zs-plan-list"
          onClick={() => onShowAll?.(!showAll)}
        >
          {showAll ? 'Show less' : `See all ${list.length}`}
        </button>
      </div>
      {note && <p className="zs-plan-note">{note}</p>}
      <ul id="zs-plan-list" className="zs-plan-list">
        {list.map((row) => (
          <PlanRow key={row.key} row={row} isNext={row.key === nextKey} above={isAbove(row)} onStart={start} />
        ))}
      </ul>
      {allDone && <p className="zs-plan-alldone">All {list.length} done today. Well done!</p>}
      <TimetableSlots slots={slots} subjectLabel={subjectLabel} grade={grade} />
    </section>
  )
}

const TOOLS = [
  // Z-Study's own Study a topic: a topic's score, Read notes, Take a quiz and
  // Set as goal. Its Read notes opens the subject's notes.
  { key: 'topic', label: 'Study a topic', to: '/study-topic', picture: 'study-topic' },
  // Z-Study's own Take a quiz. The quiz library stays a link at its foot.
  { key: 'quiz', label: 'Take a quiz', to: '/take-quiz', picture: 'take-quiz' },
  // The mockup's "My timetable": the learner's own study timetable. The
  // Study Plan stays one tap away from My progress and Today's plan.
  { key: 'timetable', label: 'My timetable', to: '/study-timetable', picture: 'timetable' },
  // The exam timetable left the tools for the Focus room, as in the mockup;
  // it stays one tap away on Home's exam chip and on the Papers hub.
  { key: 'focus', label: 'Focus room', to: '/focus', picture: 'focus-room' },
]

export function StudyTools() {
  const navigate = useNavigate()
  return (
    <section className="zs-card zs-tools" aria-labelledby="zs-tools-title">
      <h2 id="zs-tools-title" className="zs-card-title">Study tools</h2>
      <div className="zs-tools-grid">
        {TOOLS.map((tool) => (
          <button
            key={tool.key}
            type="button"
            data-tool={tool.key}
            className="zs-tool lhx-press"
            onClick={() => { capture('study_tool_opened', { tool: tool.key }); navigate(tool.to) }}
          >
            <img src={`/assets/learner/study-tools/${tool.picture}.webp`} alt="" width="44" height="44" decoding="async" />
            <span className="zs-tool-label">{tool.label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
