/**
 * src/firebase/appCheckResilient.js
 *
 * Pure, framework-free core for a fail-open App Check token path. Deliberately
 * firebase-free so it unit-tests under plain `node` (see the sibling
 * appCheckResilient.test.js) without dragging the browser SDK into the runner.
 *
 * WHY THIS EXISTS — the sign-in outage of 2026-07-01:
 * Firebase attaches an App Check token to EVERY Auth + Firestore request, even
 * when App Check is only in **Monitoring** mode (the token is collected and
 * logged server-side, never used to reject). The reCAPTCHA provider that
 * mints those tokens (v3 at the time of the outage, now reCAPTCHA Enterprise) can:
 *   • crash — "reCAPTCHA placeholder element must be empty" on a redundant
 *     render (bfcache restore / a second render), or
 *   • hang — "reCAPTCHA Timeout" on a flaky connection to Google's reCAPTCHA.
 * When it does, `getToken()` never resolves, so the Auth / Firestore request
 * that is waiting on the token stalls — surfacing to the user as
 * `auth/network-request-failed` and Firestore "backend didn't respond within
 * 10 seconds". Because it depends only on reCAPTCHA breaking (not on the user's
 * network or on enforcement), it hit MANY users across networks at once.
 *
 * The fix: RACE the real token fetch against a short timeout and NEVER reject.
 * On crash / hang / empty result we yield a short-lived placeholder token so the
 * request proceeds immediately instead of stalling. This is harmless for the
 * Monitoring-only products (Auth / Firestore) — a placeholder token is logged
 * exactly like a missing one. The enforced products simply keep failing while
 * reCAPTCHA is down, which is already what happens today — no regression, and
 * sign-in is never held hostage again. When reCAPTCHA is healthy the real token
 * flows through unchanged.
 *
 * ⚠️ STORAGE IS NO LONGER MONITORING-ONLY (2026-08). App Check enforcement is
 * enabled on Cloud Storage, and an enforced bucket answers a request whose
 * token is absent or unrecognised with
 *   401 {"error":{"code":401,"message":"Firebase App Check token is invalid."}}
 * — so the placeholder below is REJECTED there rather than logged, and because
 * the SDK caches it for the full TTL (APPCHECK_PLACEHOLDER_TTL_MS) a single
 * stall would refuse every upload until it expires. Storage READS are
 * unaffected (a download URL carrying a valid download token serves without App
 * Check being consulted). Storage WRITES must therefore go through the gate in
 * appCheckWriteGate.js — do not spend a placeholder on one.
 */

// How long to wait for a real reCAPTCHA token before proceeding without one.
// Comfortably shorter than Firestore's 10s connection watchdog so the request
// is never the thing that trips it.
export const APPCHECK_TOKEN_TIMEOUT_MS = 5000

// The App Check SDK's own refresh scheduler, which every TTL we hand it has to
// satisfy. After a successful mint it schedules the next one at
//
//   max(0,  min( issuedAt + 0.5 × TTL + 5min ,  expireTime − 5min )  − now )
//
// (@firebase/app-check, the `initTokenRefresher` callback). Both terms are
// built around a FIVE-MINUTE buffer, so a token that does not outlive that
// buffer resolves to a delay of exactly ZERO: the SDK re-enters the provider
// immediately, gets another short token, and schedules zero again.
export const APPCHECK_SDK_REFRESH_BUFFER_MS = 5 * 60_000

// Placeholder lifetime. It must CLEAR the SDK's refresh buffer, and the margin
// by which it clears it IS the retry cadence: the `expireTime − 5min` term is
// the smaller of the two for any TTL under 20 minutes, so the SDK asks for a
// real token again `TTL − 5min` after a placeholder is issued. Six minutes
// therefore buys the one-minute retry this file has always described, and the
// placeholder still expires long before anything could mistake it for
// attestation.
//
// It was 60_000, which is zero by that formula, and the cost was not
// theoretical. Whenever the provider FAILS FAST — Play Integrity unavailable or
// out of quota, reCAPTCHA throwing on render — the placeholder came straight
// back, so the SDK re-entered the provider about 1,300 times a second and never
// stopped. Measured in the Android shell (scripts/test-native-shell-smoke.mjs):
// ~12,000 provider calls in six seconds on a single page load, against 1 with a
// healthy token. On Android every one of those is a JSON round-trip across the
// Capacitor bridge, so the fail-open path built to keep a degraded device
// WORKING was pegging a core and draining the battery of exactly the devices it
// was protecting.
export const APPCHECK_PLACEHOLDER_TTL_MS = 6 * 60_000

