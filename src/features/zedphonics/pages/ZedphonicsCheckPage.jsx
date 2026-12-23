import { useCallback } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import CheckRun from '../components/CheckRun'
import Stage from '../components/Stage'
import { startOf } from '../lib/class/classCore'
import { passCheck } from '../lib/class/classStore'
import { ZEDPHONICS_BASE, childIn, classPath, doorPath, lessonPath, stagePath, toChild } from '../lib/paths'
import { markPassed } from '../lib/progressStore'
import { STAGES } from '../lib/zedphonicsContent'

/**
 * The quick check that opens the stage after this one. `?for=child` is one child
 * of a teacher's class: passing it moves that child up a level instead.
 */
export default function ZedphonicsCheckPage() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const navigate = useNavigate()
  const { stage: wanted } = useParams()
  const stage = STAGES.find((s) => String(s.n) === wanted)
  const child = childIn(useSearchParams()[0])
  const { classId, childId } = child || {}
  const pass = useCallback((n) => (childId ? passCheck({ uid, classId, childId }, n) : markPassed(uid, n)), [uid, classId, childId])
  if (!stage) return <Navigate to={ZEDPHONICS_BASE} replace />
  return (
    <Stage rails look="sky" label={`Quick check, ${stage.name}`}>
      <CheckRun
        key={stage.n} stage={stage.n} onPass={pass} onLeave={() => navigate(child ? classPath(child) : doorPath('learn'))}
        leaveText={child ? 'Back to teacher' : undefined}
        onStage={(n, group) => navigate(child ? toChild(lessonPath(group ? STAGES[n - 1].groups[group - 1].sounds[0] : startOf(n).sound), child) : stagePath(n, group), { replace: true })}
      />
    </Stage>
  )
}
