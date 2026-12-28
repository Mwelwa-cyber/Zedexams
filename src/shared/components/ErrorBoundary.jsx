import { Component, createRef } from 'react'
import { reportClientError } from '../../utils/clientErrorReporting'
import { isChunkLoadError, recoverFromChunkError, handleChunkLoadFailure, CHUNK_GIVE_UP } from '../../utils/swRecovery'
import { holdNothingToLose } from '../../utils/nothingToLose'

// After a Firebase Hosting release, the previous build's hashed JS chunks stop
// resolving on zedexams.com. Any user mid-session who triggers a lazy import
// then sees this boundary's recovery card. Detecting that specific failure and
// recovering turns the bug into a silent refresh to the new build.
//
// Recovery is a ladder (src/utils/swRecovery.js → planChunkRecovery): a plain
// reload first, because the new service worker has usually already taken over
// and serves the new build; only if the failure comes straight back do we evict
// the SW shell (clear Cache Storage + unregister the SW) and reload; after that
// the boundary stops and shows its card, so it can never loop. Purging first
// (the old behaviour) threw away the freshly downloaded update and made the
// next load re-download the whole app — minutes of a frozen site on a slow line.

/**
 * ErrorBoundary — catches render-time exceptions anywhere in the React tree
 * and shows a friendly recovery card instead of a blank white screen.
 *
 * Wrapped around <App /> in main.jsx so a lazy-chunk load failure, a malformed
 * Firestore payload, or any unexpected render throw still leaves the user with
 * a clear way to recover (reload or jump home).
 *
 * Props:
 *   resetKey — when this value changes the boundary drops its error state so
 *              the next render can succeed (handy for a route-keyed reset so
 *              navigating away from a broken page recovers without a full
 *              page reload).
 *              It also marks the boundary as holding a WHOLE page: once that page
 *              has crashed there is nothing on it to lose, so if the crash came
 *              from an old saved copy the new version is looked for and loaded
 *              at once (see leaveOldVersion). Never pass it to a boundary around
 *              part of a page somebody is typing in.
 *   inline   — render a compact recovery card instead of the full-screen one,
 *              so nested boundaries don't blow away the surrounding shell.
 *   fallback — optional ReactNode (or function returning one) rendered in
 *              place of the default recovery card. Lets a feature owner
 *              show a context-aware UI (e.g. the exam runner's "Try again"
 *              card with the exam id baked in) instead of the generic
 *              "Something went wrong" surface. Receives no args when a node;
 *              when a function, called with `({ error, retry })` so the
 *              fallback can wire its own retry button to the boundary's
 *              clear-state handler without hoisting state into the parent.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    // `updating` — the error is a stale chunk from a new release and a reload
    // is on its way, so show a calm "Updating" screen instead of the error
    // card (which used to flash for a moment before the reload).
    this.state = { hasError: false, error: null, reported: false, updating: false }
    // Moves keyboard/screen-reader focus onto the recovery card's primary
    // action the moment it appears (see componentDidUpdate).
    this.primaryActionRef = createRef()
  }

  static getDerivedStateFromError(error) {
    // Decided HERE, not in componentDidCatch: this runs before the first
    // render of the fallback, so a stale-chunk failure never paints the
    // error card at all. componentDidCatch clears it again if the recovery
    // ladder has given up, so the card (and its escape hatches) still shows
    // when reloading can't help.
    return { hasError: true, error, updating: isChunkLoadError(error) }
  }

  componentDidCatch(error, info) {
    // Surface the full stack for devs; kept out of the UI for learners.
    console.error('ErrorBoundary caught:', error, info?.componentStack)

    // Forward to the rate-limited analytics sink. No-op without consent
    // / config; Sentry's React integration captures the same event
    // through its own pathway when DSN is set.
    reportClientError(error, 'error_boundary')

    if (isChunkLoadError(error)) {
      const action = handleChunkLoadFailure()
      if (action === CHUNK_GIVE_UP) this.setState({ updating: false })
    }
    if (this.props.resetKey !== undefined) this.leaveOldVersion()
  }

  // The page has crashed for some other reason. If this is an old copy of the
  // site, the crash may be fixed already: ask for the new version now instead of
  // at the next half-hourly check, and let UpdatePrompt load it without a tap.
  leaveOldVersion() {
    this.releaseHold ??= holdNothingToLose()
    try {
      navigator.serviceWorker?.getRegistration?.()
        .then((registration) => registration?.update())
        .catch(() => {})
    } catch { /* no service worker here */ }
  }

  letGo() {
    this.releaseHold?.()
    this.releaseHold = null
  }

  componentWillUnmount() {
    this.letGo()
  }

  componentDidUpdate(prevProps, prevState) {
    if (!this.state.hasError) this.letGo()
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, updating: false })
      return
    }
    // When the recovery card first appears, move focus to its primary action
    // so keyboard + screen-reader users land on the way out (the role="alert"
    // wrapper announces the message; focus gives them somewhere to go).
    if (this.state.hasError && !this.state.updating && this.props.fallback === undefined
      && (!prevState.hasError || prevState.updating)) {
      this.primaryActionRef.current?.focus?.()
    }
  }

  handleRetry = () => {
    // A stale chunk can't be retried in place: React keeps the failed import,
    // so clearing the state would only throw the same error again. Reload
    // (with the service-worker eviction) instead.
    if (isChunkLoadError(this.state.error)) {
      this.handleReload()
      return
    }
    this.setState({ hasError: false, error: null, updating: false })
  }

  handleReload = () => {
    // If the boundary caught a stale-chunk failure, a plain reload would be
    // re-served the same broken shell by the service worker — so evict the SW
    // shell first, then reload. Otherwise a normal hard reload is enough.
    if (isChunkLoadError(this.state.error)) {
      recoverFromChunkError()
      return
    }
    window.location.reload()
  }

  handleHome = () => {
    window.location.assign('/')
  }

  handleSupport = () => {
    const subject = encodeURIComponent('I hit a problem on ZedExams')
    window.location.href = `mailto:support@zedexams.com?subject=${subject}`
  }

  handleReport = () => {
    // Re-forward the caught error to the admin sink on explicit request and
    // acknowledge so the learner knows it went somewhere. `force` bypasses the
    // dedup + per-session cap so this deliberate report is never silently
    // dropped — componentDidCatch already auto-reported the SAME error, which
    // would otherwise dedup this one away while we still show "Thanks".
    reportClientError(this.state.error, 'error_boundary_user_report', { force: true })
    this.setState({ reported: true })
  }

  render() {
    if (!this.state.hasError) return this.props.children

    // Feature-specific fallback wins over the generic recovery card so a
    // caller (e.g. the exam runner) can show an exam-aware retry card
    // without losing the boundary's catch-and-reset machinery.
    if (this.props.fallback !== undefined) {
      return typeof this.props.fallback === 'function'
        ? this.props.fallback({ error: this.state.error, retry: this.handleRetry })
        : this.props.fallback
    }

    const message = this.state.error?.message || 'An unexpected error occurred.'
    const inline = !!this.props.inline

    // A new release replaced the files this open page was loading, and the
    // reload that fixes it is already under way. Say so calmly rather than
    // flashing "Something went wrong" at a teacher whose studio will open
    // a second later. Neutral theme classes only, so it reads in every theme.
    if (this.state.updating) {
      return (
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className={inline
            ? 'w-full flex items-center justify-center py-16 px-4'
            : 'min-h-screen theme-bg flex items-center justify-center p-4'}
        >
          <p className="theme-text-muted font-bold text-sm text-center">
            Loading the latest version of ZedExams…
          </p>
        </div>
      )
    }

    // Audit A1.2 — when the browser reports it's offline, the failure was
    // almost certainly a network drop (Firestore call timed out, lazy
    // chunk couldn't load, etc.). Show a more accurate message so the
    // learner doesn't think the app itself is broken.
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false

    const containerClass = inline
      ? 'w-full flex items-center justify-center py-10 px-4'
      : 'min-h-screen theme-bg flex items-center justify-center p-4'

    return (
      <div className={containerClass}>
        <div
          role="alert"
          aria-live="assertive"
          className="theme-card border theme-border rounded-3xl px-6 py-10 max-w-md w-full text-center shadow-sm"
        >
          <div className="text-5xl mb-3">{isOffline ? '📡' : '😕'}</div>
          <p className="theme-text-muted font-black text-xs uppercase tracking-widest mb-2">
            {isOffline ? "You're offline" : 'Something went wrong'}
          </p>
          <h1 className="theme-text text-2xl font-black leading-tight mb-2">
            {isOffline
              ? "We can't reach the network right now."
              : 'We hit a snag loading this page.'}
          </h1>
          <p className="theme-text-muted text-sm mb-6">
            {isOffline
              ? "Most pages you've already visited still work offline — try going back, or wait for your connection to return."
              : 'Try again — this usually fixes it. If it keeps happening, head back home and try from there.'}
          </p>

          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              ref={this.primaryActionRef}
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center justify-center gap-2 theme-accent-fill theme-on-accent font-black text-sm px-5 py-3 rounded-2xl shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all"
            >
              ↻ Try again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 theme-card border theme-border theme-text font-black text-sm px-5 py-3 rounded-2xl hover:theme-bg-subtle transition-colors"
            >
              Reload page
            </button>
            {!inline && (
              <button
                type="button"
                onClick={this.handleHome}
                className="inline-flex items-center justify-center gap-2 theme-card border theme-border theme-text font-black text-sm px-5 py-3 rounded-2xl hover:theme-bg-subtle transition-colors"
              >
                ← Go home
              </button>
            )}
          </div>

          {/* Quiet escape hatches: reach a human, or flag the problem to us.
              Kept secondary so they never compete with the primary recovery. */}
          {!isOffline && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
              <button
                type="button"
                onClick={this.handleSupport}
                className="theme-text-muted font-bold underline-offset-2 hover:underline"
              >
                Contact support
              </button>
              <button
                type="button"
                onClick={this.handleReport}
                disabled={this.state.reported}
                className="theme-text-muted font-bold underline-offset-2 hover:underline disabled:no-underline disabled:opacity-70"
              >
                {this.state.reported ? '✓ Thanks — reported' : 'Report this problem'}
              </button>
            </div>
          )}

          {import.meta.env.DEV && (
            <details className="mt-6 text-left">
              <summary className="theme-text-muted text-xs font-bold cursor-pointer">
                Developer details
              </summary>
              <pre className="mt-2 text-xs theme-text-muted whitespace-pre-wrap break-words">
                {message}
              </pre>
            </details>
          )}
        </div>
      </div>
    )
  }
}
