import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { activeContexts } from '../../../services/entitlements/activity'
import { clearOnce, onceIsDue, readOnce } from '../lib/onceReminder'

const CHECK_MS = 20 * 1000

/**
 * The reminder a learner asked for at the end of a guided lesson
 * (lib/onceReminder.js), on the card My timetable's reminders use. Shown once,
 * while ZedExams is open and nobody is in the middle of a quiz or a lesson.
 */
export default function OnceReminder({ uid, chime }) {
  const [card, setCard] = useState(null)
  useEffect(() => {
    if (card) return undefined
    const check = () => {
      if (document.visibilityState === 'hidden' || activeContexts().length > 0) return
      const once = readOnce()
      if (!onceIsDue(once, uid)) return
      clearOnce()
      chime()
      setCard(once)
    }
    check()
    const id = setInterval(check, CHECK_MS)
    return () => clearInterval(id)
  }, [uid, card, chime])

  if (!card) return null
  return (
    <div className="zs-rem" role="status" aria-live="polite">
      <span className="zs-rem-txt">{card.text}</span>
      <span className="zs-rem-actions">
        <Link className="zs-rem-open" to={card.path} onClick={() => setCard(null)}>Open</Link>
        <button type="button" className="zs-rem-close" onClick={() => setCard(null)}>Dismiss</button>
      </span>
    </div>
  )
}