// Deliberately not a real token — the Monitoring-only backends log it like a
// missing token; the enforced backends reject it (already the case when
// reCAPTCHA is down). Named so it's obvious in a server log what happened.
export const APPCHECK_PLACEHOLDER_TOKEN = 'appcheck-recaptcha-unavailable'

/** A fresh, short-lived placeholder App Check token. */
export function makePlaceholderToken(now = Date.now) {
  return {
    token: APPCHECK_PLACEHOLDER_TOKEN,
    expireTimeMillis: now() + APPCHECK_PLACEHOLDER_TTL_MS,
  }
}

// ── Attestation health ───────────────────────────────────────────────────────
//
// Every failure below is swallowed by design — resilientGetToken never rejects.
// That is correct for the caller and terrible for observability: a reCAPTCHA
// that fails for 30% of learners looks identical, from every log and dashboard
// we have, to one that never fails at all. Sentry showed ONE reCAPTCHA timeout
// in 90 days while this path was silently issuing placeholders, because a
// swallowed failure is not an error anyone can see.
//
// So each placeholder records WHY, and leaves a timestamp other layers can ask
// about. The state lives here rather than in a sibling module because this is
// the only place that knows a placeholder was issued.

/** Why a placeholder was issued instead of a real token. */
export const PLACEHOLDER_REASONS = Object.freeze({
  TIMEOUT: 'timeout',   // reCAPTCHA did not answer within timeoutMs
  THREW: 'threw',       // the provider crashed
  EMPTY: 'empty',       // it resolved, with no token
})

let lastPlaceholderAt = 0
let lastPlaceholderReason = null
let placeholderCount = 0
// Does this build expect attestation at all, and has it arrived yet?
//
// Two flags rather than one, because "no token yet" and "no token ever" are
// only alarming when a provider was supposed to exist. config.js declares the
// expectation at module load (a reCAPTCHA site key is configured, or this is
// the native build) and reports the outcome when init settles. A build with no
// provider configured is not degraded — it is unattested by design, and on a
// project without enforcement that is a working configuration whose terminal
// auth errors must still be allowed to end a session.
let attestationExpected = false
let attestationArmed = false

/** Reset the recorded state. Tests only. */
export function resetAttestationState() {
  lastPlaceholderAt = 0
  lastPlaceholderReason = null
  placeholderCount = 0
  attestationExpected = false
  attestationArmed = false
}

/**
 * Declare that this build is supposed to attest its requests.
 *
 * Called by config.js at module load — BEFORE App Check init runs — so the
 * window between load and the first token is recognisable. Without it that
 * window reads as healthy, and the 401 an enforced backend returns for an
 * unattested request reads as a dead credential.
 *
 * @param {boolean} expected
 */
export function setAttestationExpected(expected) {
  attestationExpected = Boolean(expected)
}

/**
 * Record whether attestation actually arrived.
 *
 * Called once, by config.js, when App Check init settles: `true` when a
 * provider was created, `false` when none was (an unregistered native plugin,
 * a reCAPTCHA render that threw). With `setAttestationExpected`, `false` keeps
 * attestation reported as degraded for the life of the page — the honest
 * answer, since nothing on it is attested, and the safe one, since every
 * policy reading `attestationDegraded()` uses it to AVOID ending a session.
 *
 * @param {boolean} armed
 */
export function setAttestationArmed(armed) {
  attestationArmed = Boolean(armed)
}

/** Current attestation health, for diagnostics and telemetry. */
export function readAttestationState() {
  return { lastPlaceholderAt, lastPlaceholderReason, placeholderCount, attestationExpected, attestationArmed }
}

