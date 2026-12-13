import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import './studioGuide.css'

/**
 * StudioGuide — the "How this works" panel a teacher studio opens over its
 * form: a short numbered list of what to do, and up to two ways to see the
 * studio working before filling anything in.
 *
 * Presentation only. The studio decides WHEN it is open (useStudioGuide) and
 * what its actions do; the words for each studio live in that studio's own
 * lib/ file, so adding the guide to a studio is a list of steps, not a new
 * component.
 *
 * Mounted only while open. `aria-modal` plus the Escape handler is also what
 * lets the Android back button close it (shared/utils/backHandlerCore.js).
 *
 * Props:
 *   open      : boolean
 *   onClose   : () => void
 *   title     : string
 *   steps     : Array<{ title: string, text: string }>
 *   primary   : { label, busyLabel?, busy?, note?, onClick } | null
 *   secondary : { label, note?, onClick } | null
 *   error     : string  — why the primary action could not finish
 */
export default function StudioGuide({
  open,
  onClose,
  title = 'How this studio works',
  steps = [],
  primary = null,
  secondary = null,
  error = '',
}) {
  const closeRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    closeRef.current?.focus()
    function onKey(e) {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="studio-guide" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Close guide"
        onClick={onClose}
        className="studio-guide__scrim"
        tabIndex={-1}
      />

      <div className="studio-guide__panel">
        <div className="studio-guide__head">
          <h2 className="studio-guide__title">{title}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="studio-guide__close"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="studio-guide__body">
          <ol className="studio-guide__steps">
            {steps.map((step, i) => (
              <li key={step.title} className="studio-guide__step">
                <span className="studio-guide__num" aria-hidden="true">{i + 1}</span>
                <div>
                  <p className="studio-guide__step-title">{step.title}</p>
                  <p className="studio-guide__step-text">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>

          {(primary || secondary) && (
            <div className="studio-guide__actions">
              {primary && (
                <>
                  <button
                    type="button"
                    onClick={primary.onClick}
                    disabled={Boolean(primary.busy)}
                    className="studio-guide__btn studio-guide__btn--primary"
                  >
                    {primary.busy ? (primary.busyLabel || primary.label) : primary.label}
                  </button>
                  {primary.note && <p className="studio-guide__note">{primary.note}</p>}
                </>
              )}
              {error && <p className="studio-guide__error" role="alert">{error}</p>}
              {secondary && (
                <>
                  <button type="button" onClick={secondary.onClick} className="studio-guide__btn">
                    {secondary.label}
                  </button>
                  {secondary.note && <p className="studio-guide__note">{secondary.note}</p>}
                </>
              )}
            </div>
          )}

          <button type="button" onClick={onClose} className="studio-guide__done">
            Got it
          </button>
        </div>
      </div>
    </div>
  )
}
