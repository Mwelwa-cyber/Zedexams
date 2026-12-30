import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useUnlockFlow } from '../../../services/entitlements'
import { LockBadge } from '../../../shared/components/LockBadge'
import Icon from '../../../shared/components/Icon'
import { ChevronRight } from '../../../shared/components/icons'
import { blopsChoice } from '../lib/catalogue'
import { lessonPath } from '../lib/paths'
import { readDone } from '../lib/progressStore'
import '../lessonsTab.css'

/**
 * The Lessons tab beside Notes: Blop asks, and the child picks a subject.
 *
 * Only words and two small pictures are here. The moving friends, the lesson
 * and its voices come when a lesson is opened (many learners are on slow
 * networks and pay for their data).
 *
 * @param {object[]} lessons  the grade's (lib/catalogue.js)
 * @param {(subject: string) => {label: string, picture: string|null, tone: string, ink: string}} subjectOf
 */
export default function LessonsTab({ lessons, subjectOf }) {
  const navigate = useNavigate()
  const { currentUser, canAccessFullContent } = useAuth()
  const { requestUnlock } = useUnlockFlow()
  const done = readDone(currentUser?.uid)
  const locked = !canAccessFullContent

  const open = (lesson) => {
    if (!locked) navigate(lessonPath(lesson.id))
    // Closed a few times, the pop-up rests for a while: then the plans page.
    else if (!requestUnlock('GUIDED_LESSONS', { screen: 'lessons' })) navigate('/my-subscription')
  }

  return (
    <section className="lhx-section" aria-label="Lessons">
      <div className="gl-ask-blop">
        <img src="/images/characters/friends/blop-page.webp" alt="Blop" width="96" height="96" decoding="async" />
        <p>What do you want to learn today?</p>
      </div>
      <div className="lhx-note-grid lhx-pick-grid">
        {lessons.map((lesson) => {
          const { label, picture, tone, ink } = subjectOf(lesson.subject)
          const stages = lesson.next.length + 1
          const where = done.includes(lesson.id) ? `1 of ${stages} stages done` : `${stages} short stages`
          return (
            <button
              key={lesson.id}
              type="button"
              className="lhx-pick-card"
              style={{ '--lhx-pick-tone': tone, '--lhx-pick-ink': ink }}
              aria-label={[label, lesson.topic, where, locked ? 'locked' : null].filter(Boolean).join(', ')}
              onClick={() => open(lesson)}
            >
              <span className="lhx-pick-pic" aria-hidden="true">
                {picture && <img src={picture} alt="" width="64" height="64" decoding="async" />}
              </span>
              <span className="lhx-pick-text">
                <span className="lhx-pick-name">{label}</span>
                <span className="lhx-pick-meta">{lesson.topic} · {where}</span>
              </span>
              {locked ? <LockBadge /> : <span className="lhx-pick-chev" aria-hidden="true"><Icon as={ChevronRight} size="sm" /></span>}
            </button>
          )
        })}
      </div>
      {lessons.length > 1 && (
        <button type="button" className="gl-blop-picks" onClick={() => open(blopsChoice(lessons, done))}>Blop, you choose</button>
      )}
      <p className="lhx-pick-soon">Blop, Puff and Zing teach you step by step. More lessons are coming.</p>
    </section>
  )
}
