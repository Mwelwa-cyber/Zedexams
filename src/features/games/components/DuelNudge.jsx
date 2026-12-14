/**
 * DuelNudge — the "someone wants to race" pop-up. When a same-grade learner
 * is on the "Finding an opponent" screen, every other online learner of that
 * grade gets a pop-up, with a short chime, asking whether they want to race
 * now: Play joins the live challenge (the matcher pairs them with the learner
 * who has waited longest), No thanks closes it.
 *
 * Mounted once in the learner shell, so it never appears over a quiz or a
 * paper (those screens are outside the shell) and stays off the race screens
 * (nudgeQuietPath). It does show on the games hub: a learner browsing games
 * is the likeliest to say yes.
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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import './duelNudge.css'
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

/** Is some other pop-up (welcome, survey, a sheet…) open right now? */
function otherPopupOpen(self) {
  if (typeof document === 'undefined') return false
  return Array.from(document.querySelectorAll(POPUP_SELECTOR)).some((el) => !self?.contains(el))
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
  const rootRef = useRef(null)
  const playRef = useRef(null)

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
    if (otherPopupOpen(rootRef.current)) return undefined // try again on the next tick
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
      if (otherPopupOpen(rootRef.current)) return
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

  // Focus Play when it opens; Escape means No thanks.
  useEffect(() => {
    if (!open) return undefined
    playRef.current?.focus?.()
    const onKey = (e) => { if (e.key === 'Escape') noThanks() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, noThanks])

  if (!open) return null

  const play = () => {
    setOpen(false)
    navigate('/games/duel/live')
  }

  const headline = others === 1
    ? `A Grade ${grade} learner wants to race you`
    : `${others} Grade ${grade} learners want to race`

  return (
    <div className="lhx-duel-pop-wrap" ref={rootRef}>
      <div className="lhx-duel-pop-backdrop" aria-hidden="true" onClick={noThanks} />
      <div
        className="lhx-duel-pop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lhx-duel-pop-title"
        aria-describedby="lhx-duel-pop-body"
      >
        <div className="lhx-duel-pop-ic" aria-hidden="true">⚔️</div>
        <div className="lhx-duel-pop-live"><span aria-hidden="true" /> Live challenge</div>
        <h2 id="lhx-duel-pop-title" className="lhx-duel-pop-title">{headline}</h2>
        <p id="lhx-duel-pop-body" className="lhx-duel-pop-body">
          5 quick questions, head to head. Do you want to play now?
        </p>
        <div className="lhx-duel-pop-actions">
          <button ref={playRef} type="button" className="lhx-duel-pop-play" onClick={play}>Play</button>
          <button type="button" className="lhx-duel-pop-no" onClick={noThanks}>No thanks</button>
        </div>
      </div>
    </div>
  )
}
