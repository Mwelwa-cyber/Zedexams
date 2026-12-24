/**
 * DuelNudge — the "someone wants to race" pop-up. When a same-grade learner
 * is on the "Finding an opponent" screen, every other online learner of that
 * grade gets a pop-up, with a short chime, asking whether they want to race
 * now: Play joins the live challenge (the matcher pairs them with the learner
 * who has waited longest), No thanks closes it.
 *
 * It never opens over something a learner is in the middle of: a race, a quiz,
 * a note, a paper, the focus timer (nudgeQuietPath, and any screen that says it
 * is busy with useActivity) or another pop-up. It does show on the games hub: a
 * learner browsing games is the likeliest to say yes.
 *
 * It reminds rather than nags (see duelLobbyCore): it shows only when
 * somebody ELSE is actually waiting (a learner searching on another device
 * is not invited to race themself), at most once every 20 minutes and three
 * times a day, "No thanks" quiets it for two hours, and it follows the
 * learner's notification settings, their guardian's Challenges switch and
 * the games mute switch (for the chime). It waits for any other pop-up to
 * close first. It names nobody — the lobby it reads holds counts and times
 * only.
 */
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import BottomSheet from '../../../shared/components/BottomSheet'
import { activeContexts } from '../../../services/entitlements/activity'
import { useAuth } from '../../../contexts/AuthContext'
import { duelAllowed } from '../lib/duelAccess'
import { useDuelLobby } from '../hooks/useDuelLobby'
import { readMyQueueEntry } from '../services/duelService'
import { playChallengeInvite } from '../lib/gameSounds'
import { logShown, logSnoozed, nudgeQuietPath, othersWaiting, shouldNudge } from '../lib/duelLobbyCore'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'

const logKey = (uid) => `zedexams:duel-nudge:${uid}`

const POPUP_SELECTOR = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]'

/**
 * Is another pop-up open, has a screen said the learner is busy, or is the
 * focus timer still going on another page (its little clock is on the screen)?
 */
function busyNow() {
  if (typeof document === 'undefined') return false
  return activeContexts().length > 0
    || document.querySelector(`${POPUP_SELECTOR}, .zs-ftimer-pill`) !== null
}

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
  const [others, setOthers] = useState(0)

  useEffect(() => {
    if (!allowed) { setOpen(false); return undefined }
    if (open) {
      // Nobody to race any more, or the learner moved somewhere quiet.
      if (!(lobby.waitingNow > 0) || nudgeQuietPath(pathname)) setOpen(false)
      return undefined
    }
    const prefs = normalizeNotificationPrefs(userProfile?.notificationPrefs)
    const may = (view, log, now) => shouldNudge({ view, log, now, pathname, allowed, prefs })
    if (!may(lobby, readJson(logKey(uid), {}), Date.now())) return undefined
    if (busyNow()) return undefined // try again on the next tick
    // Is the waiting learner this account itself (searching on another
    // device or tab)? One read of our own queue doc, only now, when the
    // pop-up is about to show.
    let cancelled = false
    readMyQueueEntry().then((own) => {
      if (cancelled) return
      const now = Date.now()
      const n = othersWaiting(lobby, own, now)
      // Re-check the caps: another tab may have shown it while we read.
      const log = readJson(logKey(uid), {})
      if (n < 1 || !may({ ...lobby, waitingNow: n }, log, now)) return
      if (busyNow()) return
      writeJson(logKey(uid), logShown(log, now))
      setOthers(n)
      setOpen(true)
      playChallengeInvite()
      return null
    }).catch(() => { /* a failed read just means no pop-up this time */ })
    return () => { cancelled = true }
  }, [allowed, open, lobby, pathname, uid, userProfile])

  const noThanks = useCallback(() => {
    setOpen(false)
    writeJson(logKey(uid), logSnoozed(readJson(logKey(uid), {})))
  }, [uid])

  if (!open) return null

  const play = () => {
    setOpen(false)
    navigate('/games/duel/live')
  }

  const headline = others === 1
    ? `A Grade ${grade} learner wants to race you`
    : `${others} Grade ${grade} learners want to race`

  return (
    <BottomSheet look="learner" open onClose={noThanks} title={headline}>
      <p style={{ margin: 0 }}>
        5 quick questions, head to head. Do you want to play now?
      </p>
      <div className="lhx-popup-actions">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={play}>Play</button>
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={noThanks}>No thanks</button>
      </div>
    </BottomSheet>
  )
}
