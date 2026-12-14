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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { capture } from '../../utils/analytics'
import useConsentAnswered from '../../shared/hooks/useConsentAnswered'
import { hasAnswered, listActiveSurveys, submitSurveyResponse } from '../../services/surveys'
import {
  SURVEY_EVENTS,
  activeLongEnough,
  hasAnyAnswer,
  isSurveyQuietPath,
  markDone,
  markShown,
  parseSeen,
  pickSurvey,
  seenStorageKey,
  surveyRoleFor,
} from '../../shared/utils/surveyCore'
import SurveySheet from './SurveySheet'

const TICK_MS = 5000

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

  if (!open || !candidate) return null

  const setAnswer = (id, value) => setAnswers((a) => ({ ...a, [id]: value }))

  return (
    <SurveySheet
      survey={candidate}
      answers={answers}
      onAnswer={setAnswer}
      canSend={hasAnyAnswer(candidate, answers) && !sending}
      sending={sending}
      error={error}
      sent={sent}
      onSend={send}
      onClose={close}
    />
  )
}
