/**
 * FocusRoomPage — the Z-Study Focus room (2026-12), built from the owner's
 * Z-Study mockup ("Focus" on a computer, "FocusPhone" on a phone, light and
 * Night). Opened from Home's Study tools.
 *
 * A study timer of 25, 45 or 60 minutes with a break after it, the learner's
 * choice of what they are studying (a list, and a box that searches it), a
 * sound cue at each change, and the learner's study history (rules and words
 * in lib/focusRoomCore.js, sounds in lib/focusSounds.js).
 *
 * The timer lives in the device's storage (lib/focusTimerStore.js) and is
 * also run by FocusTimerHost, mounted for the whole app, so it keeps going
 * while the learner opens a note, refreshes or locks the phone. A finished
 * study session is saved to `studyHistory/{uid}/entries/{sessionId}`: the
 * picked topic, the minutes, the day and the end time — the box only SEARCHES; nothing the
 * learner types is saved or sent.
 *
 * WHAT THE MOCKUP HAS AND THIS DOES NOT: "From today's timetable" and "N of 3
 * study slots done today".
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../focusRoom.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useLearnerDashboard } from '../../learnerHome'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import ShareWithParent from '../../../shared/components/ShareWithParent'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { buildStudyMessage } from '../../../shared/utils/parentShare.js'
import { getTopics } from '../../../config/curriculum'
import {
  TONES, CUE_TEXT, STUDY_LENGTHS, breakMinutesFor, phaseSeconds, formatClock, clockLabel,
  startLabel, sessionsLine, focusChoices, topicChoices, searchChoices,
  startTimer, pauseTimer, chooseMode, resetTimer, setLength, setPick,
  recentHistory, weekMinutes, minutesText, dayLabel, sessionEndText,
} from '../lib/focusRoomCore'
import { CUE_EVENT, newSessionId, updateTimer } from '../lib/focusTimerStore'
import { SESSIONS_EVENT, playNow, readSessions, readSound, saveSound } from '../lib/focusEffects'
import { playCue, unlockSound } from '../lib/focusSounds'
import PhoneRingNote from '../components/PhoneRingNote'
import { isNativePlatform } from '../../../utils/runtime.js'
import useFocusTimer from '../hooks/useFocusTimer'
import useTodaySlots from '../hooks/useTodaySlots'
import { loadSlotTopics, slotPath } from '../../studyTimetable'
import { topicsOfSubject } from '../../../shared/utils/notesTopics.js'
import { topicKey } from '../../../shared/utils/topicQuizLinks.js'
import { loadStudyHistory } from '../services/studyHistoryService'

// History rows on the first look; the rest of the 14 days are one tap away.
const HISTORY_SHOWN = 3
const historyRow = (e) => (
  <li key={e.id} className="zs-focus-hist-row">
    <span className="zs-focus-hist-topic">{e.topic}</span>
    <span className="zs-focus-hist-min">{minutesText(e.minutes)}</span>
    <span className="zs-focus-hist-when">{[dayLabel(e.day), sessionEndText(e)].filter(Boolean).join(' · ')}</span>
  </li>
)

const RING_R = 102
const RING_C = 2 * Math.PI * RING_R

export default function FocusRoomPage() {
  const back = useBackTo('/dashboard')
  const { currentUser, userProfile } = useAuth() || {}
  const uid = currentUser?.uid || null
  const { data, loading } = useLearnerDashboard()

  const [sound, setSound] = useState(() => readSound())
  useEffect(() => { saveSound(sound) }, [sound])

  const [sessions, setSessions] = useState(() => readSessions(uid))
  const [historyTick, setHistoryTick] = useState(0)
  useEffect(() => {
    const onDone = () => {
      setSessions(readSessions(uid))
      // Give the history write a moment to land before reading it back.
      setTimeout(() => setHistoryTick((n) => n + 1), 1500)
    }
    window.addEventListener(SESSIONS_EVENT, onDone)
    return () => window.removeEventListener(SESSIONS_EVENT, onDone)
  }, [uid])

  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const showToast = useCallback((cue) => {
    clearTimeout(toastTimer.current)
    setToast(cue)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])
  useEffect(() => {
    const onCue = (e) => { if (e?.detail?.cue) showToast(e.detail.cue) }
    window.addEventListener(CUE_EVENT, onCue)
    return () => { window.removeEventListener(CUE_EVENT, onCue); clearTimeout(toastTimer.current) }
  }, [showToast])

  // Declared after the listeners above on purpose: effects run in order, and
  // the timer settles a phase that ended while the app was closed in its
  // first effect, which announces the cue and the finished session.
  const timer = useFocusTimer({ uid })

  const changeTimer = (fn) => updateTimer(fn, uid)

  const total = phaseSeconds(timer.mode, timer.minutes)
  const study = timer.mode === 'study'
  const breakMin = breakMinutesFor(timer.minutes)

  // What the learner can study: the short list first, then (for the search
  // box only) every topic of their grade's subjects.
  const todaySlots = useTodaySlots(uid)
  const grade = Number(String(userProfile?.grade ?? '').replace(/\D/g, '')) || null
  // The topics with a note or a quiz, so a chosen topic opens its own page.
  const [topicSubjects, setTopicSubjects] = useState([])
  useEffect(() => {
    let live = true
    loadSlotTopics(grade).then((t) => { if (live) setTopicSubjects(t) }).catch(() => {})
    return () => { live = false }
  }, [grade])
  const labelOf = useCallback((id) => (data?.subjects || []).find((s) => s.id === id)?.label || '', [data?.subjects])
  const pathFor = useCallback(
    (slot) => slotPath(slot, { topicSubjects, subjectLabel: labelOf(slot.subject) }),
    [topicSubjects, labelOf],
  )
  const topicsFor = useCallback((id) => {
    if (!grade) return []
    const ready = topicsOfSubject(topicSubjects, [id, labelOf(id)]).map((t) => t.label)
    const keys = new Set(ready.map(topicKey))
    return [...ready, ...getTopics(id, grade).filter((t) => !keys.has(topicKey(t)))]
  }, [grade, topicSubjects, labelOf])
  const choices = useMemo(() => focusChoices({
    resume: data?.learningResume,
    weakTopic: data?.planWeakTopic,
    subjects: data?.subjects,
    slots: todaySlots,
    pathFor,
  }), [data?.learningResume, data?.planWeakTopic, data?.subjects, todaySlots, pathFor])
  const searchable = useMemo(() => [
    ...choices,
    ...topicChoices(data?.subjects, topicsFor, pathFor),
  ], [choices, data?.subjects, topicsFor, pathFor])
  const [query, setQuery] = useState('')
  const matches = useMemo(() => searchChoices(searchable, query), [searchable, query])

  const pick = timer.pick || choices[0] || null
  // On a phone the list of what to study is put away until "Change" is
  // tapped; on a computer it is always beside the timer (focusRoom.css).
  const [picking, setPicking] = useState(false)
  const timerRef = useRef(null)
  const choose = (c) => {
    changeTimer((s) => setPick(s, c))
    setQuery('')
    if (picking) {
      setPicking(false)
      timerRef.current?.scrollIntoView?.({ block: 'nearest' })
    }
  }
  const pickerRef = useRef(null)
  const togglePicker = () => {
    const open = !picking
    setPicking(open)
    // After the list is drawn, so there is something to focus.
    if (open) setTimeout(() => pickerRef.current?.querySelector('input, [aria-checked="true"]')?.focus(), 0)
  }

  // Stopping a running clock asks first: the time so far would not count.
  const [asked, setConfirm] = useState(null) // null | 'reset' | 'study' | 'break'
  const confirm = timer.running ? asked : null // a clock that stopped has nothing to confirm
  const stop = (action) => {
    if (action === 'reset') changeTimer((s) => resetTimer(s))
    else changeTimer((s) => chooseMode(s, action))
    setConfirm(null)
  }
  const askOrDo = (action) => {
    if (timer.running) setConfirm(action)
    else stop(action)
  }

  const press = () => {
    unlockSound()
    if (timer.running) {
      changeTimer((s) => pauseTimer(s, Date.now()))
      return
    }
    let cue = null
    changeTimer((s) => {
      const out = startTimer({ ...s, pick: s.pick || pick }, Date.now(), newSessionId())
      cue = out.cue
      return out.state
    })
    if (cue) playNow(cue)
  }
  const pickTone = (i) => {
    unlockSound()
    setSound((s) => ({ ...s, tone: i }))
    playCue('test', i)
    showToast('test')
  }

  // The study history: the last 14 days, and this week's total.
  const [history, setHistory] = useState(null)
  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    loadStudyHistory(uid)
      .then((rows) => { if (!cancelled) setHistory(rows) })
      .catch(() => { if (!cancelled) setHistory([]) })
    return () => { cancelled = true }
  }, [uid, historyTick])
  const today = lusakaDayString()
  const recent = useMemo(() => recentHistory(history || [], today, 14), [history, today])
  const week = useMemo(() => weekMinutes(history || [], today), [history, today])
  const thisWeek = useMemo(() => (history || []).filter((e) => weekMinutes([e], today) > 0), [history, today])
  const shareMessage = buildStudyMessage({ weekMinutes: week, sessions: thisWeek.length, topics: thisWeek.map((e) => e.topic) })

  return (
    <div className="zs-focus">
      <SeoHelmet title="Focus room" path="/focus" noIndex />
      <LearnerPageTop back={back} title="Focus room" />

      <div className="zs-focus-toast" role="status" aria-live="polite">
        {toast && <span className={`zs-focus-toast-in is-${toast}`}>{CUE_TEXT[toast]}</span>}
      </div>

      <div className="zs-focus-cols">
        <section className="zs-focus-card zs-focus-timer" aria-label="Study timer" ref={timerRef}>
          <div className="zs-focus-now">
            <span className="zs-focus-now-k">Now studying</span>
            {pick && pick.to
              ? <Link className="zs-focus-now-v zs-focus-now-link" to={pick.to}>{pick.title}</Link>
              : <span className="zs-focus-now-v">{pick ? pick.title : 'Your own work'}</span>}
            {searchable.length > 1 && (
              <button
                type="button"
                className="zs-focus-change"
                aria-expanded={picking}
                aria-controls="zs-focus-picker"
                onClick={togglePicker}
              >
                {picking ? 'Close' : 'Change'}
              </button>
            )}
          </div>

          <div className="zs-focus-modes" role="group" aria-label="Timer">
            <button type="button" aria-pressed={study} onClick={() => (study && !timer.running ? null : askOrDo('study'))}>Study</button>
            <button type="button" aria-pressed={!study} onClick={() => (!study && !timer.running ? null : askOrDo('break'))}>Break {breakMin} min</button>
          </div>

          <div className={`zs-focus-ring${study ? '' : ' is-break'}`} role="timer" aria-label={clockLabel(timer.left)}>
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <circle className="zs-focus-ring-track" cx="120" cy="120" r={RING_R} />
              <circle
                className="zs-focus-ring-fill"
                cx="120" cy="120" r={RING_R}
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - timer.left / total)}
              />
            </svg>
            <div className="zs-focus-ring-txt" aria-hidden="true">
              <span className="zs-focus-clock">{formatClock(timer.left)}</span>
              <span className="zs-focus-unit">min left</span>
              <span className="zs-focus-mode">{study ? (timer.running ? 'Studying' : 'Study time') : 'Break time'}</span>
            </div>
          </div>

          {/* Nothing to choose while the clock runs. */}
          {!timer.running && (
            <div className="zs-focus-lengths" role="radiogroup" aria-label="How long to study">
              {STUDY_LENGTHS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={timer.minutes === m}
                  className={`zs-focus-length${timer.minutes === m ? ' is-on' : ''}`}
                  onClick={() => changeTimer((s) => setLength(s, m))}
                >
                  {m} min
                </button>
              ))}
            </div>
          )}

          {confirm ? (
            <div className="zs-focus-confirm" role="group" aria-labelledby="zs-focus-confirm-q">
              <p id="zs-focus-confirm-q" className="zs-focus-confirm-q">Stop the timer? The time so far won’t count.</p>
              <div className="zs-focus-actions">
                <button type="button" className="lhx-btn lhx-btn-primary" onClick={() => setConfirm(null)}>Keep going</button>
                <button type="button" className="lhx-btn lhx-btn-second" onClick={() => stop(confirm)}>Stop</button>
              </div>
            </div>
          ) : (
            <div className="zs-focus-actions">
              <button type="button" className="lhx-btn lhx-btn-primary" onClick={press}>{startLabel(timer)}</button>
              <button type="button" className="lhx-btn lhx-btn-second" onClick={() => askOrDo('reset')}>Reset</button>
            </div>
          )}
          {isNativePlatform() && sound.on && <PhoneRingNote />}
          <p className="zs-focus-sessions">{sessionsLine(sessions)}</p>
        </section>

        <div className="zs-focus-side">
          <section id="zs-focus-picker" className={`zs-focus-card zs-focus-picker${picking || searchable.length <= 1 ? ' is-open' : ''}`} aria-labelledby="zs-focus-pick-title" ref={pickerRef}>
            <h2 id="zs-focus-pick-title" className="zs-focus-title">What are you studying?</h2>
            {loading && !data ? (
              <p className="zs-focus-cap">Loading your subjects…</p>
            ) : choices.length === 0 ? (
              <p className="zs-focus-cap">Your subjects will appear here once your grade is set.</p>
            ) : (
              <>
                <label className="zs-focus-search">
                  <span className="zs-focus-search-k">Find a topic</span>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Type a topic, like fractions"
                    autoComplete="off"
                    aria-describedby="zs-focus-search-note"
                  />
                </label>
                {query.trim() && (
                  matches.length ? (
                    <ul className="zs-focus-matches" aria-label="Topics found">
                      {matches.map((c) => (
                        <li key={c.id}>
                          <button type="button" className="zs-focus-match" onClick={() => choose(c)}>
                            <span className="zs-focus-choice-t">{c.title}</span>
                            <span className="zs-focus-choice-s">{c.sub}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="zs-focus-cap" role="status">Pick a topic from the list.</p>
                  )
                )}
                <p id="zs-focus-search-note" className="zs-focus-cap">Pick from the list. Only the topic you pick is kept.</p>
                <ul className="zs-focus-choices" role="radiogroup" aria-labelledby="zs-focus-pick-title">
                  {choices.map((c) => {
                    const on = pick?.id === c.id
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={on}
                          className={`zs-focus-choice${on ? ' is-on' : ''}`}
                          onClick={() => choose(c)}
                        >
                          <span className="zs-focus-choice-t">{c.title}</span>
                          <span className="zs-focus-choice-s">{c.sub}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>

          <section className="zs-focus-card zs-focus-sounds" aria-labelledby="zs-focus-sound-title">
            <div className="zs-focus-sound-head">
              <h2 id="zs-focus-sound-title" className="zs-focus-title">Sounds</h2>
              <button
                type="button"
                role="switch"
                aria-checked={sound.on}
                aria-label="Sound cues"
                className="zs-focus-switch"
                onClick={() => setSound((s) => ({ ...s, on: !s.on }))}
              >
                <span className="zs-focus-switch-word">{sound.on ? 'On' : 'Off'}</span>
                <span className="zs-focus-switch-track" aria-hidden="true"><i /></span>
              </button>
            </div>
            <details className="lhx-more zs-focus-more">
              <summary>Change the sound <span className="lhx-more-v">{TONES[sound.tone]}</span></summary>
            <div className="zs-focus-tones" role="radiogroup" aria-label="Sound">
              {TONES.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={sound.tone === i}
                  className={`zs-focus-tone${sound.tone === i ? ' is-on' : ''}`}
                  onClick={() => pickTone(i)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="zs-focus-cap">
              Tap a sound to hear it. One chime when study starts, two when the break starts, three when it is time to study again.
            </p>
            </details>
          </section>

          <section className="zs-focus-card zs-focus-history" aria-labelledby="zs-focus-hist-title">
            <h2 id="zs-focus-hist-title" className="zs-focus-title">Your study history</h2>
            {history == null ? (
              <p className="zs-focus-cap">{uid ? 'Loading…' : 'Sign in to keep your study history.'}</p>
            ) : recent.length === 0 ? (
              <p className="zs-focus-cap">Finish a study session and it shows here.</p>
            ) : (
              <>
                <p className="zs-focus-hist-week">This week: <strong>{minutesText(week)}</strong></p>
                <ul className="zs-focus-hist">{recent.slice(0, HISTORY_SHOWN).map(historyRow)}</ul>
                {recent.length > HISTORY_SHOWN && (
                  <details className="lhx-more zs-focus-more">
                    <summary>Show the last 14 days <span className="lhx-more-v">{recent.length - HISTORY_SHOWN} more</span></summary>
                    <ul className="zs-focus-hist">{recent.slice(HISTORY_SHOWN).map(historyRow)}</ul>
                  </details>
                )}
                <div className="zs-focus-share"><ShareWithParent message={shareMessage} className="lhx-btn lhx-btn-second" /></div>
              </>
            )}
          </section>

          <p className="zs-focus-tip zs-bg-safe">
            Tip: {isNativePlatform() ? '' : 'put your phone face down. '}Study for {timer.minutes} minutes, then take a {breakMin} minute break.
          </p>
        </div>
      </div>
    </div>
  )
}
