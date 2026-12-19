/**
 * FocusRoomPage — the Z-Study Focus room (2026-12), built from the owner's
 * Z-Study mockup ("Focus" on a computer, "FocusPhone" on a phone, light and
 * Night). Opened from Home's Study tools.
 *
 * A 45-minute study timer and a 15-minute break timer, the learner's choice of
 * what they are studying, and a sound cue at each change (rules and words in
 * lib/focusRoomCore.js, sounds in lib/focusSounds.js).
 *
 * WHAT THE MOCKUP HAS AND THIS DOES NOT: "From today's timetable" and "N of 3
 * study slots done today" — the learner's own study timetable is a later
 * Z-Study piece, so the choices are what they were last reading, the topic
 * their quizzes point to, and their subjects, and the count is of study
 * sessions finished today on this device. Nothing here is saved to the server.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../focusRoom.css'
import { useLearnerDashboard } from '../../learnerHome'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import {
  TONES, CUE_TEXT, phaseSeconds, formatClock, clockLabel, secondsLeft, nextPhase,
  startLabel, sessionsToday, sessionsLine, focusChoices,
} from '../lib/focusRoomCore'
import { playCue, unlockSound } from '../lib/focusSounds'

// Device storage keys — a data contract with the learner's device.
const SOUND_KEY = 'zs:focus:sound'
const SESSIONS_KEY = 'zs:focus:sessions'

const RING_R = 102
const RING_C = 2 * Math.PI * RING_R

function useFocusTimer({ onCue, onStudyDone }) {
  const [mode, setMode] = useState('study')
  const [running, setRunning] = useState(false)
  const [left, setLeft] = useState(phaseSeconds('study'))
  const endsAt = useRef(null)

  useEffect(() => {
    if (!running) return undefined
    const tick = () => {
      // Already handled: the phase ended on an earlier tick and the timer is
      // stopping. Without this a tick that fires before React re-renders
      // would end the same phase twice and count the session twice.
      if (endsAt.current == null) return
      const s = secondsLeft(endsAt.current)
      if (s > 0) { setLeft(s); return }
      const next = nextPhase(mode)
      endsAt.current = null
      setRunning(false)
      setMode(next.mode)
      setLeft(next.left)
      if (next.finishedStudy) onStudyDone()
      onCue(next.cue)
    }
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [running, mode, onCue, onStudyDone])

  const start = () => {
    const total = phaseSeconds(mode)
    const from = left > 0 ? left : total
    if (from === total) onCue(mode === 'break' ? 'break' : 'study')
    endsAt.current = Date.now() + from * 1000
    setLeft(from)
    setRunning(true)
  }
  const pause = () => {
    setLeft(secondsLeft(endsAt.current))
    endsAt.current = null
    setRunning(false)
  }
  const choose = (m) => {
    endsAt.current = null
    setRunning(false)
    setMode(m)
    setLeft(phaseSeconds(m))
  }
  return { mode, running, left, start, pause, choose, reset: () => choose(mode) }
}

export default function FocusRoomPage() {
  const goUp = useGoUp('/dashboard')
  const { data } = useLearnerDashboard()

  const [sound, setSound] = useState(() => {
    const saved = readJson(SOUND_KEY, null)
    return {
      on: saved?.on !== false,
      tone: Number.isInteger(saved?.tone) && saved.tone >= 0 && saved.tone < TONES.length ? saved.tone : 0,
    }
  })
  useEffect(() => { writeJson(SOUND_KEY, sound) }, [sound])

  const [sessions, setSessions] = useState(() => sessionsToday(readJson(SESSIONS_KEY, null), lusakaDayString()))
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const soundRef = useRef(sound)
  useEffect(() => { soundRef.current = sound }, [sound])
  const onCue = useCallback((cue) => {
    if (soundRef.current.on || cue === 'test') playCue(cue, soundRef.current.tone)
    clearTimeout(toastTimer.current)
    setToast(cue)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])
  const onStudyDone = useCallback(() => {
    const day = lusakaDayString()
    const count = sessionsToday(readJson(SESSIONS_KEY, null), day) + 1
    writeJson(SESSIONS_KEY, { day, count })
    setSessions(count)
  }, [])

  const timer = useFocusTimer({ onCue, onStudyDone })
  const total = phaseSeconds(timer.mode)
  const study = timer.mode === 'study'

  const choices = useMemo(() => focusChoices({
    resume: data?.learningResume,
    weakTopic: data?.planWeakTopic,
    subjects: data?.subjects,
  }), [data?.learningResume, data?.planWeakTopic, data?.subjects])
  const [pickId, setPickId] = useState(null)
  const pick = choices.find((c) => c.id === pickId) || choices[0] || null
  const pickerRef = useRef(null)

  const press = () => {
    unlockSound()
    if (timer.running) timer.pause()
    else timer.start()
  }
  const pickTone = (i) => {
    unlockSound()
    setSound((s) => ({ ...s, tone: i }))
    playCue('test', i)
    clearTimeout(toastTimer.current)
    setToast('test')
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }

  return (
    <div className="zs-focus">
      <SeoHelmet title="Focus room" path="/focus" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Home" onClick={goUp} />
        <h1 className="zs-focus-h1">Focus room</h1>
      </div>

      <div className="zs-focus-toast" role="status" aria-live="polite">
        {toast && <span className={`zs-focus-toast-in is-${toast}`}>{CUE_TEXT[toast]}</span>}
      </div>

      <div className="zs-focus-cols">
        <section className="zs-focus-card zs-focus-timer" aria-label="Study timer">
          <div className="zs-focus-now">
            <span className="zs-focus-now-k">Now studying</span>
            <span className="zs-focus-now-v">{pick ? pick.title : 'Your own work'}</span>
            {choices.length > 1 && (
              <button
                type="button"
                className="zs-focus-change"
                onClick={() => pickerRef.current?.querySelector('[aria-checked="true"]')?.focus()}
              >
                Change
              </button>
            )}
          </div>

          <div className="zs-focus-modes" role="group" aria-label="Timer">
            <button type="button" aria-pressed={study} onClick={() => timer.choose('study')}>Study 45 min</button>
            <button type="button" aria-pressed={!study} onClick={() => timer.choose('break')}>Break 15 min</button>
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

          <div className="zs-focus-actions">
            <button type="button" className="zs-focus-go" onClick={press}>{startLabel(timer)}</button>
            <button type="button" className="zs-focus-reset" onClick={timer.reset}>Reset</button>
          </div>
          <p className="zs-focus-sessions">{sessionsLine(sessions)}</p>
        </section>

        <div className="zs-focus-side">
          <section className="zs-focus-card zs-focus-picker" aria-labelledby="zs-focus-pick-title" ref={pickerRef}>
            <h2 id="zs-focus-pick-title" className="zs-focus-title">What are you studying?</h2>
            {choices.length === 0 ? (
              <p className="zs-focus-cap">Your subjects will appear here once your grade is set.</p>
            ) : (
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
                        onClick={() => setPickId(c.id)}
                      >
                        <span className="zs-focus-choice-t">{c.title}</span>
                        <span className="zs-focus-choice-s">{c.sub}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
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
          </section>

          <p className="zs-focus-tip">
            Tip: put your phone face down. Study for 45 minutes, then take a 15 minute break.
          </p>
        </div>
      </div>
    </div>
  )
}
