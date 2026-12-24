/**
 * "Report a mistake" — a small button on a quiz question and the sheet it
 * opens. The learner picks what is wrong, can add a short note, and sends.
 * Reports land on /admin/question-reports beside the question.
 *
 * Renders NOTHING without a signed-in uid or a question it can point at, so a
 * guest, a preview or a spec that passes neither sees the screen unchanged.
 *
 * The Firestore service is imported only when the learner presses Send: the
 * button costs a quiz screen a few hundred bytes, and specs that render a
 * runner never load firebase through it.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  questionPathFor,
} from '../../../shared/utils/questionReportCore'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { questionSnapshot } from '../lib/questionSnapshot'
import '../questionReports.css'

// Questions this learner reported in this visit, so moving back to one still
// shows "Reported". The server refuses a second report either way.
const reportedThisVisit = new Set()

const MESSAGES = {
  already: 'You already reported this question. Thank you!',
  limit: "You've sent a lot of reports today. Please try again tomorrow.",
  failed: "That didn't send. Check your connection and try again.",
}

function ReportIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5" />
      <path d="M12 16.5h.01" />
    </svg>
  )
}

export default function ReportMistakeButton({
  uid,
  surface,
  quizId,
  question,
  questionNumber,
  chosenIndex = null,
  context = '',
  bank = false,
  className = '',
  // A caller whose question is not a quiz or bank document (a game) passes
  // the path it is filed under, and may name the button in its own words.
  path = '',
  label = 'Report',
}) {
  const questionPath = useMemo(
    () => path || questionPathFor({ quizId, question, bank }),
    [path, quizId, question, bank],
  )
  const [open, setOpen] = useState(false)
  useBackClosesPopup(open)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [phase, setPhase] = useState('idle') // idle | sending | already | limit | failed
  const [reported, setReported] = useState(() => reportedThisVisit.has(questionPath))
  const [thanks, setThanks] = useState(false)
  const titleId = useId()
  const noteId = useId()
  const sheetRef = useRef(null)
  const triggerRef = useRef(null)

  // The question on screen now, for a send that lands after it has changed.
  const shownPathRef = useRef(questionPath)
  useEffect(() => { shownPathRef.current = questionPath }, [questionPath])

  // A runner reuses one button across questions: follow the question, and
  // never carry a cancelled reason or note onto the next one.
  useEffect(() => {
    setReported(reportedThisVisit.has(questionPath))
    setThanks(false)
    setReason('')
    setNote('')
    setPhase('idle')
  }, [questionPath])

  useEffect(() => {
    if (!thanks) return undefined
    const t = setTimeout(() => setThanks(false), 3500)
    return () => clearTimeout(t)
  }, [thanks])

  useEffect(() => {
    if (!open) return
    const first = sheetRef.current?.querySelector('[role="radio"]')
    first?.focus()
  }, [open])

  if (!uid || !questionPath) return null

  function close() {
    setOpen(false)
    setPhase('idle')
    triggerRef.current?.focus()
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'Tab') return
    // Keep focus inside the sheet.
    const nodes = sheetRef.current?.querySelectorAll('button:not([disabled]), textarea')
    if (!nodes || nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  async function send() {
    if (!reason || phase === 'sending') return
    setPhase('sending')
    const { questionText, options } = questionSnapshot(question)
    let result = 'failed'
    try {
      const service = await import('../../../services/questionReports')
      result = await service.submitQuestionReport({
        uid,
        surface,
        questionPath,
        reason,
        note,
        questionNumber,
        questionText,
        options,
        chosenIndex,
        context,
      })
    } catch {
      result = 'failed'
    }
    if (result === 'sent' || result === 'already') {
      reportedThisVisit.add(questionPath)
    }
    if (shownPathRef.current !== questionPath) return
    if (result === 'sent' || result === 'already') setReported(true)
    if (result === 'sent') {
      setOpen(false)
      setPhase('idle')
      setReason('')
      setNote('')
      setThanks(true)
      triggerRef.current?.focus()
      return
    }
    setPhase(result)
  }

  return (
    <span className={`qr-wrap ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        className="qr-trigger"
        onClick={() => { if (!reported) setOpen(true) }}
        disabled={reported}
        aria-haspopup="dialog"
        aria-label={reported ? 'You reported this question' : 'Report a mistake in this question'}
        title={reported ? 'Reported' : 'Report a mistake'}
      >
        <ReportIcon />
        <span>{reported ? 'Reported' : label}</span>
      </button>
      <span className="qr-sr" aria-live="polite">
        {thanks ? 'Thanks! We will check this question.' : ''}
      </span>
      {thanks && (
        <span className="qr-toast" aria-hidden="true">Thanks! We&apos;ll check this question.</span>
      )}

      {open && createPortal(
        <div className="qr-layer">
          <div className="qr-scrim" onClick={close} aria-hidden="true" />
          <div
            ref={sheetRef}
            className="qr-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onKeyDown={onKeyDown}
          >
            <div className="qr-grip" aria-hidden="true" />
            <h2 id={titleId} className="qr-title">What&apos;s wrong with this question?</h2>
            <p className="qr-sub">
              {questionNumber ? `Question ${questionNumber}. ` : ''}We&apos;ll check it and fix it.
            </p>

            <div className="qr-chips" role="radiogroup" aria-label="What is wrong">
              {REPORT_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={reason === r}
                  className={`qr-chip ${reason === r ? 'is-on' : ''}`}
                  onClick={() => setReason(r)}
                >
                  {REPORT_REASON_LABELS[r]}
                </button>
              ))}
            </div>

            <label htmlFor={noteId} className="qr-label">Tell us more (optional)</label>
            <textarea
              id={noteId}
              className="qr-note"
              rows={3}
              maxLength={REPORT_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: the answer should be B"
            />
            <div className="qr-count" aria-hidden="true">{note.length}/{REPORT_NOTE_MAX}</div>

            {MESSAGES[phase] && <p className="qr-msg" role="alert">{MESSAGES[phase]}</p>}

            <div className="qr-actions">
              <button type="button" className="qr-btn qr-btn--ghost" onClick={close}>
                {phase === 'already' || phase === 'limit' ? 'Close' : 'Cancel'}
              </button>
              {phase !== 'already' && phase !== 'limit' && (
                <button
                  type="button"
                  className="qr-btn qr-btn--send"
                  onClick={send}
                  disabled={!reason || phase === 'sending'}
                >
                  {phase === 'sending' ? 'Sending…' : 'Send report'}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </span>
  )
}
