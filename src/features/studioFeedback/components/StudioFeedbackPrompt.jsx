/**
 * StudioFeedbackPrompt — the small card that asks a teacher how a studio item
 * (lesson plan, scheme of work, …) turned out.
 *
 * Mounted once in App. A studio calls noteStudioItemMade(tool) when a new item
 * is made; about a minute later, while the teacher is still in the teacher
 * area with the tab in view, this card appears in a corner. If they left
 * before the minute was up, it appears a few seconds into their next visit.
 * Once per teacher per tool: shown once means never again for that tool.
 *
 * It is a corner card, not a full-screen sheet — nothing behind it is
 * blocked, and the teacher can keep reading the plan. Teachers only (never
 * learners or admins), never while the cookie banner or another dialog is up.
 * The rules are in ../lib/studioFeedbackCore; this file counts time and
 * draws the card.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import {
  STUDIO_FEEDBACK_COMMENT_MAX,
  STUDIO_FEEDBACK_EVENTS,
  STUDIO_FEEDBACK_RATING_LABELS,
  STUDIO_ITEM_MADE_EVENT,
  canSendStudioFeedback,
  isStudioFeedbackPath,
  pickDueTool,
  studioFeedbackQuestion,
} from '../lib/studioFeedbackCore'
import { isAsked, markAsked, readPending } from '../lib/studioFeedbackStore'
import { hasSentStudioFeedback, sendStudioFeedback } from '../services/studioFeedbackService'
import './studioFeedbackPrompt.css'

export const STUDIO_FEEDBACK_TICK_MS = 2000
const THANKS_CLOSE_MS = 2500
const RATING_FACES = ['😞', '🙁', '😐', '🙂', '😄']

function tabVisible() {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

function modalOpen() {
  if (typeof document === 'undefined') return false
  return document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]') != null
}

export default function StudioFeedbackPrompt() {
  const { currentUser, isTeacher, isAdmin } = useAuth()
  const { pathname } = useLocation()
  const consentAnswered = useConsentAnswered()
  const uid = currentUser?.uid || null
  const eligibleUser = Boolean(uid && isTeacher && !isAdmin)

  const [tool, setTool] = useState(null)
  const [rating, setRating] = useState(null)
  const [comment, setComment] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const arrivedAtRef = useRef(null)
  const checkingRef = useRef(false)
  const shownThisVisitRef = useRef(false)
  const pathRef = useRef(pathname)
  useEffect(() => { pathRef.current = pathname }, [pathname])

  // Count, and open the card when an item's minute is up. One card per visit.
  useEffect(() => {
    if (!eligibleUser || !consentAnswered) return undefined
    let cancelled = false

    const check = async () => {
      if (cancelled || shownThisVisitRef.current || checkingRef.current) return
      if (!isStudioFeedbackPath(pathRef.current) || !tabVisible()) {
        arrivedAtRef.current = null
        return
      }
      const now = Date.now()
      if (arrivedAtRef.current == null) arrivedAtRef.current = now
      if (modalOpen()) return
      const due = pickDueTool({
        pending: readPending(uid, now),
        isAsked: (t) => isAsked(uid, t),
        nowMs: now,
        arrivedAtMs: arrivedAtRef.current,
      })
      if (!due) return
      checkingRef.current = true
      try {
        const already = await hasSentStudioFeedback(due, uid)
        // Shown once means asked: even a closed card is never shown again.
        markAsked(uid, due)
        if (cancelled || already) return
        // eslint-disable-next-line require-atomic-updates -- checkingRef guards this section; only one check runs at a time
        shownThisVisitRef.current = true
        capture(STUDIO_FEEDBACK_EVENTS.shown, { tool: due })
        setRating(null)
        setComment('')
        setError('')
        setSent(false)
        setTool(due)
      } finally {
        // eslint-disable-next-line require-atomic-updates -- unconditional release of the in-flight guard
        checkingRef.current = false
      }
    }

    const timer = setInterval(check, STUDIO_FEEDBACK_TICK_MS)
    const onMade = () => { check() }
    window.addEventListener(STUDIO_ITEM_MADE_EVENT, onMade)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener(STUDIO_ITEM_MADE_EVENT, onMade)
    }
  }, [eligibleUser, consentAnswered, uid])

  const close = useCallback(() => {
    if (tool && !sent) capture(STUDIO_FEEDBACK_EVENTS.dismissed, { tool })
    setTool(null)
  }, [tool, sent])

  useEffect(() => {
    if (!tool) return undefined
    const onKey = (e) => { if (e.key === 'Escape' && !sending) close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [tool, sending, close])

  useEffect(() => {
    if (!sent) return undefined
    const t = setTimeout(() => setTool(null), THANKS_CLOSE_MS)
    return () => clearTimeout(t)
  }, [sent])

  const send = useCallback(async () => {
    if (!tool || sending || !canSendStudioFeedback({ rating, comment })) return
    setSending(true)
    setError('')
    try {
      await sendStudioFeedback({
        uid, tool, rating, comment, context: pathRef.current,
      })
      capture(STUDIO_FEEDBACK_EVENTS.submitted, { tool, rating: rating || null })
      setSent(true)
    } catch {
      setError('We could not send that. Check your connection and try again.')
    } finally {
      setSending(false)
    }
  }, [tool, sending, rating, comment, uid])

  if (!tool) return null

  return (
    <div
      className="zsf-card"
      role="dialog"
      aria-labelledby="zsf-title"
      data-testid="studio-feedback-prompt"
    >
      {sent ? (
        <p id="zsf-title" className="zsf-thanks" role="status">
          Thank you! This helps us improve the studio.
        </p>
      ) : (
        <>
          <div className="zsf-head">
            <p id="zsf-title" className="zsf-title">{studioFeedbackQuestion(tool)}</p>
            <button type="button" className="zsf-x" aria-label="Close" onClick={close}>×</button>
          </div>
          <div className="zsf-rating" role="radiogroup" aria-label={studioFeedbackQuestion(tool)}>
            {RATING_FACES.map((face, idx) => {
              const value = idx + 1
              const on = rating === value
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={STUDIO_FEEDBACK_RATING_LABELS[idx]}
                  title={STUDIO_FEEDBACK_RATING_LABELS[idx]}
                  className={`zsf-face${on ? ' is-on' : ''}`}
                  onClick={() => setRating(value)}
                >
                  <span aria-hidden="true">{face}</span>
                </button>
              )
            })}
          </div>
          {rating != null && (
            <>
              <textarea
                className="zsf-text"
                rows={2}
                maxLength={STUDIO_FEEDBACK_COMMENT_MAX}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Anything we should improve? (optional)"
                aria-label="Anything we should improve? (optional)"
              />
              {error ? <p className="zsf-error" role="alert">{error}</p> : null}
              <div className="zsf-actions">
                <button type="button" className="zsf-later" onClick={close}>Not now</button>
                <button type="button" className="zsf-send" disabled={sending} onClick={send}>
                  {sending ? 'Sending…' : 'Send'}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
