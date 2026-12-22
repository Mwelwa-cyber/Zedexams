import { useCallback } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import LessonRun from '../components/LessonRun'
import Stage from '../components/Stage'
import { ZEDPHONICS_BASE, checkPath, isForClass, lessonPath, soundsPath, toClass } from '../lib/paths'
import { markDone, readPassed } from '../lib/progressStore'
import { lessonFor, lessonName, soundAfter, soundsUpTo, stageOf } from '../lib/zedphonicsContent'

/** A lesson. `?for=class` is a teacher showing it to a class: nothing is saved, and leaving goes back to the list of sounds. */
export default function ZedphonicsLessonPage() {
  const { sound } = useParams()
  const [params] = useSearchParams()
  const forClass = isForClass(params)
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const uid = currentUser?.uid
  const finish = useCallback((s) => (forClass ? soundsUpTo(s) : markDone(uid, s)), [uid, forClass])
  const lesson = lessonFor(sound)
  if (!lesson) return <Navigate to={ZEDPHONICS_BASE} replace />
  // Replaced, not added: the phone's Back button leaves for the front page
  // instead of walking back through every letter.
  const after = soundAfter(sound)
  const go = (path) => navigate(forClass ? toClass(path) : path, { replace: true })
  const onNext = after ? () => go(lessonPath(after)) : null
  const { n } = stageOf(sound)
  const onCheck = !forClass && !after && n > readPassed(uid) ? () => go(checkPath(n)) : null
  return (
    <Stage label={lessonName(lesson)}>
      <LessonRun
        key={sound} lesson={lesson} onNext={onNext} onCheck={onCheck} onFinish={finish}
        onLeave={() => navigate(forClass ? soundsPath({ show: true, stage: n }) : ZEDPHONICS_BASE)}
        leaveText={forClass ? 'All the sounds' : undefined}
      />
    </Stage>
  )
}
