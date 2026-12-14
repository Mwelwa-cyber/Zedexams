/**
 * SurveySheet — how an in-app survey looks: the sheet with its questions,
 * Send and "Not now", and the thank-you that follows. It holds no rules about
 * WHEN a survey shows and never saves anything itself.
 *
 * Two places draw it:
 *   • SurveyPrompt — the real pop-up for learners and teachers, which saves
 *     answers through onSend.
 *   • Admin › Inbox › Surveys — a Preview, so the owner can see a survey as
 *     learners will (admins never get the real pop-up). `preview` adds a line
 *     saying nothing is saved, and the admin page's onSend saves nothing.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { SURVEY_RATING_LABELS, SURVEY_TEXT_MAX, cleanQuestions } from '../../shared/utils/surveyCore'
import './surveyPrompt.css'

const RATING_FACES = ['😞', '🙁', '😐', '🙂', '😄']

export default function SurveySheet({
  survey,
  answers,
  onAnswer,
  canSend,
  sending = false,
  error = '',
  sent = false,
  onSend,
  onClose,
  preview = false,
}) {
  const sheetRef = useRef(null)
  const firstRef = useRef(null)

  useLayoutEffect(() => {
    firstRef.current?.focus()
  }, [sent])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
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
  }, [onClose])

  const questions = cleanQuestions(survey?.questions)

  return (
    <>
      <div className="zsv-backdrop" aria-hidden="true" onClick={onClose} />
      <div
        className="zsv-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="zsv-title"
        ref={sheetRef}
        data-testid={preview ? 'survey-preview' : 'survey-prompt'}
      >
        {preview ? (
          <p className="zsv-preview-note">Preview. This is how learners and teachers see it. Nothing you tap here is saved.</p>
        ) : null}
        {sent ? (
          <div className="zsv-thanks">
            <p className="zsv-thanks-mark" aria-hidden="true">🎉</p>
            <h2 id="zsv-title" className="zsv-title">Thank you!</h2>
            <p className="zsv-intro">Your answers help us make ZedExams better.</p>
            <button type="button" className="zsv-primary" ref={firstRef} onClick={onClose}>Close</button>
          </div>
        ) : (
          <>
            <div className="zsv-head">
              <h2 id="zsv-title" className="zsv-title">{survey?.title || 'Quick question'}</h2>
              <button type="button" className="zsv-x" aria-label="Close" onClick={onClose}>×</button>
            </div>
            {survey?.intro ? <p className="zsv-intro">{survey.intro}</p> : null}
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
                            onClick={() => onAnswer(q.id, value)}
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
                            onClick={() => onAnswer(q.id, opt)}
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
                        onChange={(e) => onAnswer(q.id, e.target.value)}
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
              <button type="button" className="zsv-primary" disabled={!canSend} onClick={onSend}>
                {sending ? 'Sending…' : 'Send'}
              </button>
              <button type="button" className="zsv-later" onClick={onClose}>Not now</button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
