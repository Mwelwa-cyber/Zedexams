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
 * While a quiz question is up (a screen that says it is busy with
 * useActivity) the card waits, silent, and shows when the quiz is over.
 *
 * It does nothing for a signed-out visitor or an account that is not a
 * learner with a grade (teachers, admins previewing a grade). In the Android app it runs only while the app is on screen: the
 * system pauses the page in the background, and a reminder that comes due
 * then is not announced late. Nothing is sent from the server.
 *
 * Android app, phone ringing (2026-12): when the learner turns on "Ring on
 * this phone" in My timetable, this also hands the timetable to the phone
 * (lib/phoneReminders → lib/phoneRing), which sets each reminder itself and
 * rings even while ZedExams is closed or offline. The list is handed over
 * again whenever the timetable is read (app start, back on screen, a save),
 * and taken off the phone when ringing or reminders are switched off or the
 * learner signs out. While the phone rings, the card still shows here but the
 * page's own chime stays quiet, so the learner never hears two sounds. A tap
 * on the ringing reminder opens the slot's topic, else its subject, and counts
 * as having seen it, so the card does not show too. The list names its owner,
 * and a tap on another learner's reminder on a shared phone opens nothing.
 * None of this runs on the website: there is no phone plugin there.
 *
 * The one-day reminder from the end of a guided lesson (OnceReminder) is shown
 * from here too, so the two cards never stand on each other.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { getGradeSubjects } from '../../../config/curriculum'
import { lusakaDayString, lusakaParts } from '../../../shared/utils/lusakaWeek.js'
import { activeContexts } from '../../../services/entitlements/activity'
import { isNativePlatform } from '../../../utils/runtime.js'
import { dueReminders, reminderKey, reminderText } from '../lib/studyTimetableCore'
import { loadStudyTimetable } from '../lib/studyTimetableService'
import { loadSlotTopics, slotPath } from '../lib/slotTopics'
import { TIMETABLE_CHANGE_EVENT, markFired, readFired, readReminderPrefs } from '../lib/reminderPrefs'
import { phoneReminderList } from '../lib/phoneReminders'
import { clearPhoneFocusAlarm } from '../../../services/notifications/phoneNotifications'
import { patchStudyWidget } from '../../../utils/studyWidgetBridge'
import { widgetSlots } from '../../../utils/studyWidgetPatch.js'
import { tapIsFor } from '../../../shared/utils/appLink'
import { openFromTap } from '../../../shared/utils/outsideTap'
import { clearPhoneReminders, onPhoneReminderTap, phoneRingAvailable, syncPhoneReminders } from '../lib/phoneRing'
import OnceReminder from './OnceReminder'
import '../slotReminders.css'

