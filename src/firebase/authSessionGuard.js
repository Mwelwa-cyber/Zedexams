/**
 * Stop the Firebase Auth SDK deleting a working session at boot because the
 * one request that verifies it did not come back cleanly.
 *
 * Read `./authBootVerdict.js` first — it states the failure and owns the
 * classification. This module is the mechanism: it watches for the verdict and
 * refuses the removal that follows a non-terminal one.
 *
 * ## Two patches, one window
 *
 * 1. **A fetch observer.** The SDK resolves `self.fetch` lazily, at call time
 *    (`FetchProvider.fetch()`), so wrapping `window.fetch` after the SDK module
 *    has loaded is still seen by it. The wrapper delegates unconditionally and
 *    only *looks* at responses to the two verification endpoints, on a clone,
 *    so it can neither change a request nor consume a body the SDK needs.
 *
 * 2. **A `_remove` guard** on the persistence classes. `directlySetCurrentUser
 *    (null)` reaches storage through `PersistenceUserManager.removeCurrentUser()`
 *    → `persistence._remove(fullUserKey)`. When the verdict says the server
 *    never rejected this credential, that call becomes a no-op and the blob
 *    survives to be tried again.
 *
 * Both are live only during the **boot window** — from module load to the
 * first `onAuthStateChanged`. That bound is what keeps this narrow rather than
 * ambient: after it, ordinary sign-outs, another tab signing out, and account
 * deletion all clear storage exactly as they do today, and `window.fetch` is
 * the browser's own function again.
 *
 * ## What refusing a removal does NOT do
 *
 * It does not put the user back. The SDK's in-memory `currentUser` is already
 * null and this page load will report signed out. What it buys is that the
 * SESSION still exists to be recovered — `AuthContext` reads
 * `wasSessionPreserved()` on that first null event and re-drives initialisation
 * once, which is the only way to make the SDK read the blob again. If the
 * condition has passed, the user lands back where they were and never sees
 * /login. If it has not, they sign in — which is exactly today's behaviour. The
 * worst case is the status quo; that property is deliberate.
 *
 * ## The boot limit: a slow answer is treated like no answer
 *
 * Nothing in the app renders for a signed-in person until this check is over,
 * and on a weak phone connection it can hold the first screen for many seconds
 * while everything they need is already saved on the device. Firebase itself
 * has a rule for "the network could not answer": it keeps the stored user and
 * carries on, which is how the app opens offline. `limitMs` applies that same
 * rule to a network that is only slow. When the limit passes, whatever the
 * check is waiting for is rejected as a failed request, Firebase keeps the
 * stored user, and the outcome says `unverified` so AuthContext can finish the
 * check in the background.
 *
 * With a limit set, an INFRASTRUCTURAL answer (429, 5xx, an attestation 401) is
 * turned into a failed request too. It says as little about the credential as
 * no answer does, and handing it to the SDK costs a page reload to undo.
 *
 * A server that rejects the credential inside the limit still ends the session
 * exactly as before, and nothing here applies to a device with no session.
 */

import {
  INFRASTRUCTURAL,
  classifyVerificationResponse,
  isSessionVerificationUrl,
  shouldPreserveStoredSession,
} from './authBootVerdict.js'
import { hasAuthSessionHint } from './authSessionHint.js'

/** Marker so a re-import (HMR, a second call) never double-patches. */
export const GUARDED_FLAG = '__zedexamsSessionGuarded'

/**
 * The SDK's persisted-user key is `firebase:authUser:{apiKey}:{appName}`.
 * Matched by prefix so the redirect user (`firebase:redirectUser:…`) and the
 * persistence-type marker (`firebase:persistence:…`) are left alone — clearing
 * either of those is routine and unrelated.
 */
const SESSION_KEY_PREFIX = 'firebase:authUser:'

/** @param {string} key */
export function isPersistedSessionKey(key) {
  return typeof key === 'string' && key.startsWith(SESSION_KEY_PREFIX)
}

