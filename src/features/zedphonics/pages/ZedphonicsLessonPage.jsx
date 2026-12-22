import { useCallback } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import LessonRun from '../components/LessonRun'
import Stage from '../components/Stage'
import { ZEDPHONICS_BASE } from '../lib/paths'
import { markDone } from '../lib/progressStore'
import { lessonFor } from '../lib/zedphonicsContent'

export default function ZedphonicsLessonPage() {
  const { sound } = useParams()
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const uid = currentUser?.uid
  const finish = useCallback((s) => markDone(uid, s), [uid])
  const lesson = lessonFor(sound)
  if (!lesson) return <Navigate to={ZEDPHONICS_BASE} replace />
  return (
    <Stage label={`The sound ${sound}`}>
      <LessonRun key={sound} lesson={lesson} onLeave={() => navigate(ZEDPHONICS_BASE)} onFinish={finish} />
    </Stage>
  )
}