const CHECK_MS = 20 * 1000
const CARD_MS = 5 * 60 * 1000
/** A reminder kept back by a quiz is dropped once it is this old. */
const HOLD_MS = 25 * 60 * 1000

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
  const { currentUser, userProfile, isLearner, authReady, loading } = useAuth()
  const uid = currentUser?.uid || null
  const grade = userProfile?.grade ? Number(userProfile.grade) : null
  const active = Boolean(uid && grade && isLearner)
  // Only a settled answer takes the reminders off the phone: nobody signed
  // in once sign-in has finished, or a loaded profile that is not a
  // learner's. While the app is still starting up `active` is false too,
  // and clearing then wiped every alarm on each open, leaving none if the
  // app was closed or the timetable read failed before they were set again.
  const settledOff = Boolean(authReady && !loading && !currentUser)
    || Boolean(currentUser && userProfile && !isLearner)
  // Kept with its owner: until the next learner's own timetable has been read,
  // there is none, never the last learner's.
  const [read, setRead] = useState(null) // { uid, timetable }
  const timetable = active && read?.uid === uid ? read.timetable : null
  const [prefsTurn, setPrefsTurn] = useState(0) // the reminder choices changed
  const [topicSubjects, setTopicSubjects] = useState(null) // null until read, or known to fail
  const tapped = useRef(null) // when the phone's own reminder was tapped
  const [card, setCard] = useState(null) // { text, slot, key }
  const cardTimer = useRef(null)
  const heldRef = useRef(null) // a card waiting for a quiz to end

  const load = useCallback(() => {
    if (!active) { setRead(null); return }
    loadStudyTimetable(uid).then((t) => setRead({ uid, timetable: t })).catch(() => {})
  }, [active, uid])

  useEffect(() => {
    load()
    if (!active || typeof window === 'undefined') return undefined
    const onChange = ({ detail }) => {
      if (detail?.prefs) setPrefsTurn((n) => n + 1)
      // A save hands its timetable over: the learner may close the app before
      // it could be read back on a slow network.
      else if (detail?.uid === uid) setRead(detail)
      else load()
    }
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    window.addEventListener(TIMETABLE_CHANGE_EVENT, onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(TIMETABLE_CHANGE_EVENT, onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [active, uid, load])

  useEffect(() => () => clearTimeout(cardTimer.current), [])
  // Another account on this phone: nothing of the last one's stays.
  useEffect(() => () => { setCard(null); heldRef.current = null; tapped.current = null }, [uid])

  // Only a slot with a topic needs the topic list, so nobody else reads it.
  const hasTopic = Boolean(active && timetable?.slots?.some((s) => s.topic))
  useEffect(() => {
    if (!hasTopic) return undefined
    let live = true
    loadSlotTopics(grade).then((t) => { if (live) setTopicSubjects(t) }).catch(() => { if (live) setTopicSubjects([]) })
    return () => { live = false }
  }, [hasTopic, grade])

  // Android app: keep the phone's own ringing reminders in step with the
  // timetable and the learner's choice. A no-op on the website.
  useEffect(() => {
    if (!phoneRingAvailable()) return
    if (!active) {
      if (settledOff) clearPhoneReminders()
      if (settledOff && !currentUser) clearPhoneFocusAlarm()
      return
    }
    if (!timetable) return
    const prefs = readReminderPrefs()
    if (!prefs.on || !prefs.ring) { clearPhoneReminders(); return }
    if (hasTopic && !topicSubjects) return // sent once, with its topics
    const subjects = getGradeSubjects(grade)
    const labelOf = (id) => subjects.find((s) => s.id === id)?.label || id
    const linkOf = (slot) => slotPath(slot, { topicSubjects: topicSubjects || [], subjectLabel: labelOf(slot.subject) })
    syncPhoneReminders(phoneReminderList(timetable, labelOf, linkOf), uid)
  }, [active, settledOff, currentUser, uid, timetable, prefsTurn, hasTopic, topicSubjects, grade])

  // Android app: the next reminder widget follows a changed timetable.
  useEffect(() => {
    if (!active || !timetable) return
    const subjects = getGradeSubjects(grade)
    const slots = widgetSlots(timetable, (id) => subjects.find((s) => s.id === id)?.label || id)
    patchStudyWidget(uid, (last) => ({ ...last, slots }))
  }, [active, uid, timetable, grade])

  // Android app: a tap on a ringing reminder opens its topic or subject.
  useEffect(() => {
    if (!active) return undefined
    return onPhoneReminderTap(({ path, owner }) => {
      if (!tapIsFor(owner, uid)) return
      if (path !== '/focus') { // the Focus room's alarm comes this way too
        const p = lusakaParts(new Date())
        tapped.current = { dayKey: lusakaDayString(new Date()), minutes: p.hour * 60 + p.minute }
        heldRef.current = null
        setCard(null)
      }
      openFromTap(path)
    })
  }, [active, uid])

  useEffect(() => {
    if (!active || !timetable || timetable.slots.length === 0) return undefined
    const subjects = getGradeSubjects(grade)
    const labelOf = (id) => subjects.find((s) => s.id === id)?.label || id
    const show = (next) => {
      clearTimeout(cardTimer.current)
      setCard(next)
      cardTimer.current = setTimeout(() => setCard(null), CARD_MS)
    }
    const check = () => {
      const busy = activeContexts().length > 0
      const held = heldRef.current
      if (held && !busy) {
        heldRef.current = null
        if (Date.now() - held.at < HOLD_MS) show(held.card)
      }
      const prefs = readReminderPrefs()
      if (!prefs.on) return
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
      // The Android app's page is paused in the background; never announce late.
      if (hidden && isNativePlatform()) return
      const now = new Date()
      const p = lusakaParts(now)
      const dayKey = lusakaDayString(now)
      const due = dueReminders(timetable, { day: p.weekday - 1, minutes: p.hour * 60 + p.minute, dayKey }, readFired(dayKey))
      for (const s of due) markFired(dayKey, reminderKey(dayKey, s))
      // Already answered on the phone's own reminder: no card as well.
      const answered = tapped.current?.dayKey === dayKey ? tapped.current.minutes : -1
      const slot = due.find((s) => s.start > answered)
      if (!slot) return
      const text = reminderText(slot, labelOf(slot.subject))
      const next = { text, slot, key: reminderKey(dayKey, slot) }
      if (busy && !hidden) { heldRef.current = { card: next, at: Date.now() }; return }
      // The phone is ringing for this slot itself; one sound is enough.
      if (!(prefs.ring && phoneRingAvailable())) playChime()
      if (hidden && prefs.notify) notify(text, reminderKey(dayKey, slot))
      show(next)
    }
    check()
    const id = setInterval(check, CHECK_MS)
    return () => clearInterval(id)
  }, [active, settledOff, timetable, grade])

  if (!active) return null
  if (!card) return <OnceReminder key={uid} uid={uid} chime={playChime} />
  // Opens the slot's topic when it has a note or a quiz, else its subject.
  const subjectLabel = getGradeSubjects(grade).find((s) => s.id === card.slot.subject)?.label
  const to = slotPath(card.slot, { topicSubjects: topicSubjects || [], subjectLabel })
  return (
    <div className="zs-rem" role="status" aria-live="polite">
      <span className="zs-rem-txt">{card.text}</span>
      <span className="zs-rem-actions">
        <Link className="zs-rem-open" to={to} onClick={() => setCard(null)}>Open</Link>
        <button type="button" className="zs-rem-close" onClick={() => setCard(null)}>Dismiss</button>
      </span>
    </div>
  )
}
