import { ArrowPathIcon, ChevronRightIcon } from '@heroicons/react/24/solid'
import './sessionRestorationScreen.css'

/**
 * SessionRestorationScreen — the branded screen shown while the Firebase
 * session + Firestore profile resolve on a cold start / reload of a signed-in
 * page (learner, teacher or admin, via ProtectedRoute).
 *
 * THE LOOK (operator's pick, 2026-12-20, "session design 1"): a calm welcome
 * back card. The real ZedExams logo, "Welcome back", one short line, and an
 * orange line that fills ONCE from left to right and then waits near the end.
 * Nothing spins. It replaced a glowing ring with two arcs turning opposite
 * ways, step-by-step messages ("Loading your teaching profile…", "Preparing
 * your dashboard…"), a "Secure • Private • Encrypted" row and a faint
 * dashboard behind it — five moving or changing things the operator found
 * "kind of too much".
 *
 * When restoration really cannot finish (offline with nothing saved, timeout,
 * error) the same card shows the reason with Try again / Return to sign in.
 *
 * PURELY PRESENTATIONAL. All auth/network state and callbacks come through
 * props (derived by useSessionRestoration); this component holds NO Firebase
 * logic, so it renders in isolation for tests.
 *
 * The filling line is decorative and deliberately carries no number: Firebase
 * auth restoration exposes no real percentage, so we never fabricate one.
 *
 * No token, email, UID, or profile field is ever rendered here.
 */

const WORKING_COPY = { title: 'Welcome back', subtitle: 'Getting your work ready.' }

// Stage → copy. Exported so tests assert against the single source of truth
// rather than duplicating the strings. Every working stage says the same calm
// thing: which internal step is running means nothing to a learner or teacher.
export const STAGE_COPY = {
  'restoring-auth':    WORKING_COPY,
  'loading-profile':   WORKING_COPY,
  'loading-dashboard': WORKING_COPY,
  'complete':          { title: 'Welcome back', subtitle: 'Ready.' },
  'offline':           { title: 'You are offline',                    subtitle: 'Nothing is saved on this device yet. Connect to the internet to open ZedExams.' },
  'timeout':           { title: 'This is taking longer than expected', subtitle: 'Please check your connection or try again.' },
  'error':             { title: 'We could not restore your session',  subtitle: 'Your account is safe. Please try again.' },
}

// Stages that are "still working" vs terminal states that show the reason and
// the recovery actions in place of the filling line.
const TERMINAL_STAGES = new Set(['offline', 'timeout', 'error'])

// Replaces a working stage's subtitle once it has run longer than usual
// (useSessionRestoration's `slow`). A plain reassurance, with no buttons: the
// recovery actions still arrive if the wait really is stuck.
export const SLOW_SUBTITLE = 'Still working. On a slow connection this can take a little longer.'

export default function SessionRestorationScreen({
  stage = 'restoring-auth',
  retrying = false,
  leaving = false,
  slow = false,
  onRetry,
  onReturnToSignIn,
}) {
  const copy = STAGE_COPY[stage] || STAGE_COPY['restoring-auth']
  const isTerminal = TERMINAL_STAGES.has(stage)
  const subtitle = !isTerminal && slow && stage !== 'complete' ? SLOW_SUBTITLE : copy.subtitle

  return (
    <div
      className={'zsr' + (leaving ? ' zsr--leaving' : '')}
      role={isTerminal ? 'alert' : 'status'}
      aria-live={isTerminal ? 'assertive' : 'polite'}
      aria-busy={isTerminal ? undefined : 'true'}
    >
      <div className="zsr__card">
        {/* The real logo (its words are in the picture). A CSS background, so
            only the light or the night variant is downloaded. */}
        <div className="zsr__logo" role="img" aria-label="ZedExams" />

        {/* key forces a re-mount so the copy cross-fades between states. */}
        <div className="zsr__message" key={isTerminal ? stage : 'working'}>
          <p className="zsr__title">{copy.title}</p>
          <p className="zsr__subtitle">{subtitle}</p>
        </div>

        {isTerminal ? (
          <div className="zsr__actions" role="group" aria-label="Session recovery options">
            <button
              type="button"
              className="zsr__btn zsr__btn--primary"
              onClick={onRetry}
              disabled={retrying}
              aria-busy={retrying ? 'true' : undefined}
            >
              {retrying ? (
                'Retrying…'
              ) : (
                <>
                  <ArrowPathIcon aria-hidden="true" />
                  Try again
                </>
              )}
            </button>
            <button
              type="button"
              className="zsr__btn zsr__btn--ghost"
              onClick={onReturnToSignIn}
              disabled={retrying}
            >
              Return to sign in
              <ChevronRightIcon aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="zsr__line" aria-hidden="true">
            <div className="zsr__line-fill" />
          </div>
        )}
      </div>
    </div>
  )
}
