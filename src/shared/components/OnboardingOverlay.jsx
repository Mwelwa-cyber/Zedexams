/**
 * OnboardingOverlay
 *
 * Generic first-session tour: full-bleed modal with a step-dot
 * indicator and Skip / Next buttons. The default config matches the
 * original learner tour (welcome, quizzes, theme, badges) so the
 * existing `<OnboardingOverlay />` mount on GradeHub keeps working
 * untouched.
 *
 * Audit A8 PR 2 — props are now configurable so the same component
 * can drive a teacher tour, an admin tour, etc. without forking:
 *
 *   <OnboardingOverlay
 *     steps={TEACHER_STEPS}
 *     storageKey="zedexams:teacher-onboarded"
 *   />
 *
 * It is a real dialog: Escape closes it (so the Android back button does too,
 * see backHandlerCore), focus moves into it and stays there, and it opens only
 * as the page opens — never on top of another dialog. `tone="learner"` draws
 * it in the learner colours (OnboardingOverlay.css) for pages inside `.lhx`.
 *
 * Persistence:
 *   - Each variant uses its own localStorage key so a learner who
 *     also has a teacher account doesn't suppress the teacher tour
 *     (and vice versa).
 *   - Dismiss = "set the key" → tour never shows again on that
 *     device. Server-side persistence isn't needed for first-session
 *     UX; the friction point is the first 30 seconds, not month-3.
 */

import { useState, useEffect, useId, useRef } from 'react'
import Button from './Button'
import useFocusTrap from '../../hooks/useFocusTrap'
import './OnboardingOverlay.css'

// Default learner tour — same shape and copy as the original.
const DEFAULT_LEARNER_STEPS = [
  {
    id: 'welcome',
    title: 'Welcome to ZedExams! 🎓',
    body: 'This is your learning hub. Select your grade to see your subjects and start practising.',
    icon: '👋',
  },
  {
    id: 'quizzes',
    title: 'Take Quizzes',
    body: 'Hit "Start Quiz" to test your knowledge with CBC-aligned practice questions.',
    icon: '✏️',
  },
  {
    id: 'theme',
    title: 'Change Your Theme',
    body: 'Click the colour swatch in the top bar to switch between 5 beautiful themes.',
    icon: '🎨',
  },
  {
    id: 'badges',
    title: 'Earn Badges',
    body: 'Complete quizzes to unlock achievement badges and track your learning journey.',
    icon: '🏆',
  },
]

const DEFAULT_STORAGE_KEY = 'examprep:onboarded'

export default function OnboardingOverlay({
  steps = DEFAULT_LEARNER_STEPS,
  storageKey = DEFAULT_STORAGE_KEY,
  finishLabel = "Let's go! 🚀",
  skipLabel = 'Skip tour',
  tone = 'default',
} = {}) {
  const [step, setStep] = useState(0)
  const [visible, setVisible] = useState(false)
  const panelRef = useRef(null)
  const nextRef = useRef(null)
  const titleId = useId()
  const bodyId = useId()

  useEffect(() => {
    try {
      if (localStorage.getItem(storageKey)) return
      // Another dialog is already open: leave the tour for the next visit.
      if (document.querySelector('[aria-modal="true"]')) return
      setVisible(true)
    } catch { /* localStorage unavailable — keep tour suppressed */ }
  }, [storageKey])

  function dismiss() {
    try { localStorage.setItem(storageKey, 'true') } catch { /* ignore */ }
    setVisible(false)
  }

  function next() {
    if (step < steps.length - 1) setStep((s) => s + 1)
    else dismiss()
  }

  const open = visible && Boolean(steps?.length)
  useFocusTrap(panelRef, { active: open, onEscape: dismiss, initialFocusRef: nextRef })

  if (!open) return null

  const current = steps[step]
  const last = step >= steps.length - 1
  const nextLabel = last ? finishLabel : 'Next →'
  const dialogProps = {
    ref: panelRef,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
    'aria-describedby': bodyId,
    tabIndex: -1,
  }

  if (tone === 'learner') {
    return (
      <div className="lhx-tour">
        <div {...dialogProps} className="lhx-tour-card">
          <div className="lhx-tour-icon" aria-hidden="true">{current.icon}</div>
          <h2 id={titleId} className="lhx-tour-title">{current.title}</h2>
          <p id={bodyId} className="lhx-tour-body">{current.body}</p>
          <div className="lhx-tour-actions">
            {!last && (
              <button type="button" className="lhx-tour-btn" onClick={dismiss}>{skipLabel}</button>
            )}
            <button ref={nextRef} type="button" className="lhx-tour-btn is-main" onClick={next}>{nextLabel}</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div {...dialogProps} className="theme-card rounded-3xl shadow-2xl border theme-border w-full max-w-sm p-6 animate-slide-up">
        {/* Step indicator dots — theme accent for current, subtle bg for the rest */}
        <div className="flex justify-center gap-1.5 mb-4" aria-hidden="true">
          {steps.map((_, i) => (
            <span
              key={i}
              className={`rounded-full transition-all duration-base ease-out ${i === step ? 'w-5 h-2 theme-accent-fill' : 'w-2 h-2 theme-bg-subtle'}`}
            />
          ))}
        </div>

        <div className="text-5xl text-center mb-3" aria-hidden="true">{current.icon}</div>

        <h2 id={titleId} className="text-display-md theme-text text-center mb-2">{current.title}</h2>
        <p id={bodyId} className="theme-text-muted text-body-sm text-center mb-6">{current.body}</p>

        <div className="flex gap-3">
          <Button variant="secondary" size="md" fullWidth onClick={dismiss} className="flex-1">
            {skipLabel}
          </Button>
          <Button ref={nextRef} variant="primary" size="md" fullWidth onClick={next} className="flex-1">
            {nextLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
