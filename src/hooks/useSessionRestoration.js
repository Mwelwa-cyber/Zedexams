import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * useSessionRestoration — derives the session-restoration STAGE from the real
 * auth/profile flow and owns the timeout + offline + retry mechanics for
 * <SessionRestorationScreen>. Deliberately UI-free so it unit-tests cleanly and
 * so the screen stays purely presentational.
 *
 * Stage is derived from real signals — never a timer alone:
 *   - no user yet .................... 'restoring-auth'  (Firebase restoring session)
 *   - user resolved, profile pending . 'loading-profile' (auth done; fetching profile)
 *   - user + profile both present .... 'loading-dashboard' (about to reveal the app)
 *   - a profile read failed .......... 'error'
 *   - still working past the window .. 'timeout', or 'offline' if the browser
 *                                      reports itself offline by then
 *
 * Offline is NOT terminal on its own (2026-12-20). A signed-in device that
 * reloads without a connection usually still has everything it needs saved:
 * Firebase restores the session from IndexedDB and Firestore answers the
 * profile from its local cache, so the page can open from saved work. Showing
 * the "You are offline" card the instant `navigator.onLine` was false blocked
 * that page for no reason (the operator's report: the card sat over a page
 * that opened fine a moment later). Offline now only shortens the window, to
 * `offlineTimeoutMs`, and the card appears when that runs out with nothing
 * loaded, which means nothing is saved on this device to open.
 *
 * The window depends on the stage. Restoring the session ('restoring-auth') is
 * Firebase re-verifying the stored session over the network, App Check token
 * first, and that legitimately runs past ten seconds on a slow link — the auth
 * watchdog itself gives a device that holds a session 30 s, and a sign-in waits
 * up to 12 s for its device-check token. Showing "This is taking longer than
 * expected" with a Return-to-sign-in button at 10 s there told teachers
 * something was wrong while it was simply working, and invited them to sign
 * out of a session that was about to open. So that stage gets `authTimeoutMs`
 * (20 s); every other stage keeps `timeoutMs` (10 s). Before either, `slow`
 * turns on after `slowAfterMs` so the screen can say, calmly, that it is still
 * working.
 *
 * We never advance to 'loading-profile' before a valid user exists, nor to
 * 'loading-dashboard' before the profile has resolved.
 *
 * @param {object}   p
 * @param {object?}  p.currentUser   Firebase user, or null while unresolved/signed-out.
 * @param {object?}  p.userProfile   Firestore profile, or null while pending.
 * @param {string?}  p.profileIssue  'missing' | 'unreadable' | null.
 * @param {Function} p.retry         async () => void — re-runs restoration. In-flight-guarded here.
 * @param {number}  [p.timeoutMs=10000]     Recovery-card window for the profile/dashboard stages.
 * @param {number}  [p.authTimeoutMs=20000] Recovery-card window while the session itself is restoring.
 * @param {number}  [p.offlineTimeoutMs=5000] Recovery-card window while the browser reports offline.
 * @param {number}  [p.slowAfterMs=6000]    When `slow` turns on (a still-working note, no buttons).
 * @param {string?} [p.forcedStage]  Override the derived working-stage (e.g. 'loading-dashboard').
 */
export function useSessionRestoration({
  currentUser,
  userProfile,
  profileIssue = null,
  retry,
  timeoutMs = 10_000,
  authTimeoutMs = 20_000,
  offlineTimeoutMs = 5_000,
  slowAfterMs = 6_000,
  forcedStage = null,
}) {
  const initialOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false
  const [isOffline, setIsOffline] = useState(!initialOnline)
  const [timedOut, setTimedOut] = useState(false)
  const [slow, setSlow] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [error, setError] = useState(null)

  // Guards against double-fires: a retry already in flight, and state writes
  // after unmount (a slow retry resolving into a torn-down component).
  const retryInFlightRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  // Derive the "working" stage from real auth signals.
  let workingStage
  if (currentUser && userProfile) workingStage = 'loading-dashboard'
  else if (currentUser) workingStage = 'loading-profile'
  else workingStage = 'restoring-auth'
  if (forcedStage) workingStage = forcedStage
  const onlineWindowMs = workingStage === 'restoring-auth' ? authTimeoutMs : timeoutMs
  // Offline: nothing over the network will arrive, so only saved data can
  // open the page, and that answers quickly. Wait a short while for it.
  const windowMs = isOffline ? Math.min(offlineTimeoutMs, onlineWindowMs) : onlineWindowMs

  // Terminal precedence: profile error > ran out of time (offline or timeout)
  // > working stage. Offline alone keeps working, so saved data can open.
  let stage
  if (profileIssue) stage = 'error'
  else if (timedOut) stage = isOffline ? 'offline' : 'timeout'
  else stage = workingStage

  // ── Timeout watchdog ──────────────────────────────────────────────────
  // Arm only while genuinely still working (not once we're already terminal),
  // and re-arm whenever the working stage advances so real progress resets it.
  // Going offline re-arms it with the shorter offline window.
  useEffect(() => {
    if (profileIssue) return undefined
    setTimedOut(false)
    setSlow(false)
    const slowTimer = setTimeout(() => {
      if (mountedRef.current) setSlow(true)
    }, Math.min(slowAfterMs, windowMs))
    const t = setTimeout(() => {
      if (mountedRef.current) setTimedOut(true)
    }, windowMs)
    return () => { clearTimeout(slowTimer); clearTimeout(t) }
  }, [workingStage, isOffline, profileIssue, windowMs, slowAfterMs])

  // ── Retry ─────────────────────────────────────────────────────────────
  const runRetry = useCallback(async ({ auto = false } = {}) => {
    // Prevent multiple simultaneous retry requests.
    if (retryInFlightRef.current) return
    // Never hammer Firebase while the browser reports itself offline; an
    // auto-retry on the `online` event is the intended exception.
    if (!auto && typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true)
      return
    }
    retryInFlightRef.current = true
    if (mountedRef.current) {
      setRetrying(true)
      setError(null)
      setTimedOut(false) // reset the timeout so the watchdog re-arms
    }
    try {
      await retry?.()
    } catch (e) {
      if (mountedRef.current) setError(e?.code || e?.message || 'retry-failed')
      // A dev-only breadcrumb; never logs tokens/PII (retry throws are auth codes).
      if (import.meta.env.DEV) console.warn('[session-restoration] retry failed:', e)
    } finally {
      // Safe despite the await: the guard sets this true synchronously at entry,
      // so any concurrent call already bailed before reaching here.
      // eslint-disable-next-line require-atomic-updates
      retryInFlightRef.current = false
      if (mountedRef.current) setRetrying(false)
    }
  }, [retry])

  const onRetry = useCallback(() => { void runRetry({ auto: false }) }, [runRetry])

  // ── Online / offline listeners ────────────────────────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onOffline = () => { if (mountedRef.current) setIsOffline(true) }
    const onOnline = () => {
      if (!mountedRef.current) return
      setIsOffline(false)
      // Connection restored: retry exactly once (guarded), rather than an
      // endless auto-retry loop. Clearing timedOut lets the watchdog re-arm.
      setTimedOut(false)
      void runRetry({ auto: true })
    }
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [runRetry])

  return { stage, error, retrying, isOffline, timedOut, slow: slow && stage === workingStage, onRetry }
}
