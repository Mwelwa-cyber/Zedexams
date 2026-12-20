/**
 * SlotReminders — announces a My timetable study slot when it starts.
 *
 * Mounted once at the app level (App.jsx), so it runs on every page while
 * ZedExams is open. It reads the learner's own timetable (one document read,
 * again when the timetable is saved or the tab comes back into view) and
 * checks the clock every 20 seconds. A slot is announced once per day, from
 * its start for a few minutes (lib/studyTimetableCore `dueReminders`), with:
 *   • a short sound, made in the browser (it may stay silent until the
 *     learner has pressed something on the page: browsers allow sound only
 *     after that);
 *   • a card with "Open" and "Dismiss";
 *   • a browser notification, only if the learner turned that on in My
 *     timetable, the browser granted it, and the page is in the background.
 *
 * It does nothing for a signed-out visitor or an account that is not a
 * learner with a grade (teachers, admins previewing a grade). In the Android app it runs only while the app is on screen: the
 * system pauses the page in the background, and a reminder that comes due
 * then is not announced late. Nothing is sent from the server, so nothing
 * reminds the learner while ZedExams is closed.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { getGradeSubjects } from '../../../config/curriculum'
import { lusakaDayString, lusakaParts } from '../../../shared/utils/lusakaWeek.js'
import { isNativePlatform } from '../../../utils/runtime.js'
import { dueReminders, reminderKey, reminderText } from '../lib/studyTimetableCore'
import { loadStudyTimetable } from '../lib/studyTimetableService'
import { TIMETABLE_CHANGE_EVENT, markFired, readFired, readReminderPrefs } from '../lib/reminderPrefs'
import '../slotReminders.css'

const CHECK_MS = 20 * 1000
const CARD_MS = 5 * 60 * 1000

function playChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ac = new AC()
    if (ac.state === 'suspended' && typeof ac.resume === 'function') ac.resume().catch(() => {})
    ;[660, 880].forEach((f, i) => {
      const t0 = ac.currentTime + i * 0.35
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t0)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5)
      o.connect(g)
      g.connect(ac.destination)
      o.start(t0)
      o.stop(t0 + 0.55)
    })
    setTimeout(() => { try { ac.close() } catch { /* ignore */ } }, 1500)
  } catch { /* no sound on this device: the card still shows */ }
}

function notify(text, tag) {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (window.Notification.permission !== 'granted') return
    new window.Notification('ZedExams', { body: text, tag })
  } catch { /* the browser refused: the card still shows */ }
}

export default function SlotReminders() {
  const { currentUser, userProfile, isLearner } = useAuth()
  const uid = currentUser?.uid || null
  const grade = userProfile?.grade ? Number(userProfile.grade) : null
  const active = Boolean(uid && grade && isLearner)
  const [timetable, setTimetable] = useState(null)
  const [card, setCard] = useState(null) // { text, to, key }
  const cardTimer = useRef(null)

  const load = useCallback(() => {
    if (!active) { setTimetable(null); return }
    loadStudyTimetable(uid).then(setTimetable).catch(() => {})
  }, [active, uid])

  useEffect(() => {
    load()
    if (!active || typeof window === 'undefined') return undefined
    const onChange = () => load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    window.addEventListener(TIMETABLE_CHANGE_EVENT, onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(TIMETABLE_CHANGE_EVENT, onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [active, load])

  useEffect(() => () => clearTimeout(cardTimer.current), [])

  useEffect(() => {
    if (!active || !timetable || timetable.slots.length === 0) return undefined
    const subjects = getGradeSubjects(grade)
    const labelOf = (id) => subjects.find((s) => s.id === id)?.label || id
    const check = () => {
      const prefs = readReminderPrefs()
      if (!prefs.on) return
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
      // The Android app's page is paused in the background; never announce late.
      if (hidden && isNativePlatform()) return
      const now = new Date()
      const p = lusakaParts(now)
      const dayKey = lusakaDayString(now)
      const due = dueReminders(timetable, { day: p.weekday - 1, minutes: p.hour * 60 + p.minute, dayKey }, readFired(dayKey))
      if (due.length === 0) return
      const slot = due[0]
      for (const s of due) markFired(dayKey, reminderKey(dayKey, s))
      const text = reminderText(slot, labelOf(slot.subject))
      playChime()
      if (hidden && prefs.notify) notify(text, reminderKey(dayKey, slot))
      clearTimeout(cardTimer.current)
      setCard({ text, to: `/subjects/${slot.subject}`, key: reminderKey(dayKey, slot) })
      cardTimer.current = setTimeout(() => setCard(null), CARD_MS)
    }
    check()
    const id = setInterval(check, CHECK_MS)
    return () => clearInterval(id)
  }, [active, timetable, grade])

  if (!active || !card) return null
  return (
    <div className="zs-rem" role="status" aria-live="polite">
      <span className="zs-rem-txt">{card.text}</span>
      <span className="zs-rem-actions">
        <Link className="zs-rem-open" to={card.to} onClick={() => setCard(null)}>Open</Link>
        <button type="button" className="zs-rem-close" onClick={() => setCard(null)}>Dismiss</button>
      </span>
    </div>
  )
}
