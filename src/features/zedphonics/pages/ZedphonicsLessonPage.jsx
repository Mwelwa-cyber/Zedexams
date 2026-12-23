import { useCallback } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import LessonRun from '../components/LessonRun'
import Stage from '../components/Stage'
import { LEVELS } from '../lib/class/classCore'
import { finishLesson } from '../lib/class/classStore'
import { ZEDPHONICS_BASE, checkPath, childIn, classPath, doorPath, isForClass, lessonPath, soundsPath, toChild, toClass } from '../lib/paths'
import { markDone, readPassed } from '../lib/progressStore'
import { lessonFor, lessonName, soundAfter, soundsUpTo, stageOf } from '../lib/zedphonicsContent'

/**
 * A lesson. `?for=class` is a teacher showing it to a class: nothing is saved,
 * and leaving goes back to the list of sounds. `?for=child` is one child of the
 * teacher's class: finishing it moves that child on to the next sound, and
 * nothing is kept for the account it is done on. `?word=ship` opens it at that word.
 */
export default function ZedphonicsLessonPage() {
  const { sound } = useParams()
  const [params] = useSearchParams()
  const forClass = isForClass(params)
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const uid = currentUser?.uid
  const child = childIn(params)
  const word = params.get('word')
  const { classId, childId } = child || {}
  const finish = useCallback((s) => {
    if (childId) finishLesson({ uid, classId, childId }, s)
    return forClass || childId ? soundsUpTo(s) : markDone(uid, s)
  }, [uid, forClass, classId, childId])
  const lesson = lessonFor(sound)
  if (!lesson) return <Navigate to={ZEDPHONICS_BASE} replace />
  // Replaced, not added: the phone's Back button leaves for the front page
  // instead of walking back through every letter.
  const after = soundAfter(sound)
  const go = (path) => navigate(forClass ? toClass(path) : child ? toChild(path, child) : path, { replace: true })
  const onNext = after ? () => go(lessonPath(after)) : null
  const { n } = stageOf(sound)
  const due = child ? n < LEVELS : !forClass && n > readPassed(uid)
  const onCheck = !after && due ? () => go(checkPath(n)) : null
  return (
    <Stage label={lessonName(lesson)}>
      <LessonRun
        key={sound} lesson={lesson} from={word} onNext={onNext} onCheck={onCheck} onFinish={finish}
        onLeave={() => navigate(forClass ? soundsPath({ show: true, stage: n }) : child ? classPath(child) : doorPath(word ? 'sound' : 'learn'))}
        leaveText={forClass ? 'All the sounds' : child ? 'Back to teacher' : undefined}
      />
    </Stage>
  )
}
