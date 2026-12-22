import { useCallback } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import CheckRun from '../components/CheckRun'
import Stage from '../components/Stage'
import { ZEDPHONICS_BASE, stagePath } from '../lib/paths'
import { markPassed } from '../lib/progressStore'
import { STAGES } from '../lib/zedphonicsContent'

/** The quick check that opens the stage after this one. */
export default function ZedphonicsCheckPage() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const navigate = useNavigate()
  const { stage: wanted } = useParams()
  const stage = STAGES.find((s) => String(s.n) === wanted)
  const pass = useCallback((n) => markPassed(uid, n), [uid])
  if (!stage) return <Navigate to={ZEDPHONICS_BASE} replace />
  return (
    <Stage rails label={`Quick check, ${stage.name}`}>
      <CheckRun
        key={stage.n} stage={stage.n} onPass={pass} onLeave={() => navigate(ZEDPHONICS_BASE)}
        onStage={(n, group) => navigate(stagePath(n, group), { replace: true })}
      />
    </Stage>
  )
}