// ── Boot-window state ──────────────────────────────────────────────────────
// Module-level rather than per-instance: there is exactly one boot window per
// page, and the fetch observer and the `_remove` guard have to read the same
// verdict.
let armed = false
let verdict = null
let preserved = false
let preservedKey = null
let restoreFetch = null

/** How long the check may hold the first screen on a device with a session. */
export const BOOT_CHECK_LIMIT_MS = 1500

/**
 * After this long the limit stops answering for requests that START late. If
 * Firebase never finishes initialising, the window never closes, and a later
 * unrelated request (a password reset, say) must reach the network.
 */
const LIMIT_EXPIRES_AFTER_MS = 10_000

/** @type {{passed: boolean, startedAt: number, promise: Promise<never>, timer: any}|null} */
let limit = null
let unverified = false

/** The plain Error the SDK maps to `auth/network-request-failed`. */
function noAnswer(why) {
  return new Error(`[auth] boot check: ${why}`)
}

function startLimit(limitMs) {
  clearLimit()
  if (!(limitMs > 0)) return
  const state = { passed: false, startedAt: Date.now(), promise: null, timer: null }
  state.promise = new Promise((_, reject) => {
    state.timer = setTimeout(() => {
      state.passed = true
      reject(noAnswer('no answer within the limit'))
    }, limitMs)
  })
  // Nobody may be listening when it fires, and AuthContext reads an unhandled
  // rejection during boot as evidence that initialisation failed.
  state.promise.catch(() => {})
  limit = state
}

function clearLimit() {
  if (limit) clearTimeout(limit.timer)
  limit = null
}

/**
 * Run one step of the boot check, giving up on it when the limit passes.
 *
 * Outside the boot window, or with no limit set, this is just `run()`.
 *
 * @template T
 * @param {() => T | Promise<T>} run
 * @returns {T | Promise<T>}
 */
export function withinBootLimit(run) {
  const state = limit
  if (!armed || !state) return run()
  if (Date.now() - state.startedAt > LIMIT_EXPIRES_AFTER_MS) return run()
  return Promise.race([
    // Already passed: do not start a request nobody will wait for.
    state.passed ? state.promise : Promise.resolve().then(run),
    state.promise,
  ]).catch((err) => {
    if (state.passed && armed) unverified = true
    throw err
  })
}

/**
 * Put the App Check wait under the boot limit as well. The SDK asks for that
 * token before it builds the verification request, so a limit on the request
 * alone would start only after the reCAPTCHA download had been waited out.
 *
 * @param {object} auth The Auth instance, straight after `getAuth()`.
 * @returns {boolean} whether the patch was applied.
 */
export function limitAttestationWait(auth) {
  const original = auth?._getAppCheckToken
  // Same rule as guardPersistenceRemoval: a renamed method is left alone.
  if (typeof original !== 'function') return false
  auth._getAppCheckToken = function _getAppCheckToken() {
    return withinBootLimit(() => original.apply(auth, arguments))
  }
  return true
}

/**
 * The classification of the last session-verification exchange, or null when
 * none was observed.
 *
 * @returns {'ok'|'terminal'|'infrastructural'|null}
 */
export function getBootVerdict() {
  return verdict
}

/**
 * Did the guard refuse to delete the stored session?
 *
 * True means: the SDK gave up on the persisted user, and the reason was not
 * the server rejecting it. The session is still on disk.
 *
 * @returns {boolean}
 */
export function wasSessionPreserved() {
  return preserved
}

/**
 * End the boot window, and hand back what happened during it.
 *
 * Called from the first `onAuthStateChanged`, after which a removal is an
 * ordinary sign-out. Restores `window.fetch` if — and only if — the wrapper we
 * installed is still the current one, so a later wrapper (Sentry, a browser
 * extension, a future instrumentation) is never clobbered by our teardown.
 *
 * **Returns the outcome and CLEARS it**, rather than leaving it readable, and
 * that is a correctness requirement rather than tidiness. `onAuthStateChanged`
 * fires on every sign-in and sign-out for the life of the page; a `preserved`
 * flag left standing would still be true when the user later taps "Log out",
 * and the caller would answer a deliberate sign-out by reloading the page and
 * restoring the session. Reading it exactly once, at the moment the window
 * closes, makes that impossible by construction.
 *
 * Idempotent: a second call reports no rescue, because there was not a second
 * one.
 *
 * `unverified` is true when the check was given up on, or could not complete:
 * a user reported alongside it is the stored one, not yet confirmed.
 *
 * @returns {{preserved: boolean, verdict: string|null, unverified: boolean}}
 */