/**
 * Is attestation currently unable to satisfy an enforced backend?
 *
 * True in two cases: this build expects attestation and has not got it yet (no
 * token exists), or a placeholder was issued within the last `withinMs`. The window defaults to the
 * placeholder's own TTL: while a placeholder is still the token the SDK is
 * sending, every enforced backend is rejecting us, so any auth or data failure
 * in that window is explained by attestation and must not be read as a dead
 * credential. The pre-init case has identical consequences and identical
 * server responses, so it answers the same way.
 *
 * @param {number} [withinMs]
 * @param {() => number} [now]
 * @returns {boolean}
 */
export function attestationDegraded(withinMs = APPCHECK_PLACEHOLDER_TTL_MS, now = Date.now) {
  // MISSING ATTESTATION COUNTS AS DEGRADED, but only where it was expected.
  // App Check init is deferred off the cold-start path, so on every cold load
  // there is a window in which requests carry no App Check header at all. An
  // enforced backend answers those with the same 401 it gives a placeholder,
  // so a failure in that window says nothing about the credential — which is
  // the entire question this predicate exists to answer. Reporting `false`
  // there read a pre-init 401 as a dead session, which is how a live account
  // was signed out on every reload.
  //
  // Gated on `attestationExpected` so a build with no provider configured is
  // unaffected: on a project without enforcement that build works, and its
  // terminal auth errors must still be allowed to end a session.
  if (attestationExpected && !attestationArmed) return true
  if (!lastPlaceholderAt) return false
  return now() - lastPlaceholderAt <= withinMs
}

/**
 * Run `innerGetToken` (the real reCAPTCHA provider's getToken) but never let it
 * block: if it throws, resolves empty, or takes longer than `timeoutMs`, resolve
 * with a placeholder token instead. Always resolves — never rejects — so the
 * App Check machinery (and therefore Auth / Firestore) can't stall on it.
 *
 * Timer + clock are injectable so the timeout path is deterministically testable
 * under plain `node` with no real delay.
 *
 * @param {() => Promise<{token:string, expireTimeMillis:number}>} innerGetToken
 * @param {object} [opts]
 * @param {number} [opts.timeoutMs]
 * @param {() => number} [opts.now]
 * @param {(fn:Function, ms:number)=>any} [opts.setTimer]
 * @param {(handle:any)=>void} [opts.clearTimer]
 * @param {(reason:string)=>void} [opts.onPlaceholder] Called when a placeholder is
 *   issued, with a PLACEHOLDER_REASONS value. Injected rather than imported so
 *   this module stays framework-free and node-testable.
 * @returns {Promise<{token:string, expireTimeMillis:number}>}
 */
export async function resilientGetToken(innerGetToken, {
  timeoutMs = APPCHECK_TOKEN_TIMEOUT_MS,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  onPlaceholder = null,
} = {}) {
  const placeholder = makePlaceholderToken(now)
  // Recorded at most once per call: a timeout that loses the race to a late
  // real token must not leave the state saying attestation was degraded.
  let recorded = false
  const issue = (reason) => {
    if (recorded) return placeholder
    recorded = true
    lastPlaceholderAt = now()
    lastPlaceholderReason = reason
    placeholderCount += 1
    // Never let a telemetry sink break the token path — that would reintroduce
    // exactly the stall this module exists to prevent.
    if (onPlaceholder) { try { onPlaceholder(reason) } catch { /* best effort */ } }
    return placeholder
  }
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimer(() => resolve(issue(PLACEHOLDER_REASONS.TIMEOUT)), timeoutMs)
  })
  try {
    // `Promise.resolve().then(innerGetToken)` so a synchronous throw inside the
    // provider is turned into a rejection we can catch (not an uncaught throw).
    const real = Promise.resolve()
      .then(innerGetToken)
      .then((res) => (res && res.token ? res : issue(PLACEHOLDER_REASONS.EMPTY)))
      .catch(() => issue(PLACEHOLDER_REASONS.THREW))
    return await Promise.race([real, timeout])
  } finally {
    clearTimer(timer)
  }
}

