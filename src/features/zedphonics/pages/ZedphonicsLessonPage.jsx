import { useCallback } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import LessonRun from '../components/LessonRun'
import Stage from '../components/Stage'
import { ZEDPHONICS_BASE, checkPath, lessonPath } from '../lib/paths'
import { markDone, readPassed } from '../lib/progressStore'
import { lessonFor, lessonName, soundAfter, stageOf } from '../lib/zedphonicsContent'

export default function ZedphonicsLessonPage() {
  const { sound } = useParams()
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const uid = currentUser?.uid
  const finish = useCallback((s) => markDone(uid, s), [uid])
  const lesson = lessonFor(sound)
  if (!lesson) return <Navigate to={ZEDPHONICS_BASE} replace />
  // Replaced, not added: the phone's Back button leaves for the front page
  // instead of walking back through every letter.
  const after = soundAfter(sound)
  const onNext = after ? () => navigate(lessonPath(after), { replace: true }) : null
  const { n } = stageOf(sound)
  const onCheck = !after && n > readPassed(uid) ? () => navigate(checkPath(n), { replace: true }) : null
  return (
    <Stage label={lessonName(lesson)}>
      <LessonRun
        key={sound} lesson={lesson} onNext={onNext} onCheck={onCheck} onFinish={finish}
        onLeave={() => navigate(ZEDPHONICS_BASE)}
      />
    </Stage>
  )
}
