/**
 * WelcomeFirstWin — the one-time welcome a NEW learner sees on Home.
 *
 * Learners were signing up, finishing the setup wizard and then trying
 * nothing: Home lists everything and points at nothing. This sheet points at
 * one thing — Today's Quiz, five quick questions — with one button.
 *
 * Shown once per device (WELCOME_STORAGE_KEYS.learner), and only to an
 * account made in the last NEW_ACCOUNT_WINDOW_DAYS (shared/utils/
 * welcomeFirstWinCore), so a long-standing learner on a new phone never sees
 * it. Every exit records which way they went in analytics — the light
 * measure of whether the first step was taken. It waits for the cookie
 * banner to be answered, because the banner paints over its buttons.
 *
 * A learner whose set-up led into the first quiz has already been asked, so
 * this never asks again.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import { readFirstQuiz } from '../../../shared/utils/firstQuiz'
import {
  WELCOME_EVENTS,
  WELCOME_STORAGE_KEYS,
  accountCreatedMs,
  shouldShowWelcome,
  welcomeTitle,
} from '../../../shared/utils/welcomeFirstWinCore'

/** Where the one button goes. */
export const LEARNER_FIRST_WIN_PATH = '/daily'

function readStored() {
  try {
    return localStorage.getItem(WELCOME_STORAGE_KEYS.learner)
  } catch {
    // No storage, no way to keep the "once" promise — stay quiet.
    return 'unavailable'
  }
}

function writeStored(value) {
  try {
    localStorage.setItem(WELCOME_STORAGE_KEYS.learner, value)
  } catch { /* ignore */ }
}

export default function WelcomeFirstWin() {
  const { userProfile, currentUser } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const decidedRef = useRef(false)
  const startRef = useRef(null)
  const sheetRef = useRef(null)

  const createdAtMs = accountCreatedMs({ profile: userProfile, user: currentUser })
  // The cookie banner sits over the bottom of the screen, where this sheet's
  // buttons are; let it be answered first.
  const consentAnswered = useConsentAnswered()

  useEffect(() => {
    if (decidedRef.current || createdAtMs == null || !consentAnswered) return
    decidedRef.current = true
    if (readFirstQuiz(currentUser?.uid)) return
    if (shouldShowWelcome({ stored: readStored(), createdAtMs, nowMs: Date.now() })) {
      setOpen(true)
      capture(WELCOME_EVENTS.shown, { role: 'learner' })
    }
  }, [createdAtMs, consentAnswered, currentUser?.uid])

  const start = useCallback(() => {
    writeStored('started')
    capture(WELCOME_EVENTS.started, { role: 'learner' })
    capture('daily_quiz_opened', { from: 'welcome' })
    setOpen(false)
    navigate(LEARNER_FIRST_WIN_PATH)
  }, [navigate])

  const dismiss = useCallback(() => {
    writeStored('dismissed')
    capture(WELCOME_EVENTS.dismissed, { role: 'learner' })
    setOpen(false)
  }, [])

  // The phone's Back closes this and stays on Home.
  useBackClosesPopup(open)

  useLayoutEffect(() => {
    if (open) startRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        dismiss()
        return
      }
      if (e.key !== 'Tab') return
      const focusables = Array.from(sheetRef.current?.querySelectorAll('button') || [])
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
  }, [open, dismiss])

  if (!open) return null

  return (
    <>
      <div className="lhx-sheet-backdrop" aria-hidden="true" onClick={dismiss} />
      <div
        className="lhx-sheet lhx-welcome"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lhx-welcome-title"
        aria-describedby="lhx-welcome-body"
        ref={sheetRef}
      >
        <div className="lhx-sheet-grab" aria-hidden="true" />
        <img
          className="lhx-welcome-zed"
          src="/images/characters/poses/zed-waving.webp"
          alt=""
          width="96"
          height="96"
        />
        <h2 id="lhx-welcome-title" className="lhx-welcome-title">
          {welcomeTitle(userProfile?.displayName)}
        </h2>
        <p id="lhx-welcome-body" className="lhx-welcome-body">
          Ready for your first challenge? <strong>Today’s Quiz</strong> is 5 quick
          questions for your grade. See how many you can get right!
        </p>
        <button
          type="button"
          className="lhx-btn lhx-btn-primary lhx-btn-block"
          ref={startRef}
          onClick={start}
        >
          Play today’s quiz
        </button>
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={dismiss}>
          I’ll look around first
        </button>
      </div>
    </>
  )
}
