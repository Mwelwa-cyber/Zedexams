/**
 * FocusTimerHost — mounted once for the whole app (src/app/App.jsx), so the
 * Focus room timer keeps running while the learner is on another page.
 *
 * While a phase runs it ticks, settles the phase when it ends (the cue, the
 * count for today, the study history row and the streak — see
 * lib/focusEffects.js), and shows a small pill with the time left that opens
 * the Focus room. On /focus itself the page shows the clock, so the pill
 * hides. The timer is the signed-in account's own. Nothing shows, and nothing
 * is settled, for a signed-out visitor.
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useFocusTimer from '../hooks/useFocusTimer.js'
import useFocusAlarm from '../hooks/useFocusAlarm.js'
import { CUE_TEXT, clockLabel, formatClock } from '../lib/focusRoomCore.js'
import { CUE_EVENT } from '../lib/focusTimerStore.js'
import './focusTimerHost.css'

export default function FocusTimerHost() {
  const { currentUser } = useAuth()
  const signedIn = Boolean(currentUser)
  const { pathname } = useLocation()
  const onFocus = pathname === '/focus' || pathname.startsWith('/focus/')

  const [cue, setCue] = useState(null)
  const cueTimer = useRef(null)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onCue = (e) => {
      const c = e?.detail?.cue
      if (!c || !CUE_TEXT[c]) return
      clearTimeout(cueTimer.current)
      setCue(c)
      cueTimer.current = setTimeout(() => setCue(null), 4500)
    }
    window.addEventListener(CUE_EVENT, onCue)
    return () => { window.removeEventListener(CUE_EVENT, onCue); clearTimeout(cueTimer.current) }
  }, [])

  // After the cue listener: effects run in order, and the timer's first
  // effect may settle a phase that ended while the app was closed.
  const timer = useFocusTimer({ uid: currentUser?.uid || null, enabled: signedIn })
  // Android app: the phone rings at the end if ZedExams is not on screen.
  useFocusAlarm(currentUser?.uid || null, timer)

  if (!signedIn || onFocus) return null
  const showPill = timer.running
  if (!showPill && !cue) return null

  const study = timer.mode === 'study'
  return (
    <div className="zs-ftimer" data-testid="focus-timer-host">
      {cue && <div className={`zs-ftimer-cue is-${cue}`} role="status" aria-live="polite">{CUE_TEXT[cue]}</div>}
      {showPill && (
        <Link
          to="/focus"
          className={`zs-ftimer-pill${study ? '' : ' is-break'}`}
          aria-label={`Focus room: ${study ? 'studying' : 'break'}, ${clockLabel(timer.left)}. Open the Focus room`}
        >
          <span className="zs-ftimer-word" aria-hidden="true">{study ? 'Study' : 'Break'}</span>
          <span className="zs-ftimer-clock" aria-hidden="true">{formatClock(timer.left)}</span>
        </Link>
      )}
    </div>
  )
}
