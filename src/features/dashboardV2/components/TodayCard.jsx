import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, ClipboardCheck } from 'lucide-react'
import { lessonsToShow } from '../lib/todayCore'

/**
 * Today's lessons from the teacher's own timetable (Settings, My Teaching
 * Timetable). Drawn only on a school day with a lesson on it: `lessons` is
 * empty at every other time, and while the lists are loading.
 */
export default function TodayCard({ lessons = [], limit }) {
  const [all, setAll] = useState(false)
  if (lessons.length === 0) return null
  const shown = lessonsToShow(lessons, { all, limit })
  return (
    <section className="tdv2-card tdv2-today" aria-labelledby="tdv2-today-h">
      <div className="tdv2-card-head">
        <h2 className="tdv2-eyebrow" id="tdv2-today-h">
          <CalendarClock size={17} strokeWidth={2} aria-hidden="true" />
          Today
        </h2>
        <Link className="tdv2-link-action" to="/teacher/attendance">
          <ClipboardCheck size={16} strokeWidth={2} aria-hidden="true" />
          Mark register
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className="tdv2-today-none">No more lessons today.</p>
      ) : (
        <ul className="tdv2-today-list">
          {shown.map((lesson) => (
            <li key={lesson.id} className={`tdv2-today-row ${lesson.over ? 'is-over' : ''}`}>
              <span className="tdv2-today-time">{lesson.time}</span>
              <span className="tdv2-today-what">
                <span className="tdv2-today-title">{lesson.title}</span>
                {lesson.detail ? <span className="tdv2-today-detail">{lesson.detail}</span> : null}
              </span>
              <Link
                to={lesson.to}
                className="tdv2-today-go"
                aria-label={`${lesson.actionLabel}: ${[lesson.title, lesson.detail, lesson.time].filter(Boolean).join(', ')}`}
              >
                {lesson.actionLabel}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {lessons.length > shown.length || all ? (
        <button type="button" className="tdv2-today-all" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `See ${lessons.length === 1 ? 'today’s lesson' : `all ${lessons.length} lessons`}`}
        </button>
      ) : null}
    </section>
  )
}
