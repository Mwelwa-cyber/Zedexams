/**
 * SurveyPrompt — the in-app survey pop-up for learners and teachers.
 *
 * An admin writes a survey in Admin › Inbox › Surveys and picks learners,
 * teachers or both. This component puts it in front of them — not when they
 * open the app, but once they have been using it (tab in view) for more than
 * three minutes, and at most twice per survey, the second time on a later
 * visit. Answered once, it never shows again. The rules are in
 * shared/utils/surveyCore; this file only counts time and draws the sheet.
 *
 * It stays out of the way: never over a quiz, exam, game or full-screen
 * studio (it waits for the next ordinary screen), never while the cookie
 * banner or another dialog is up, and never for admins or signed-out
 * visitors. Every question is optional; "Not now" always closes it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { capture } from '../../utils/analytics'
import useConsentAnswered from '../../shared/hooks/useConsentAnswered'
import { hasAnswered, listActiveSurveys, submitSurveyResponse } from '../../services/surveys'
import {
  SURVEY_EVENTS,
  SURVEY_RATING_LABELS,
  SURVEY_TEXT_MAX,
  activeLongEnough,
  cleanQuestions,
  hasAnyAnswer,
  isSurveyQuietPath,
  markDone,
  markShown,
  parseSeen,
  pickSurvey,
  seenStorageKey,
  surveyRoleFor,
} from '../../shared/utils/surveyCore'
import './surveyPrompt.css'

const TICK_MS = 5000
const RATING_FACES = ['😞', '🙁', '😐', '🙂', '😄']

function tabVisible() {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

function readSeen(uid, surveyId) {
  try {
    return parseSeen(localStorage.getItem(seenStorageKey(uid, surveyId)))
  } catch {
    // No storage means no way to keep the "at most twice" promise: treat the
    // survey as already shown twice rather than risk asking on every visit.
    return { shows: 99, lastShownAt: null, done: false }
  }
}

function writeSeen(uid, surveyId, value) {
  try {
    localStorage.setItem(seenStorageKey(uid, surveyId), JSON.stringify(value))
  } catch { /* ignore */ }
}

function otherDialogOpen(own) {
  if (typeof document === 'undefined') return false
  return Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"]'))
    .some((el) => el !== own)
}

