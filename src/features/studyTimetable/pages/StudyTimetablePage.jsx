/**
 * StudyTimetablePage — "My timetable", the learner's own weekly study
 * timetable (Z-Study, 2026-12), from the owner's mockup ("TimetablePhone",
 * "TimetableEditPhone", "TimetableSettingsPhone", light and Night).
 *
 * The week, Monday to Sunday: each day's study slots with the 15-minute break
 * after each, and the learner's busy times. A study slot has a subject, an
 * optional topic from the curriculum list, a start time, a length and the
 * days it repeats on; a busy time has a kind from a fixed list (Chores, Sport,
 * Family time …), a start, an end and its days.
 *
 * Saved to `studyTimetables/{uid}` (owner-only; lib/studyTimetableService.js).
 * What became of a change shows in a strip above the bottom menu, with Undo
 * after a delete; deleting a slot that repeats asks which days.
 *
 * A new slot starts on the first free time that day and a subject the week
 * does not have yet. "Study" opens the slot's topic when it has a note or a
 * quiz, else its subject (lib/slotTopics).
 *
 * Reminders (2026-12): while a ZedExams page is open, a slot is announced at
 * its start time with a short sound and a card (components/SlotReminders,
 * mounted once in App.jsx), and, if the learner turns it on and the browser
 * allows it, a browser notification. The switches live on this page and are
 * saved on the device (lib/reminderPrefs). On the website nothing reminds the
 * learner while ZedExams is closed. In the Android app (2026-12) the learner
 * can turn on "Ring on this phone": the phone sets each reminder itself and
 * rings until tapped, even with ZedExams closed (lib/phoneRing).
 *
 * Less crowded (2026-12-24): today is drawn in full and every other day is
 * one line (its study slots), opened with a tap. The break after a slot is one
 * quiet line. The day strip went: the day lines do its job.
 *
 * The add/edit form opens inside the day that was tapped, the time picker
 * jumps by hour and quarter, and the page opens on today.
 * With no study slots it opens at the top instead, on "Make a week for me":
 * one question, then the week drawn as a preview, saved in one write only when
 * the learner says "Use this week" (lib/studyTimetableCore `makeWeek`).
 *
 * WHAT THE MOCKUP HAS AND THIS DOES NOT: the ringtone choice and the
 * break-length setting; the break is the mockup's default 15 minutes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../studyTimetable.css'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import { lusakaDayString, lusakaParts, shiftDayKey } from '../../../shared/utils/lusakaWeek.js'
import { getGradeSubjects, getTopics } from '../../../config/curriculum'
import {
  BUSY_KINDS, WEEK_TIMES, DAY_LONG, DAY_SHORT, DAY_TWO, LENGTHS, MAX_BUSY, MAX_SLOTS,
  busyName, clashesFor, clashText, dayRows, daysLabel, formatTime, newId,
  firstFreeStart, makeWeek, nextSubjectFor, weakestFirst,
  weekRangeLabel, withBusy, withSlot, withoutBusy, withoutSlot, withoutSlotDay,
  hourChoices, minuteChoices, withHour,
} from '../lib/studyTimetableCore'
import { loadStudyTimetable, saveStudyTimetable } from '../lib/studyTimetableService'
import { loadSlotTopics, slotPath } from '../lib/slotTopics'
import { subjectScores } from '../lib/subjectScores'
import { topicsOfSubject } from '../../../shared/utils/notesTopics.js'
import { topicKey } from '../../../shared/utils/topicQuizLinks.js'
import { readReminderPrefs, writeReminderPrefs } from '../lib/reminderPrefs'
import { phoneAllowsRing, phoneRingAvailable, takeRingOffer, turnOnRinging } from '../lib/phoneRing'
import {
  canOpenPhoneSettings, openOnTimeSettings, openPhoneNotificationSettings, phoneStatus,
} from '../../../services/notifications/phoneNotifications'
import { isNativePlatform } from '../../../utils/runtime.js'

const STEP = 15
const LENGTH = 45
// A save that has not reached the server by now is waiting for the internet.
const SLOW_MS = 5000
const NOTE_MS = 5000
const UNDO_MS = 10000
// How long "Make a week for me" waits for the learner's scores.
const SCORES_MS = 4000
const EARLIEST = 5 * 60
const LATEST = 22 * 60 + 45
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * A 24-hour time picker: an hour and a quarter chosen directly, with − and +
 * for one 15-minute step either way.
 */
