import { ChevronLeft, ChevronRight, Sparkles, LogOut } from 'lucide-react'
import { WIZARD_STEPS, REVIEW_STEP } from './wizardSteps'
import useHideOnScroll from '../../../../hooks/useHideOnScroll'

/**
 * StickyWizardNav — the wizard's action buttons, shared by all three steps.
 *
 * From 768px up it is a bar that is `position: sticky` inside the wizard's own
 * column, never `fixed` against the window — see `.lpw-nav` in lessonStudio.css
 * for why (short version: a fixed bar covered the teacher sidebar's logout
 * row, and the hand-reserved body padding that kept it off the form kept going
 * stale).
 *
 *   Step 1:        [ Save and exit ]  (progress)  [ Next: Topic → ]
 *   Step 2:        [ ← Back ]         (progress)  [ Next: Check → ]
 *   Edit detour:   [ ← Back ]         (progress)  [ Back to Check ]
 *   Final step:    [ ← Back ]         (progress)  [ Generate lesson plan ]
 *
 * On a phone the site's own bottom dock (Home, Register, Library, …) keeps
 * that spot, so the same buttons sit IN the page at the end of the form
 * instead: the main action full width, then Back and Save and exit side by
 * side underneath. It is one set of buttons either way — the CSS only changes
 * where they sit — and "Save and exit" is offered on every step there because
 * a phone has no room for it beside the step title.
 *
 * (progress) is the centre block: a "Step {n} of 3: {title}" caption above a
 * slim 5px bar filled to n/3. Phones hide it; the stepper above the form
 * already says where the teacher is.
 *
 * The Generate action exists ONLY here on the final step — earlier steps never
 * show a disabled Generate button. When Next is blocked, the reason renders
 * right above the buttons (aria-live so screen readers hear it).
 *
 * Props:
 *   currentStep    : number
 *   stepError      : string|null — why Next/Generate is blocked (after an attempt)
 *   nextDisabledReason : string|null — passive hint under a disabled Next
 *   canProceed     : boolean — active step currently valid
 *   returnToReview : boolean — arrived here via the Check step's Edit link
 *   isGenerating   : boolean
 *   generateLabel  : string
 *   onBack, onNext, onGenerate, onSaveExit, onBackToReview : () => void
 */
export function StickyWizardNav({
  currentStep,
  stepError = null,
  nextDisabledReason = null,
  canProceed = false,
  returnToReview = false,
  isGenerating = false,
  generateLabel = 'Generate lesson plan',
  onBack,
  onNext,
  onGenerate,
  onSaveExit,
  onBackToReview,
}) {
  const isFirst = currentStep === 0
  const isReview = currentStep === REVIEW_STEP
  const nextTitle = WIZARD_STEPS[currentStep + 1]?.short ?? ''
  const stepTitle = WIZARD_STEPS[currentStep]?.title ?? ''
  const progressPct = ((currentStep + 1) / WIZARD_STEPS.length) * 100
  const hint = stepError || (!canProceed ? nextDisabledReason : null)

  // Floating-bar behaviour: the bar shrinks to a compact strip while the
  // teacher scrolls DOWN through the form (getting out of the way) and grows
  // back to full size when they scroll UP or reach the top — mirroring the
  // app chrome's LinkedIn-style auto-hide, but shrinking instead of hiding so
  // the Save / Next actions are never out of reach. A visible validation hint
  // pins the bar open (never shrink while telling the teacher what to fix).
  const scrolledDown = useHideOnScroll()
  const compact = scrolledDown && !hint

  return (
    <div className={`lpw-nav${compact ? ' lpw-nav--compact' : ''}`}>
      {/* Same cap as the wizard's `.lpw-steps`, so the buttons line up with the
          fields above them while the bar itself spans the content column. */}
      <div className="mx-auto w-full max-w-3xl">
        {hint && (
          <p
            className="mb-1.5 text-center text-[12px] font-semibold leading-snug text-[#b45309]"
            aria-live="polite"
            id="lpw-nav-hint"
          >
            {hint}
          </p>
        )}
        <div className="lpw-nav-row">
          <div className="lpw-nav-back">
            {!isFirst && (
              <button
                type="button"
                onClick={onBack}
                className="lps-btn-ghost min-h-[48px] flex-none px-4 text-[13px] md:min-w-[130px]"
              >
                <ChevronLeft size={18} aria-hidden="true" />
                Back
              </button>
            )}
            {/* Always in the markup; from 768px up it only SHOWS on the first
                step (where it takes Back's place) — see `.lpw-nav-save--phone`. */}
            <button
              type="button"
              onClick={onSaveExit}
              className={`lps-btn-ghost min-h-[48px] flex-none px-4 text-[13px] md:min-w-[150px]${isFirst ? '' : ' lpw-nav-save--phone'}`}
            >
              <LogOut size={18} aria-hidden="true" className="rotate-180" />
              Save and exit
            </button>
          </div>

          {/* Centre progress block — caption + slim filled bar. */}
          <div className="lpw-nav-progress min-w-0 flex-1">
            <p className="truncate text-center text-[11px] font-bold leading-tight text-ink-muted">
              Step {currentStep + 1} of {WIZARD_STEPS.length}: {stepTitle}
            </p>
            <div className="lpw-nav-track" aria-hidden="true">
              <div className="lpw-nav-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {isReview ? (
            <button
              type="button"
              onClick={onGenerate}
              disabled={isGenerating}
              aria-describedby={hint ? 'lpw-nav-hint' : undefined}
              className="lpw-nav-next lps-btn-primary min-h-[52px] flex-none rounded-2xl px-4 text-[14px] lps-btn-ready"
            >
              {isGenerating ? (
                <span className="inline-flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80" aria-hidden="true" />
                  Generating lesson plan…
                </span>
              ) : (
                <span className="inline-flex items-center justify-center gap-2">
                  <Sparkles size={18} aria-hidden="true" />
                  {generateLabel}
                </span>
              )}
            </button>
          ) : returnToReview && canProceed ? (
            <button
              type="button"
              onClick={onBackToReview}
              className="lpw-nav-next lps-btn-primary min-h-[48px] flex-none px-4 text-[13px]"
            >
              Back to Check
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onNext}
              disabled={!canProceed}
              aria-describedby={hint ? 'lpw-nav-hint' : undefined}
              className="lpw-nav-next lps-btn-primary min-h-[48px] flex-none px-4 text-[13px]"
            >
              Next{nextTitle ? `: ${nextTitle}` : ''}
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