export default function SurveyPrompt() {
  const { currentUser, isLearner, isTeacher, isAdmin } = useAuth()
  const { pathname } = useLocation()
  const consentAnswered = useConsentAnswered()
  const uid = currentUser?.uid || null
  const role = surveyRoleFor({ isLearner, isTeacher, isAdmin })

  const [ready, setReady] = useState(false)
  const [candidate, setCandidate] = useState(null)
  const [open, setOpen] = useState(false)
  const [answers, setAnswers] = useState({})
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const sheetRef = useRef(null)
  const firstRef = useRef(null)
  const loadedRef = useRef(false)

  // 1. Count the time this tab is in view, from the moment someone who could
  //    be surveyed is signed in. A hidden tab adds nothing.
  useEffect(() => {
    setReady(false)
    setCandidate(null)
    loadedRef.current = false
    if (!uid || !role) return undefined
    let active = 0
    let last = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      if (tabVisible()) active += Math.min(now - last, TICK_MS * 2)
      last = now
      if (activeLongEnough(active)) {
        clearInterval(timer)
        setReady(true)
      }
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [uid, role])

  // 2. Once the time is up, find a survey this person has not answered.
  useEffect(() => {
    if (!ready || !uid || !role || loadedRef.current) return undefined
    loadedRef.current = true
    let cancelled = false
    ;(async () => {
      let surveys = await listActiveSurveys()
      const answeredIds = []
      for (let i = 0; i < 5 && !cancelled; i += 1) {
        const seenById = Object.fromEntries(surveys.map((s) => [s.id, readSeen(uid, s.id)]))
        const pick = pickSurvey({ surveys, role, answeredIds, seenById, nowMs: Date.now() })
        if (!pick) return
        if (await hasAnswered(pick.id, uid)) {
          writeSeen(uid, pick.id, markDone(readSeen(uid, pick.id)))
          answeredIds.push(pick.id)
          surveys = surveys.filter((s) => s.id !== pick.id)
          continue
        }
        if (!cancelled) setCandidate(pick)
        return
      }
    })()
    return () => { cancelled = true }
  }, [ready, uid, role])

  // 3. Open it on an ordinary screen, when nothing else is in the way.
  useEffect(() => {
    if (!candidate || open || sent || !consentAnswered) return undefined
    const tryOpen = () => {
      if (isSurveyQuietPath(pathname) || otherDialogOpen(null) || !tabVisible()) return false
      writeSeen(uid, candidate.id, markShown(readSeen(uid, candidate.id), Date.now()))
      capture(SURVEY_EVENTS.shown, { role })
      setAnswers({})
      setError('')
      setOpen(true)
      return true
    }
    if (tryOpen()) return undefined
    const timer = setInterval(() => { if (tryOpen()) clearInterval(timer) }, TICK_MS)
    return () => clearInterval(timer)
  }, [candidate, open, sent, consentAnswered, pathname, uid, role])

  const close = useCallback(() => {
    if (!sent) capture(SURVEY_EVENTS.dismissed, { role })
    setOpen(false)
    setCandidate(null)
    setSent(false)
  }, [sent, role])

  const send = useCallback(async () => {
    if (!candidate || sending) return
    setSending(true)
    setError('')
    try {
      await submitSurveyResponse({ survey: candidate, uid, role, answers })
      writeSeen(uid, candidate.id, markDone(readSeen(uid, candidate.id)))
      capture(SURVEY_EVENTS.submitted, { role })
      setSent(true)
    } catch {
      setError('We could not send your answers. Check your connection and try again.')
    } finally {
      setSending(false)
    }
  }, [candidate, sending, uid, role, answers])

  useLayoutEffect(() => {
    if (open) firstRef.current?.focus()
  }, [open, sent])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
        return
      }
      if (e.key !== 'Tab') return
      const focusables = Array.from(sheetRef.current?.querySelectorAll('button, textarea') || [])
        .filter((el) => !el.disabled)
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, close])

  if (!open || !candidate) return null

  const questions = cleanQuestions(candidate.questions)
  const setAnswer = (id, value) => setAnswers((a) => ({ ...a, [id]: value }))
  const canSend = hasAnyAnswer(candidate, answers) && !sending

  return (
    <>
      <div className="zsv-backdrop" aria-hidden="true" onClick={close} />
      <div
        className="zsv-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="zsv-title"
        ref={sheetRef}
        data-testid="survey-prompt"
      >
        {sent ? (
          <div className="zsv-thanks">
            <p className="zsv-thanks-mark" aria-hidden="true">🎉</p>
            <h2 id="zsv-title" className="zsv-title">Thank you!</h2>
            <p className="zsv-intro">Your answers help us make ZedExams better.</p>
            <button type="button" className="zsv-primary" ref={firstRef} onClick={close}>Close</button>
          </div>
        ) : (
          <>
            <div className="zsv-head">
              <h2 id="zsv-title" className="zsv-title">{candidate.title || 'Quick question'}</h2>
              <button type="button" className="zsv-x" aria-label="Close" onClick={close}>×</button>
            </div>
            {candidate.intro ? <p className="zsv-intro">{candidate.intro}</p> : null}
            <div className="zsv-questions">
              {questions.map((q, i) => (
                <fieldset key={q.id} className="zsv-q">
                  <legend className="zsv-q-text">{q.text}</legend>
                  {q.type === 'rating' && (
                    <div className="zsv-rating" role="radiogroup" aria-label={q.text}>
                      {RATING_FACES.map((face, idx) => {
                        const value = idx + 1
                        const on = answers[q.id] === value
                        return (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            aria-label={SURVEY_RATING_LABELS[idx]}
                            className={`zsv-face${on ? ' is-on' : ''}`}
                            ref={i === 0 && idx === 0 ? firstRef : undefined}
                            onClick={() => setAnswer(q.id, value)}
                          >
                            <span aria-hidden="true">{face}</span>
                            <small>{SURVEY_RATING_LABELS[idx]}</small>
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {q.type === 'choice' && (
                    <div className="zsv-choices" role="radiogroup" aria-label={q.text}>
                      {q.options.map((opt, idx) => {
                        const on = answers[q.id] === opt
                        return (
                          <button
                            key={opt}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className={`zsv-choice${on ? ' is-on' : ''}`}
                            ref={i === 0 && idx === 0 ? firstRef : undefined}
                            onClick={() => setAnswer(q.id, opt)}
                          >
                            {opt}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {q.type === 'text' && (
                    <>
                      <textarea
                        className="zsv-text"
                        rows={3}
                        maxLength={SURVEY_TEXT_MAX}
                        value={answers[q.id] || ''}
                        ref={i === 0 ? firstRef : undefined}
                        onChange={(e) => setAnswer(q.id, e.target.value)}
                        aria-label={q.text}
                        aria-describedby={`zsv-hint-${q.id}`}
                      />
                      <p id={`zsv-hint-${q.id}`} className="zsv-hint">
                        Please don’t write your name or phone number.
                      </p>
                    </>
                  )}
                </fieldset>
              ))}
            </div>
            {error ? <p className="zsv-error" role="alert">{error}</p> : null}
            <div className="zsv-actions">
              <button type="button" className="zsv-primary" disabled={!canSend} onClick={send}>
                {sending ? 'Sending…' : 'Send'}
              </button>
              <button type="button" className="zsv-later" onClick={close}>Not now</button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