function TimeStepper({ label, value, onChange, min = EARLIEST, max = LATEST }) {
  const hour = Math.floor(value / 60)
  const minute = value % 60
  return (
    <div className="zs-tt-step" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} earlier`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - STEP))}>−</button>
      <span className="zs-tt-step-pick">
        <select
          className="zs-tt-step-sel"
          aria-label={`${label} hour`}
          value={hour}
          onChange={(e) => onChange(withHour(value, Number(e.target.value), min, max))}
        >
          {hourChoices(min, max).map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}</option>)}
        </select>
        <span className="zs-tt-step-colon" aria-hidden="true">:</span>
        <select
          className="zs-tt-step-sel"
          aria-label={`${label} minutes`}
          value={minute}
          onChange={(e) => onChange(hour * 60 + Number(e.target.value))}
        >
          {minuteChoices(hour, min, max).map((m) => <option key={m} value={m}>{String(m).padStart(2, '0')}</option>)}
        </select>
      </span>
      <span className="zs-tt-step-v" aria-live="polite">{formatTime(value)}</span>
      <button type="button" aria-label={`${label} later`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + STEP))}>+</button>
    </div>
  )
}

function DayPicker({ days, onChange, label }) {
  return (
    <div className="zs-tt-days-pick" role="group" aria-label={label}>
      {DAY_TWO.map((d, i) => {
        const on = days.includes(i)
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            aria-label={DAY_LONG[i]}
            onClick={() => onChange(on ? days.filter((x) => x !== i) : [...days, i].sort((a, b) => a - b))}
          >
            {d}
          </button>
        )
      })}
    </div>
  )
}

/**
 * What happened to the last change, in a small strip above the bottom menu:
 * the page opens part-way down, so a line at the top was never seen. An error
 * stays until it is tried again or closed; the rest go by themselves.
 */
function SaveStrip({ note, onUndo, onRetry, onClose }) {
  const text = !note ? '' : {
    saving: note.done || 'Saving…',
    saved: note.done || 'Saved',
    phone: `${note.done || 'Saved'} on this phone. It will sync when you are online.`,
    error: 'That change could not be saved. Check your internet and try again.',
  }[note.state]
  return (
    <div className={`zs-tt-status is-${note?.state || 'idle'}`}>
      <span role="status" aria-live="polite">{text}</span>
      {note?.undo && note.state !== 'error' && <button type="button" onClick={onUndo}>Undo</button>}
      {note?.state === 'error' && (
        <>
          <button type="button" onClick={onRetry}>Try again</button>
          <button type="button" onClick={onClose}>Close</button>
        </>
      )}
    </div>
  )
}

function SlotEditor({ draft, day, isNew, subjects, grade, topicSubjects, timetable, onSave, onDelete, onCancel }) {
  const [slot, setSlot] = useState(draft)
  const [askDays, setAskDays] = useState(false)
  const set = (patch) => setSlot((s) => ({ ...s, ...patch }))
  // Topics that open a note or a quiz first, then the syllabus headings.
  const topics = useMemo(() => {
    if (!slot.subject) return { ready: [], syllabus: [] }
    const label = subjects.find((s) => s.id === slot.subject)?.label
    const ready = topicsOfSubject(topicSubjects, [slot.subject, label]).map((t) => t.label)
    const keys = new Set(ready.map(topicKey))
    return { ready, syllabus: getTopics(slot.subject, grade).filter((t) => !keys.has(topicKey(t))) }
  }, [slot.subject, grade, subjects, topicSubjects])
  // A saved topic that is in neither list any more still shows as chosen.
  const kept = slot.topic && ![...topics.ready, ...topics.syllabus].includes(slot.topic) ? slot.topic : ''
  const clash = clashText(clashesFor(slot, timetable, { ignoreId: slot.id }))
  const ready = slot.subject && slot.days.length > 0
  const ref = useRef(null)
  useEffect(() => {
    // The form opens inside the day that was tapped: move focus into it and
    // bring it into view there.
    ref.current?.focus({ preventScroll: true })
    ref.current?.closest('.zs-tt-editor')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [])

  return (
    <section className="zs-tt-editor" aria-labelledby="zs-tt-edit-title">
      <h2 id="zs-tt-edit-title" className="zs-tt-title" tabIndex={-1} ref={ref}>
        {isNew ? 'Add study slot' : 'Edit study slot'}
      </h2>

      <div className="zs-tt-field">
        <div className="zs-tt-label" id="zs-tt-subj">Subject</div>
        <div className="zs-tt-chips" role="radiogroup" aria-labelledby="zs-tt-subj">
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={slot.subject === s.id}
              className="zs-tt-chip"
              onClick={() => set({ subject: s.id, topic: '' })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {(kept || topics.ready.length > 0 || topics.syllabus.length > 0) && (
        <label className="zs-tt-field">
          <span className="zs-tt-label">Topic</span>
          <select className="zs-tt-select" value={slot.topic} onChange={(e) => set({ topic: e.target.value })}>
            <option value="">Any topic</option>
            {kept && <option value={kept}>{kept}</option>}
            {topics.ready.length > 0 && (
              <optgroup label="Notes ready to study">
                {topics.ready.map((t) => <option key={t} value={t}>{t}</option>)}
              </optgroup>
            )}
            {topics.syllabus.length > 0 && (
              <optgroup label="Syllabus topics">
                {topics.syllabus.map((t) => <option key={t} value={t}>{t}</option>)}
              </optgroup>
            )}
          </select>
        </label>
      )}

      <div className="zs-tt-field">
        <div className="zs-tt-label">Start time</div>
        <TimeStepper label="Start time" value={slot.start} onChange={(start) => set({ start })} />
      </div>

      <div className="zs-tt-field">
        <div className="zs-tt-label" id="zs-tt-len">How long</div>
        <div className="zs-tt-chips" role="radiogroup" aria-labelledby="zs-tt-len">
          {LENGTHS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={slot.len === n} className="zs-tt-chip" onClick={() => set({ len: n })}>
              {n} min
            </button>
          ))}
        </div>
      </div>

      <div className="zs-tt-field">
        <div className="zs-tt-label">Repeats on</div>
        <DayPicker label="Repeats on" days={slot.days} onChange={(days) => set({ days })} />
      </div>

      <p className="zs-tt-cap">
        Study {formatTime(slot.start)} to {formatTime(slot.start + slot.len)} · Break {formatTime(slot.start + slot.len)} to {formatTime(slot.start + slot.len + 15)}, it moves with the slot
      </p>
      {clash && <p className="zs-tt-clash" role="alert">{clash}</p>}

      {askDays ? (
        <div className="zs-tt-ask" role="group" aria-labelledby="zs-tt-ask-q">
          <p id="zs-tt-ask-q" className="zs-tt-ask-q">Delete this slot from which days?</p>
          <div className="zs-tt-actions">
            <button type="button" className="lhx-btn lhx-btn-danger" autoFocus onClick={() => onDelete({ day })}>Only {DAY_LONG[day]}</button>
            <button type="button" className="lhx-btn lhx-btn-danger" onClick={() => onDelete({})}>Every day it repeats ({daysLabel(draft.days)})</button>
            <button type="button" className="lhx-btn lhx-btn-second" onClick={() => setAskDays(false)}>Keep it</button>
          </div>
        </div>
      ) : (
        <div className="zs-tt-actions">
          <button type="button" className="lhx-btn lhx-btn-primary" disabled={!ready} onClick={() => onSave(slot)}>Save slot</button>
          <button type="button" className="lhx-btn lhx-btn-second" onClick={onCancel}>Cancel</button>
          {!isNew && (
            // One record holds every day a slot repeats on, so ask which.
            <button type="button" className="lhx-btn lhx-btn-danger" onClick={() => (draft.days.length > 1 ? setAskDays(true) : onDelete({}))}>Delete slot</button>
          )}
        </div>
      )}
    </section>
  )
}

function BusyCard({ timetable, onOpen, onAdd, onRemove }) {
  const [adding, setAdding] = useState(false)
  useBackHandler(adding, () => setAdding(false))
  const [draft, setDraft] = useState({ kind: 'chores', start: 19 * 60, end: 20 * 60, days: [0, 1, 2, 3, 4] })
  const full = timetable.busy.length >= MAX_BUSY
  const problem = draft.end <= draft.start
    ? 'The end time has to be after the start time.'
    : draft.days.length === 0 ? 'Pick at least one day.' : ''
  const ok = !problem
  return (
    <section className="zs-tt-card" aria-labelledby="zs-tt-busy-title">
      <h2 id="zs-tt-busy-title" className="zs-tt-title">Busy times</h2>
      <p className="zs-tt-cap">For chores, sport or family time. A study slot warns you if it runs into one.</p>
      {timetable.busy.length > 0 && (
        <ul className="zs-tt-busy-list">
          {timetable.busy.map((b) => (
            <li key={b.id}>
              <span className="zs-tt-busy-txt">
                <span className="zs-tt-busy-name">{busyName(b.kind)} · {formatTime(b.start)} to {formatTime(b.end)}</span>
                <span className="zs-tt-busy-days">{daysLabel(b.days)}</span>
              </span>
              <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-quiet" onClick={() => onRemove(b.id)} aria-label={`Remove ${busyName(b.kind)}, ${daysLabel(b.days)}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="zs-tt-busy-form">
          <label className="zs-tt-field">
            <span className="zs-tt-label">What</span>
            <select className="zs-tt-select" value={draft.kind} onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value }))}>
              {BUSY_KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </label>
          <div className="zs-tt-two">
            <div className="zs-tt-field">
              <div className="zs-tt-label">From</div>
              <TimeStepper label="Busy from" value={draft.start} onChange={(start) => setDraft((d) => ({ ...d, start }))} />
            </div>
            <div className="zs-tt-field">
              <div className="zs-tt-label">To</div>
              <TimeStepper label="Busy until" value={draft.end} min={EARLIEST + STEP} max={23 * 60 + 45} onChange={(end) => setDraft((d) => ({ ...d, end }))} />
            </div>
          </div>
          <div className="zs-tt-field">
            <div className="zs-tt-label">Days</div>
            <DayPicker label="Busy days" days={draft.days} onChange={(days) => setDraft((d) => ({ ...d, days }))} />
          </div>
          {!ok && <p className="zs-tt-clash" role="alert">{problem}</p>}
          <div className="zs-tt-actions">
            <button type="button" className="lhx-btn lhx-btn-primary" disabled={!ok} onClick={() => { onAdd({ ...draft, id: newId('b') }); setAdding(false) }}>Add busy time</button>
            <button type="button" className="lhx-btn lhx-btn-second" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" className="zs-tt-add" disabled={full} onClick={() => { onOpen(); setAdding(true) }}>+ Add busy time</button>
      )}
    </section>
  )
}

