import { useEffect, useRef, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../guidedLesson.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useActivity } from '../../../services/entitlements'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import { reportClientError } from '../../../utils/clientErrorReporting'
import { setOnceReminder } from '../../studyTimetable'
import { lessonById } from '../lib/catalogue'
import { LESSONS_TAB } from '../lib/paths'
import { haveMet, markDone, markMet, readDone, readPlace, writePlace } from '../lib/progressStore'
import { createVoices, forgetVoices } from '../../../services/friendVoices'
import { createLessonPlayer } from '../player/lessonPlayer'

/**
 * One guided lesson, full screen (player/lessonPlayer.js draws it).
 *
 * Who may open it is the note's own check, `canAccessFullContent`: an active
 * plan, a trial, or staff. The Storage rule holds the voices to the same.
 */
export default function GuidedLessonPage() {
  const { lessonId } = useParams()
  const { currentUser, canAccessFullContent } = useAuth()
  const lesson = lessonById(lessonId)
  const open = Boolean(lesson && canAccessFullContent)

  // A plan that has ended: the voices kept on this device go with it.
  useEffect(() => { if (currentUser && !canAccessFullContent) forgetVoices() }, [currentUser, canAccessFullContent])

  if (!open) return <Navigate to={LESSONS_TAB} replace />
  return <Lesson key={lesson.id} lesson={lesson} uid={currentUser?.uid} />
}

function Lesson({ lesson, uid }) {
  const host = useRef(null)
  const player = useRef(null)
  const goUp = useGoUp('/notes?tab=lessons')
  const leave = useRef(goUp)
  const [parts, setParts] = useState(null) // [steps, voice lists]
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // Nothing pops up over a lesson.
  useActivity('quiz_active')
  useBackHandler(true, () => player.current?.back() ?? false)
  useEffect(() => { leave.current = goUp }, [goUp])

  useEffect(() => {
    let gone = false
    Promise.all([lesson.load(), import('../lib/voices/friends.js')])
      .then(([[content, voices], friends]) => { if (!gone) setParts({ steps: content.default, sets: [friends.default, voices.default] }) })
      .catch((err) => { if (!gone) { setFailed(true); reportClientError(err, 'guidedLessons.load') } })
    return () => { gone = true }
  }, [lesson, attempt])

  useEffect(() => {
    if (!parts) return undefined
    const { steps, sets } = parts
    player.current = createLessonPlayer(host.current, {
      lesson,
      steps,
      voices: createVoices(sets),
      kept: { met: haveMet(uid), done: readDone(uid).includes(lesson.id), place: readPlace(uid, lesson.id, steps) },
      on: {
        met: () => markMet(uid),
        place: (place) => writePlace(uid, lesson.id, place),
        done: () => markDone(uid, lesson.id),
        leave: () => leave.current(),
        remind: (when) => setOnceReminder(uid, when, { text: 'Time to learn! Blop is waiting for you in Lessons.', path: '/notes?tab=lessons' }),
      },
    })
    return () => { player.current.destroy(); player.current = null }
  }, [parts, lesson, uid])

  return (
    <div className={`lhx lhx-bare${parts && !failed ? ' gl-page' : ''}`}>
      <SeoHelmet title={lesson.topic} path={`/notes/lessons/${lesson.id}`} noIndex />
      {failed ? (
        <div className="gl-failed">
          <p>The lesson did not load. Check your internet, then try again.</p>
          <button type="button" className="lhx-btn lhx-btn-primary" onClick={() => { setFailed(false); setAttempt((n) => n + 1) }}>Try again</button>
          <button type="button" className="lhx-btn lhx-btn-quiet" onClick={goUp}>Back to Lessons</button>
        </div>
      ) : !parts && <LearnerLoading label="Loading the lesson…" />}
      <div ref={host} className="gl" />
    </div>
  )
}