// ── Don't throw away a token that arrives late ───────────────────────────────
//
// WHY THIS EXISTS — the sign-in "couldn't verify this device" refusals
// (2026-12). With enforcement ON for Firebase Authentication, sign-in is gated
// on a GENUINE token (assertAuthAttested in config.js). On a cold /login on a
// slow phone connection the first token is the expensive one: download
// Google's reCAPTCHA Enterprise script, run it, then exchange its result with
// App Check — routinely more than APPCHECK_TOKEN_TIMEOUT_MS. resilientGetToken
// rightly gives up waiting at 5s and issues a placeholder, but the real fetch
// keeps running, and when it finished a beat later its token was simply
// DROPPED: nothing held on to it. The gate's forced refresh then started a
// SECOND reCAPTCHA run from scratch, which on the same slow connection timed
// out the same way, and the teacher was told the device couldn't be verified —
// on a device that was about to be verified seconds later.
//
// createInflightTokenSource wraps the provider's real getToken so that:
//   • while a real fetch is still running, every caller joins THAT fetch
//     instead of starting another (no duplicate reCAPTCHA runs on a slow
//     line, which only made each one slower);
//   • a real token that arrives AFTER its caller had already been handed a
//     placeholder is KEPT, and the very next call returns it at once;
//   • a token delivered on time is marked as delivered (`delivered(res)`) so
//     it isn't handed out a second time — the SDK caches it itself.
//
// It never rejects on its own account: errors pass straight through to
// resilientGetToken, which turns them into a placeholder exactly as before.
// Bot protection is untouched — a kept token is a real token the backend
// issued for this page, and a device that cannot get one still gets none.

/** Minimum life a kept late token must still have to be worth handing out. */
export const LATE_TOKEN_MIN_REMAINING_MS = 60_000

/**
 * A real fetch still unsettled after this long is treated as hung (a broken
 * reCAPTCHA render never settles — see config.js) and is no longer joined, so
 * a later call, or the re-initialise recovery in config.js, gets a fresh run.
 */
export const INFLIGHT_MAX_AGE_MS = 60_000

/**
 * @param {() => Promise<{token:string, expireTimeMillis:number}>} innerGetToken
 * @param {object} [opts]
 * @param {() => number} [opts.now]
 * @returns {{
 *   get: () => Promise<{token:string, expireTimeMillis:number}>,
 *   delivered: (res: {token:string}) => void,
 *   peekLate: () => ({token:string, expireTimeMillis:number} | null),
 *   isFetching: () => boolean,
 *   reset: () => void,
 * }}
 */
export function createInflightTokenSource(innerGetToken, { now = Date.now } = {}) {
  let inflight = null
  let inflightStartedAt = 0
  let late = null

  const inflightLive = () => Boolean(inflight) && now() - inflightStartedAt < INFLIGHT_MAX_AGE_MS

  const usable = (res) => Boolean(res && res.token)
    && res.token !== APPCHECK_PLACEHOLDER_TOKEN
    && (!Number.isFinite(res.expireTimeMillis)
      || res.expireTimeMillis - now() > LATE_TOKEN_MIN_REMAINING_MS)

  function get() {
    if (late) {
      const kept = late
      late = null
      if (usable(kept)) return Promise.resolve(kept)
    }
    if (!inflightLive()) {
      // `Promise.resolve().then(...)` so a synchronous throw in the provider
      // becomes a rejection the caller's own catch handles.
      const run = Promise.resolve().then(innerGetToken)
      inflight = run
      inflightStartedAt = now()
      // Settled-handlers are attached to `run` itself, so they fire BEFORE
      // any caller (who awaits `run` through at least one more promise) sees
      // the result: by then `inflight` is cleared and a late token is kept.
      run.then(
        (res) => {
          if (inflight === run) inflight = null
          // Held until someone reports it delivered. If the caller that
          // started this fetch already gave up (placeholder), the next call
          // picks it up instead of starting over.
          if (usable(res)) late = res
        },
        () => { if (inflight === run) inflight = null },
      )
    }
    return inflight
  }

  function delivered(res) {
    if (res && late && late.token === res.token) late = null
  }

  return {
    get,
    delivered,
    peekLate: () => late,
    isFetching: inflightLive,
    // Forget any running fetch and any kept token — used when config.js
    // re-initialises a stuck reCAPTCHA, whose old fetch will never settle.
    reset: () => { inflight = null; inflightStartedAt = 0; late = null },
  }
}