function RemindersCard() {
  const [prefs, setPrefs] = useState(() => readReminderPrefs())
  const [note, setNote] = useState('')
  const native = isNativePlatform()
  const canNotify = !native && typeof window !== 'undefined' && 'Notification' in window
  // Android app with the phone-ringing plugin; false on the website.
  const canRing = native && phoneRingAvailable()
  const [ringStatus, setRingStatus] = useState(null)
  const [refused, setRefused] = useState(false)
  // The phone can stop it after it was turned on. The choice is kept, and it
  // rings again once the phone allows it.
  const stopped = prefs.ring && phoneAllowsRing(ringStatus) === false
  const ringing = prefs.ring && !stopped

  const save = (next) => setPrefs(writeReminderPrefs(next))

  // Read the phone's settings now and again when the learner comes back from
  // the phone's Settings page.
  useEffect(() => {
    if (!canRing) return undefined
    let live = true
    const read = () => phoneStatus().then((s) => {
      if (!live) return
      setRingStatus(s)
      if (phoneAllowsRing(s)) setRefused(false)
    })
    read()
    const onVisible = () => { if (document.visibilityState === 'visible') read() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { live = false; document.removeEventListener('visibilitychange', onVisible) }
  }, [canRing])

  const toggleRing = async () => {
    setNote('')
    setRefused(false)
    if (ringing) { save({ ...prefs, ring: false }); return }
    const { on, status } = await turnOnRinging()
    setRingStatus(status)
    setPrefs(readReminderPrefs())
    setRefused(!on)
  }

  const toggleNotify = async () => {
    setNote('')
    if (prefs.notify) { save({ ...prefs, notify: false }); return }
    if (!canNotify) { setNote('This browser can’t show notifications.'); return }
    let permission = window.Notification.permission
    if (permission === 'default') {
      try { permission = await window.Notification.requestPermission() } catch { permission = 'denied' }
    }
    if (permission === 'granted') save({ ...prefs, on: true, notify: true })
    else setNote('Notifications are blocked for ZedExams in this browser’s settings.')
  }

  return (
    <section className="zs-tt-card" aria-labelledby="zs-tt-rem-title">
      <div className="zs-tt-rem-head">
        <h2 id="zs-tt-rem-title" className="zs-tt-title">Reminders</h2>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.on}
          aria-label="Reminders"
          className="zs-tt-switch"
          onClick={() => save({ ...prefs, on: !prefs.on })}
        >
          <span className="zs-tt-switch-word">{prefs.on ? 'On' : 'Off'}</span>
          <span className="zs-tt-switch-track" aria-hidden="true"><i /></span>
        </button>
      </div>
      {canRing ? (
        <p className="zs-tt-cap">
          When a study slot starts, ZedExams plays a short sound and shows a reminder while it is open. Turn on ringing below so this phone reminds you even when ZedExams is closed.
        </p>
      ) : (
        <p className="zs-tt-cap">
          When a study slot starts, ZedExams plays a short sound and shows a reminder, while it is open on this device. It can’t remind you when it is closed.
        </p>
      )}
      {prefs.on && canRing && (
        <>
          <div className="zs-tt-rem-row">
            <span className="zs-tt-rem-label">Ring on this phone, even when ZedExams is closed, until you tap it</span>
            <button
              type="button"
              role="switch"
              aria-checked={ringing}
              aria-label="Ring on this phone"
              className="zs-tt-switch"
              onClick={toggleRing}
            >
              <span className="zs-tt-switch-word">{ringing ? 'On' : 'Off'}</span>
              <span className="zs-tt-switch-track" aria-hidden="true"><i /></span>
            </button>
          </div>
          {ringing && ringStatus?.onTimeSetting && ringStatus.onTime === false && (
            <div className="zs-tt-rem-row">
              <span className="zs-tt-rem-label">
                To ring right on time, allow “Alarms &amp; reminders” for ZedExams. Without it, Android can hold a reminder back by up to an hour.
              </span>
              <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-second" onClick={() => openOnTimeSettings()}>Allow</button>
            </div>
          )}
          {ringing && (
            <p className="zs-tt-cap">Silent mode and Do Not Disturb can still keep it quiet.</p>
          )}
        </>
      )}
      {prefs.on && canNotify && (
        <div className="zs-tt-rem-row">
          <span className="zs-tt-rem-label">Also as a browser notification, when ZedExams is in the background</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.notify}
            aria-label="Browser notifications"
            className="zs-tt-switch"
            onClick={toggleNotify}
          >
            <span className="zs-tt-switch-word">{prefs.notify ? 'On' : 'Off'}</span>
            <span className="zs-tt-switch-track" aria-hidden="true"><i /></span>
          </button>
        </div>
      )}
      {note && <p className="zs-tt-clash" role="status">{note}</p>}
      {prefs.on && canRing && (refused || stopped) && (
        <RingBlocked after={stopped ? 'and it rings again' : 'then try again'} />
      )}
    </section>
  )
}