export function disarmAuthSessionGuard() {
  armed = false
  clearLimit()
  if (restoreFetch) {
    try { restoreFetch() } catch { /* teardown is best-effort */ }
    restoreFetch = null
  }
  const outcome = { preserved, verdict, unverified }
  unverified = false
  preserved = false
  preservedKey = null
  verdict = null
  return outcome
}

/**
 * Reset every module-level flag. Tests only — production has one boot window
 * per page and nothing to reset.
 */
export function __resetAuthSessionGuardForTests() {
  armed = false
  verdict = null
  preserved = false
  preservedKey = null
  restoreFetch = null
  unverified = false
  clearLimit()
}

/**
 * Record what a verification exchange said. Exported so the observer's
 * behaviour is testable without a real `fetch` or `Response`.
 *
 * Only ever moves the verdict on a request we recognise, and the LAST such
 * exchange wins: the token refresh runs before the account lookup, and it is
 * the one that failed most recently that the SDK acted on.
 *
 * @param {string} url
 * @param {{status?: number, body?: unknown}|null} exchange Null = the request
 *   never produced a response (the fetch itself rejected). That is the case
 *   the SDK already survives, so it is recorded as infrastructural for
 *   completeness rather than because anything depends on it.
 */
export function recordVerificationExchange(url, exchange) {
  if (!isSessionVerificationUrl(url)) return
  verdict = exchange ? classifyVerificationResponse(exchange) : INFRASTRUCTURAL
}

/**
 * Decide, and record, what to do with a `_remove` of `key`.
 *
 * @param {string} key
 * @returns {boolean} true → the removal was refused.
 */
function refuseRemoval(key) {
  const keep = shouldPreserveStoredSession({
    armed,
    isSessionKey: isPersistedSessionKey(key),
    hasHint: hasAuthSessionHint(),
    verdict,
  })
  if (!keep) return false
  preserved = true
  preservedKey = key
  console.warn(
    '[auth] refused to delete the stored session at boot — the account was never rejected',
    { verdict: verdict ?? 'not-observed' },
  )
  return true
}

/** The key whose removal was refused, for diagnostics. @returns {string|null} */
export function preservedSessionKey() {
  return preservedKey
}

/**
 * Read a verification response and record its verdict.
 *
 * Always reads a CLONE: a body can be consumed once, and the SDK needs the
 * original untouched. Never throws — an unreadable body simply falls back to
 * classifying on the status alone.
 *
 * AWAITED by the observer before the response is handed back. It used to be
 * fire-and-forget, which left the classification racing the SDK's own error
 * path to `_remove`; see the call site for why losing that race was silent.
 *
 * @param {string} url
 * @param {Response} response
 */
async function observeResponse(url, response) {
  try {
    const body = await response.clone().json()
    recordVerificationExchange(url, { status: response.status, body })
  } catch {
    recordVerificationExchange(url, { status: response?.status })
  }
}

/**
 * Wrap `fetchTarget.fetch` so verification responses are classified.
 *
 * @param {{fetch: Function}} fetchTarget Usually `window`.
 * @returns {(() => void)|null} An undo, or null when there was nothing to wrap.
 */
