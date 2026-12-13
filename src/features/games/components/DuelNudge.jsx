/**
 * DuelNudge — "a Grade 7 learner is ready to race" while a learner is
 * elsewhere in the app (Home, Notes, Papers…), so a live challenge is not
 * only found by sitting on the search screen hoping.
 *
 * Mounted once in the learner shell, so it never appears over a quiz, a
 * paper or a race (those screens are outside the shell), and it stays off
 * /games, where the Live challenge card already says the same thing.
 *
 * It reminds rather than nags (see duelLobbyCore): it shows only when a
 * same-grade learner is actually waiting, at most once every 20 minutes and
 * three times a day, "Not now" quiets it for two hours, and it follows the
 * learner's notification settings and their guardian's Challenges switch.
 * It names nobody — the lobby it reads holds counts and times only.
 */
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import './duelNudge.css'
import { useAuth } from '../../../contexts/AuthContext'
import { duelAllowed } from '../lib/duelAccess'
import { useDuelLobby } from '../hooks/useDuelLobby'
import { logShown, logSnoozed, nudgeQuietPath, shouldNudge } from '../lib/duelLobbyCore'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'

const logKey = (uid) => `zedexams:duel-nudge:${uid}`

export default function DuelNudge() {
  const { currentUser, userProfile } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const uid = currentUser?.uid || null
  const grade = Number(userProfile?.grade) || null
  const allowed = !!uid && !!grade
    && userProfile?.role === 'learner'
    && duelAllowed(currentUser, userProfile)
  const lobby = useDuelLobby(grade, { enabled: allowed })
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!allowed) { setOpen(false); return }
    if (open) {
      // Nobody to race any more, or the learner moved somewhere quiet.
      if (!(lobby.waitingNow > 0) || nudgeQuietPath(pathname)) setOpen(false)
      return
    }
    const now = Date.now()
    const log = readJson(logKey(uid), {})
    const prefs = normalizeNotificationPrefs(userProfile?.notificationPrefs)
    if (!shouldNudge({ view: lobby, log, now, pathname, allowed, prefs })) return
    writeJson(logKey(uid), logShown(log, now))
    setOpen(true)
  }, [allowed, open, lobby, pathname, uid, userProfile])

  if (!open) return null

  const play = () => {
    setOpen(false)
    navigate('/games/duel/live')
  }
  const notNow = () => {
    setOpen(false)
    writeJson(logKey(uid), logSnoozed(readJson(logKey(uid), {})))
  }

  return (
    <div className="lhx-duel-nudge" role="status" aria-live="polite">
      <span className="lhx-duel-nudge-ic" aria-hidden="true">⚔️</span>
      <span className="lhx-duel-nudge-body">
        <b>{lobby.waitingNow === 1 ? `A Grade ${grade} learner is ready to race` : `${lobby.waitingNow} Grade ${grade} learners are ready to race`}</b>
        <span>Play a live challenge now: 5 quick questions.</span>
      </span>
      <span className="lhx-duel-nudge-actions">
        <button type="button" className="lhx-duel-nudge-play" onClick={play}>Play</button>
        <button type="button" className="lhx-duel-nudge-later" onClick={notNow}>Not now</button>
      </span>
    </div>
  )
}