/** The phone does not let ZedExams ring, and the way to change that. */
function RingBlocked({ after }) {
  return (
    <>
      <p className="zs-tt-clash" role="status">
        Notifications are turned off for ZedExams on this phone. Turn them on in the phone’s settings, {after}.
      </p>
      {canOpenPhoneSettings() && (
        <button type="button" className="lhx-btn lhx-btn-second zs-tt-rem-open" onClick={() => openPhoneNotificationSettings()}>Open phone settings</button>
      )}
    </>
  )
}

/**
 * Android app: once, under the day of the first study time saved. Without it a
 * learner makes a timetable and never learns that this phone could ring.
 */
function RingOffer({ onDone }) {
  const [refused, setRefused] = useState(false)
  const accept = async () => {
    const { on } = await turnOnRinging()
    if (on) onDone()
    else setRefused(true)
  }
  return (
    <div className="zs-tt-ask" role="group" aria-labelledby="zs-tt-ring-q">
      <p id="zs-tt-ring-q" className="zs-tt-ask-q">Ring this phone when it is time to study?</p>
      <p className="zs-tt-cap">It rings even when ZedExams is closed, until you tap it.</p>
      {refused && <RingBlocked after="then try again" />}
      <div className="zs-tt-actions">
        <button type="button" className="lhx-btn lhx-btn-primary" onClick={accept}>Turn on ringing</button>
        <button type="button" className="lhx-btn lhx-btn-second" onClick={onDone}>Not now</button>
      </div>
    </div>
  )
}