export function installVerificationObserver(fetchTarget) {
  const original = fetchTarget?.fetch
  if (typeof original !== 'function') return null

  const observed = function observedFetch(input) {
    // Resolve the URL defensively: `input` is a string, a URL, or a Request,
    // and a throw here would take down every request on the page.
    let url = ''
    try {
      url = typeof input === 'string' ? input : (input?.url ?? String(input ?? ''))
    } catch { url = '' }

    if (!armed || !isSessionVerificationUrl(url)) return original.apply(this, arguments)

    const state = limit
    const send = () => original.apply(this, arguments)
    const checked = async () => Promise.resolve(send()).then(
      async (response) => {
        // AWAITED, not fire-and-forget, and that is the whole correctness of
        // this guard. `observeResponse` reads a CLONE of the body, which is
        // asynchronous; handing the response back first let the SDK's own
        // error path reach `_remove` while the classification was still
        // pending. `shouldPreserveStoredSession` refuses a rescue on a null
        // verdict ("no verification, no rescue"), so losing that race meant
        // the session was deleted silently — no console line, no
        // `preserved` flag, no telemetry, which is exactly how the
        // App Check 401 on accounts:lookup went unattributed.
        //
        // The cost is one JSON parse of a small body, on two URLs, during the
        // boot window only. `observeResponse` catches its own errors, so this
        // can neither reject nor delay the response by more than that parse.
        // An answer that lost the race to the limit is not part of this boot
        // any more: the background check asks again and judges that answer.
        if (state?.passed) return response
        await observeResponse(url, response)
        if (state && verdict === INFRASTRUCTURAL) {
          unverified = true
          throw noAnswer(`the server could not check the session (${response?.status})`)
        }
        return response
      },
      (err) => {
        if (state?.passed) throw err
        // The fetch itself rejected. The SDK maps this to
        // `auth/network-request-failed` and already keeps the session, so this
        // records the fact without changing anything.
        recordVerificationExchange(url, null)
        if (state) unverified = true
        throw err
      },
    )
    return withinBootLimit(checked)
  }

  fetchTarget.fetch = observed
  return () => {
    if (fetchTarget.fetch === observed) fetchTarget.fetch = original
  }
}

/**
 * Patch one persistence class so `_remove` consults the guard.
 *
 * @param {Function} persistenceClass The exported `indexedDBLocalPersistence` /
 *   `browserLocalPersistence` (both are the CLASS; the SDK instantiates lazily).
 * @returns {boolean} whether the patch was applied now.
 */
export function guardPersistenceRemoval(persistenceClass) {
  const proto = persistenceClass?.prototype
  // Fail SAFE, not closed: an SDK that renamed `_remove` is left exactly as it
  // is rather than half-patched. The session is then no worse protected than
  // it is today.
  if (!proto) return false
  if (Object.prototype.hasOwnProperty.call(proto, GUARDED_FLAG)) return false
  if (typeof proto._remove !== 'function') return false

  const original = proto._remove
  proto._remove = function _remove(key) {
    if (refuseRemoval(key)) return Promise.resolve()
    return original.apply(this, arguments)
  }
  Object.defineProperty(proto, GUARDED_FLAG, { value: true, enumerable: false })
  return true
}

/**
 * Arm the guard. Call once, at module load, BEFORE `getAuth()` — the boot
 * window it protects opens the moment the SDK starts initialising.
 *
 * @param {object} opts
 * @param {Function[]} opts.persistences Persistence classes to guard.
 * @param {{fetch: Function}} [opts.fetchTarget] Defaults to `window`.
 * @param {number} [opts.limitMs] The boot limit. 0 (the default) waits for the
 *   check however long it takes; ignored on a device with no session hint.
 * @returns {{armed: boolean, patched: number, observing: boolean}}
 */
export function installAuthSessionGuard({ persistences = [], fetchTarget, limitMs = 0 } = {}) {
  armed = true
  verdict = null
  preserved = false
  preservedKey = null
  unverified = false
  startLimit(hasAuthSessionHint() ? limitMs : 0)

  let patched = 0
  for (const persistence of persistences) {
    if (guardPersistenceRemoval(persistence)) patched += 1
  }

  const target = fetchTarget ?? (typeof window !== 'undefined' ? window : null)
  restoreFetch = target ? installVerificationObserver(target) : null

  return { armed, patched, observing: Boolean(restoreFetch) }
}