/**
 * The empty timetable, at the top of the page. "Make a week for me" asks one
 * thing; each answer is one tap and draws the week below as a preview.
 */
function EmptyWeek({ asking, busy, tried, onAsk, onPick, onAdd }) {
  const question = useRef(null)
  useEffect(() => { if (asking) question.current?.focus({ preventScroll: true }) }, [asking])
  if (asking) {
    return (
      <section className="zs-tt-card zs-tt-empty" aria-labelledby="zs-tt-when">
        <h2 id="zs-tt-when" className="zs-tt-title" tabIndex={-1} ref={question}>When do you like to study?</h2>
        <div className="zs-tt-when">
          {WEEK_TIMES.map((t) => (
            <button key={t.id} type="button" className="lhx-btn lhx-btn-second" disabled={busy !== ''} aria-busy={busy === t.id || undefined} onClick={() => onPick(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        {tried && <p className="zs-tt-clash" role="alert">You are busy then on every school day. Pick another time.</p>}
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={onAdd}>I’ll add my own times</button>
      </section>
    )
  }
  return (
    <section className="zs-tt-card zs-tt-empty" aria-labelledby="zs-tt-plan">
      <h2 id="zs-tt-plan" className="zs-tt-title">Plan your study week</h2>
      <p>Pick when you like to study and we fill in Monday to Friday. You can change any of it.</p>
      <div className="lhx-btn-stack">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onAsk}>Make a week for me</button>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={onAdd}>Add my first study time</button>
      </div>
    </section>
  )
}

/** The week drawn below is only an offer until "Use this week". */
function WeekOffer({ offer, onUse, onChange, onCancel }) {
  const title = useRef(null)
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [offer])
  return (
    <section className="zs-tt-card zs-tt-empty" aria-labelledby="zs-tt-offer">
      <h2 id="zs-tt-offer" className="zs-tt-title" tabIndex={-1} ref={title}>Here is your week</h2>
      <p>One subject a day, 45 minutes. It repeats every week, and you can change any day later. It is not saved yet.</p>
      {offer.skipped.length > 0 && (
        <p className="zs-tt-cap">You are busy then on {offer.skipped.map((d) => DAY_LONG[d]).join(' and ')}, so nothing is added there.</p>
      )}
      <div className="lhx-btn-stack">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onUse}>Use this week</button>
        <div className="lhx-btn-row">
          <button type="button" className="lhx-btn lhx-btn-second" onClick={onChange}>Pick another time</button>
          <button type="button" className="lhx-btn lhx-btn-quiet" onClick={onCancel}>Not now</button>
        </div>
      </div>
    </section>
  )
}

export default function StudyTimetablePage() {
  const back = useBackTo('/dashboard')
  const { getUserResults } = useLearnerFirestore()
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || null
  const grade = userProfile?.grade ? Number(userProfile.grade) : null
  const subjects = useMemo(() => getGradeSubjects(grade), [grade])
  const subjectLabel = (id) => subjects.find((s) => s.id === id)?.label || id

  const [timetable, setTimetable] = useState({ slots: [], busy: [] })
  // The timetable the server last accepted: what a refused save goes back to.
  const saved = useRef(timetable)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [topicSubjects, setTopicSubjects] = useState([])
  // null | { state: 'saving'|'saved'|'phone'|'error', done, undo, retry }
  const [note, setNote] = useState(null)
  const [editing, setEditing] = useState(null) // { draft, isNew, day }
  const [loadTry, setLoadTry] = useState(0)
  const [asking, setAsking] = useState(false)
  const [making, setMaking] = useState('') // the answer being worked on
  const [noRoom, setNoRoom] = useState(false)
  const [offer, setOffer] = useState(null) // makeWeek's answer, not saved

  useEffect(() => {
    let live = true
    setLoading(true)
    loadStudyTimetable(uid)
      .then((t) => { if (live) { saved.current = t; setTimetable(t); setLoadError(null) } })
      .catch((e) => { if (live) setLoadError(e) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [uid, loadTry])

  // Which topics can be opened. Late or missing, a slot opens its subject.
  useEffect(() => {
    let live = true
    loadSlotTopics(grade).then((t) => { if (live) setTopicSubjects(t) }).catch(() => {})
    return () => { live = false }
  }, [grade])

  const lastSave = useRef(0)
  const slowTimer = useRef(null)
  const hideTimer = useRef(null)
  useEffect(() => () => { clearTimeout(slowTimer.current); clearTimeout(hideTimer.current); lastSave.current = -1 }, [])

  // `done`: what to call the change once made ("Slot deleted"); a change with
  // one can be undone.
  const persist = (next, { done = '', day = null } = {}) => {
    const before = timetable
    if (day != null && before.slots.length === 0 && next.slots.length > 0 && takeRingOffer()) setRingOffer(day)
    const turn = lastSave.current + 1
    lastSave.current = turn
    const show = (state, extra) => {
      if (lastSave.current !== turn) return // a newer change has the strip now
      setNote({ state, done, undo: done ? before : null, ...extra })
      clearTimeout(hideTimer.current)
      if (state === 'saved' || state === 'phone') hideTimer.current = setTimeout(() => setNote(null), done ? UNDO_MS : NOTE_MS)
    }
    clearTimeout(slowTimer.current)
    setTimetable(next)
    // With no internet the write waits on the phone and goes up by itself, so
    // it is saved here: "Saving…" would never end.
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    show(offline ? 'phone' : 'saving')
    if (!offline) slowTimer.current = setTimeout(() => show('phone'), SLOW_MS)
    saveStudyTimetable(uid, next)
      .then(() => {
        saved.current = next
        if (lastSave.current === turn) clearTimeout(slowTimer.current)
        show('saved')
      })
      .catch(() => {
        if (lastSave.current !== turn) return
        clearTimeout(slowTimer.current)
        // Not `before`: that is one change back, and the change before this one
        // may have been refused too.
        setTimetable(saved.current)
        show('error', { undo: null, retry: () => persistRef.current(next, { done }) })
      })
  }
  // The day whose saved slot brought up the offer to ring, or null.
  const [ringOffer, setRingOffer] = useState(null)
  const persistRef = useRef(persist)
  useEffect(() => { persistRef.current = persist })

  // The week shown: Monday to Sunday of today, Lusaka time.
  const today = lusakaDayString()
  const todayIndex = lusakaParts().weekday - 1
  const monday = shiftDayKey(today, -todayIndex)
  const dayKeys = DAY_SHORT.map((_, i) => shiftDayKey(monday, i))
  const dayRefs = useRef([])
  // The days drawn in full. Today to begin with; the rest are one line each
  // until tapped.
  const [openDays, setOpenDays] = useState(() => new Set([todayIndex]))
  const openDay = (day) => setOpenDays((was) => (was.has(day) ? was : new Set(was).add(day)))
  // A day with its form open stays open: closing it would hide the form, and
  // would fold the day away the moment the slot is saved.
  const toggleDay = (day) => setOpenDays((was) => {
    if (editing?.day === day) return was.has(day) ? was : new Set(was).add(day)
    const next = new Set(was)
    if (next.has(day)) next.delete(day)
    else next.add(day)
    return next
  })
  // A closed day in one line: its study slots, else what it is busy with.
  const daySummary = (rows) => {
    const study = rows.filter((r) => r.type === 'study')
    if (study.length > 0) {
      return study.map((r) => (
        <span key={r.id} className="zs-tt-sum-item"><b>{formatTime(r.start)}</b> <span>{r.slot.topic || subjectLabel(r.slot.subject)}</span></span>
      ))
    }
    const busy = rows.filter((r) => r.type === 'busy')
    if (busy.length > 0) return <span>No study · {busy.map((r) => busyName(r.busy.kind)).join(', ')}</span>
    return <span>Nothing planned.</span>
  }

  const addSlot = (day) => { openDay(day); setEditing({
    isNew: true,
    day,
    draft: {
      id: newId('s'),
      subject: nextSubjectFor(timetable, subjects.map((s) => s.id)),
      topic: '',
      start: firstFreeStart(timetable, day, LENGTH),
      len: LENGTH,
      days: [day],
    },
  }) }

  // Open on today's card, once, after the timetable has loaded. Scrolling
  // only: focus stays where it was, so a screen reader is not moved.
  const openedOnToday = useRef(false)
  useEffect(() => {
    if (loading || loadError || openedOnToday.current) return
    openedOnToday.current = true
    // An empty week opens at the top, where the button that fills it is.
    if (todayIndex > 0 && timetable.slots.length > 0) dayRefs.current[todayIndex]?.scrollIntoView?.({ block: 'start' })
  }, [loading, loadError, todayIndex, timetable.slots.length])

  // The form is taller than the row it leaves behind: when it closes, keep the
  // day that was being changed on screen.
  const closeEditor = () => {
    const card = dayRefs.current[editing.day]
    setEditing(null)
    setTimeout(() => card?.scrollIntoView?.({ block: 'nearest' }), 0)
  }
  // The phone's Back closes the open form first, not the page.
  useBackHandler(Boolean(editing), closeEditor)

  const toTop = () => window.scrollTo?.({ top: 0, behavior: 'auto' })

  // The scores only choose the order, so a slow or failed read never holds the
  // week back: the subjects then come in their usual order.
  const askedFor = useRef(0)
  const offerWeek = async (when) => {
    const turn = askedFor.current + 1
    askedFor.current = turn
    setMaking(when)
    setNoRoom(false)
    const results = await Promise.race([
      Promise.resolve().then(() => getUserResults(uid, 50)).catch(() => []),
      new Promise((resolve) => { setTimeout(() => resolve([]), SCORES_MS) }),
    ])
    if (askedFor.current !== turn) return
    setMaking('')
    const made = makeWeek(timetable, { when, subjectIds: weakestFirst(subjects.map((s) => s.id), subjectScores(results)) })
    if (made.added === 0) { setNoRoom(true); return }
    setOffer(made)
    toTop()
  }
  const dropWeek = () => { askedFor.current += 1; setOffer(null); setMaking(''); setNoRoom(false) }
  const closeOffer = (next) => { dropWeek(); setAsking(next) }
  // A week, offered or still being made, was built from the timetable at the
  // tap, and "Use this week" saves over all of it. So any change since then (a
  // saved slot, an Undo, a refused save), or a form opened to make one, drops it.
  useEffect(dropWeek, [timetable, editing])
  const acceptWeek = () => {
    persist(offer.timetable, { done: 'Your week is ready', day: todayIndex })
    closeOffer(false)
    openDay(todayIndex)
    const card = dayRefs.current[todayIndex]
    setTimeout(() => {
      card?.querySelector('.zs-tt-day-h')?.focus({ preventScroll: true })
      card?.scrollIntoView?.({ block: 'start' })
    }, 0)
  }
  const addFirst = () => { closeOffer(false); addSlot(todayIndex) }
  // While a week is offered, the days show it.
  const shown = offer ? offer.timetable : timetable

  const renderEditor = () => (
    <SlotEditor
      key={editing.draft.id}
      draft={editing.draft}
      day={editing.day}
      topicSubjects={topicSubjects}
      isNew={editing.isNew}
      subjects={subjects}
      grade={grade}
      timetable={timetable}
      onCancel={closeEditor}
      onSave={(slot) => { persist(withSlot(timetable, slot), { day: editing.day }); closeEditor() }}
      onDelete={({ day }) => {
        const { id } = editing.draft
        persist(day === undefined ? withoutSlot(timetable, id) : withoutSlotDay(timetable, id, day), { done: 'Slot deleted' })
        closeEditor()
      }}
    />
  )

  return (
    <div className="zs-tt">
      <SeoHelmet title="My timetable" path="/study-timetable" noIndex />
      <LearnerPageTop back={back} title="My timetable" sub={weekRangeLabel(monday)} />

      <SaveStrip
        note={note}
        onUndo={() => persist(note.undo)}
        onRetry={() => note.retry()}
        onClose={() => setNote(null)}
      />

      {loadError ? (
        <div className="zs-tt-card zs-tt-empty" role="alert">
          <p>We couldn’t load your timetable. Check your internet and try again.</p>
          <button type="button" className="lhx-btn lhx-btn-second" disabled={loading} aria-busy={loading || undefined} onClick={() => setLoadTry((n) => n + 1)}>Try again</button>
        </div>
      ) : loading ? (
        <LearnerLoading shape="cards" label="Loading your timetable…" onRetry={() => setLoadTry((n) => n + 1)} />
      ) : (
        <>
          {offer ? (
            <WeekOffer offer={offer} onUse={acceptWeek} onChange={() => closeOffer(true)} onCancel={() => closeOffer(false)} />
          ) : timetable.slots.length === 0 && !editing && subjects.length > 0 && (
            <EmptyWeek
              asking={asking}
              busy={making}
              tried={noRoom}
              onAsk={() => setAsking(true)}
              onPick={offerWeek}
              onAdd={addFirst}
            />
          )}

          <div className="zs-tt-card zs-tt-week">
            {dayKeys.map((key, i) => {
              const rows = dayRows(shown, i)
              const [, m, d] = key.split('-').map(Number)
              const past = i < todayIndex
              const nextKey = past ? shiftDayKey(key, 7).split('-').map(Number) : null
              const heading = `${i === todayIndex ? 'Today, ' : ''}${DAY_LONG[i]} ${d} ${MONTHS[m - 1]}`
              // One day is open at a time to begin with (today); the rest are
              // one line each. A week on offer is shown as lines only.
              const isOpen = !offer && (openDays.has(i) || editing?.day === i)
              const line = (
                <>
                  <span className="zs-tt-day-name">{heading}</span>
                  {!isOpen && <span className="zs-tt-day-sum">{daySummary(rows)}</span>}
                </>
              )
              return (
                <section
                  key={key}
                  ref={(el) => { dayRefs.current[i] = el }}
                  className={`zs-tt-day${i === todayIndex ? ' is-today' : past ? ' is-past' : ''}${isOpen ? ' is-open' : ''}`}
                  aria-label={heading}
                >
                  <h2 className="zs-tt-day-h" tabIndex={-1}>
                    {offer ? <span className="zs-tt-day-line">{line}</span> : (
                      <button type="button" className="zs-tt-day-line" aria-expanded={isOpen} onClick={() => toggleDay(i)}>
                        {line}
                        <span className="zs-tt-day-chev" aria-hidden="true">›</span>
                      </button>
                    )}
                  </h2>
                  {isOpen && (
                    <div className="zs-tt-day-body">
                      {past && <p className="zs-tt-cap zs-tt-day-next">Next: {DAY_SHORT[i]} {nextKey[2]} {MONTHS[nextKey[1] - 1]}</p>}
                      {rows.length === 0 ? (
                        <p className="zs-tt-cap">Nothing planned.</p>
                      ) : (
                        <ul className="zs-tt-rows">
                          {rows.map((r) => (
                            <li key={r.id} className={`zs-tt-row is-${r.type}`}>
                              <span className="zs-tt-time">
                                <b>{formatTime(r.start)}</b>
                                {r.type !== 'break' && <span>to {formatTime(r.end)}</span>}
                              </span>
                              <span className="zs-tt-what">
                                {r.type === 'study' && (
                                  <>
                                    <span className="zs-tt-what-t">{r.slot.topic || subjectLabel(r.slot.subject)}</span>
                                    <span className="zs-tt-what-s">
                                      {r.slot.topic ? `${subjectLabel(r.slot.subject)} · ` : ''}
                                      <Link to={slotPath(r.slot, { topicSubjects, subjectLabel: subjectLabel(r.slot.subject) })}>Study ›</Link>
                                    </span>
                                  </>
                                )}
                                {r.type === 'break' && (
                                  <span className="zs-tt-what-s"><span>Break</span>, 15 min</span>
                                )}
                                {r.type === 'busy' && <span className="zs-tt-what-t">{busyName(r.busy.kind)}</span>}
                              </span>
                              {r.type === 'study' && (
                                <button
                                  type="button"
                                  className="lhx-btn lhx-btn-sm lhx-btn-quiet"
                                  aria-label={`Edit ${r.slot.topic || subjectLabel(r.slot.subject)}, ${DAY_LONG[i]} ${formatTime(r.start)}`}
                                  onClick={() => setEditing({ isNew: false, day: i, draft: r.slot })}
                                >
                                  Edit
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {editing && editing.day === i ? renderEditor() : (
                        <button
                          type="button"
                          className="zs-tt-add"
                          disabled={timetable.slots.length >= MAX_SLOTS || subjects.length === 0}
                          onClick={() => addSlot(i)}
                        >
                          + Add slot
                        </button>
                      )}
                    </div>
                  )}
                  {ringOffer === i && !offer && <RingOffer onDone={() => setRingOffer(null)} />}
                </section>
              )
            })}
          </div>

          {!offer && (
            <>
              <BusyCard
                timetable={timetable}
                onOpen={dropWeek}
                onAdd={(b) => persist(withBusy(timetable, b))}
                onRemove={(id) => persist(withoutBusy(timetable, id), { done: 'Busy time removed' })}
              />
              <RemindersCard key={ringOffer == null ? 'reminders' : 'offered'} />
            </>
          )}
        </>
      )}
    </div>
  )
}
