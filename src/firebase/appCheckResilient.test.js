/**
 * Unit tests for the fail-open App Check token path
 * (src/firebase/appCheckResilient.js).
 *
 * Locks the contract behind the 2026-07-01 sign-in outage: a crashed / hung /
 * empty reCAPTCHA token fetch must NEVER stall the caller — it resolves with a
 * placeholder so Auth / Firestore proceed. A healthy fetch passes through
 * untouched. Pure module → runs under plain `node`.
 *
 * Run: node src/firebase/appCheckResilient.test.js  (npm run test:appcheck-resilient)
 */
import assert from 'node:assert'
import {
  resilientGetToken,
  makePlaceholderToken,
  APPCHECK_PLACEHOLDER_TOKEN,
  APPCHECK_TOKEN_TIMEOUT_MS,
  APPCHECK_PLACEHOLDER_TTL_MS,
  APPCHECK_SDK_REFRESH_BUFFER_MS,
  PLACEHOLDER_REASONS,
  attestationDegraded,
  readAttestationState,
  resetAttestationState,
  setAttestationArmed,
  setAttestationExpected,
  createInflightTokenSource,
  LATE_TOKEN_MIN_REMAINING_MS,
  INFLIGHT_MAX_AGE_MS,
} from './appCheckResilient.js'

let passed = 0
function ok(name, cond) {
  assert.ok(cond, name)
  passed += 1
  console.log(`  ok  ${name}`)
}

// A controllable fake timer so the timeout branch is deterministic (no real
// waiting). `fire()` invokes the pending timeout callback on demand.
function fakeTimer() {
  let cb = null
  let cleared = false
  return {
    setTimer: (fn) => { cb = fn; return 42 },
    clearTimer: (handle) => { cleared = handle === 42 },
    fire: () => cb && cb(),
    wasCleared: () => cleared,
  }
}

async function run() {
  console.log('appCheckResilient — healthy reCAPTCHA passes through')
  {
    const t = fakeTimer()
    const real = { token: 'real-token', expireTimeMillis: 9_999 }
    const res = await resilientGetToken(async () => real, { setTimer: t.setTimer, clearTimer: t.clearTimer })
    ok('returns the real token unchanged', res === real)
    ok('real token is not the placeholder', res.token !== APPCHECK_PLACEHOLDER_TOKEN)
    ok('timer cleared (no leak)', t.wasCleared())
  }

  console.log('\nappCheckResilient — a thrown provider degrades to placeholder')
  {
    const t = fakeTimer()
    const res = await resilientGetToken(() => { throw new Error('reCAPTCHA placeholder element must be empty') },
      { setTimer: t.setTimer, clearTimer: t.clearTimer })
    ok('synchronous throw → placeholder token', res.token === APPCHECK_PLACEHOLDER_TOKEN)
    ok('placeholder carries a future expiry', res.expireTimeMillis > 0)
  }

  console.log('\nappCheckResilient — a rejected provider degrades to placeholder')
  {
    const t = fakeTimer()
    const res = await resilientGetToken(async () => { throw new Error('reCAPTCHA Timeout') },
      { setTimer: t.setTimer, clearTimer: t.clearTimer })
    ok('async rejection → placeholder token', res.token === APPCHECK_PLACEHOLDER_TOKEN)
  }

  console.log('\nappCheckResilient — an empty/tokenless result degrades to placeholder')
  {
    const t = fakeTimer()
    const res = await resilientGetToken(async () => ({ token: '' }),
      { setTimer: t.setTimer, clearTimer: t.clearTimer })
    ok('empty token → placeholder token', res.token === APPCHECK_PLACEHOLDER_TOKEN)
  }

  console.log('\nappCheckResilient — a HANGING provider still resolves via the timeout')
  {
    const t = fakeTimer()
    // Inner promise never settles — the exact failure mode that stalled sign-in.
    const p = resilientGetToken(() => new Promise(() => {}),
      { setTimer: t.setTimer, clearTimer: t.clearTimer, now: () => 1_000 })
    t.fire() // trip the injected timeout
    const res = await p
    ok('hang → placeholder token (never stalls)', res.token === APPCHECK_PLACEHOLDER_TOKEN)
    ok('placeholder expiry uses the injected clock',
      res.expireTimeMillis === 1_000 + APPCHECK_PLACEHOLDER_TTL_MS)
  }

  console.log('\nappCheckResilient — makePlaceholderToken shape')
  {
    const p = makePlaceholderToken(() => 0)
    ok('token is the named placeholder', p.token === APPCHECK_PLACEHOLDER_TOKEN)
    ok('default timeout constant is sane (< Firestore 10s watchdog)', APPCHECK_TOKEN_TIMEOUT_MS < 10_000)
  }

  // ── Attestation health ───────────────────────────────────────────────────────
  //
  // The point of these: a swallowed failure that nothing records is invisible,
  // and an invisible failure is what let F1 (the cold-load logout) run unmeasured.

  console.log('\nappCheckResilient — a placeholder records WHY, and is observable')

  for (const [label, provider, expected] of [
    ['a throwing provider', () => { throw new Error('reCAPTCHA crashed') }, PLACEHOLDER_REASONS.THREW],
    ['an empty result', async () => ({ token: '' }), PLACEHOLDER_REASONS.EMPTY],
  ]) {
    resetAttestationState()
    const seen = []
    const res = await resilientGetToken(provider, { onPlaceholder: (r) => seen.push(r) })
    ok(`${label} → placeholder`, res.token === APPCHECK_PLACEHOLDER_TOKEN)
    ok(`${label} → reason "${expected}"`, readAttestationState().lastPlaceholderReason === expected)
    ok(`${label} → onPlaceholder called once`, seen.length === 1 && seen[0] === expected)
  }

  {
    resetAttestationState()
    const seen = []
    const t = fakeTimer()
    const pending = resilientGetToken(() => new Promise(() => {}), {
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      onPlaceholder: (r) => seen.push(r),
    })
    t.fire()
    await pending
    ok('a hang records reason "timeout"', readAttestationState().lastPlaceholderReason === PLACEHOLDER_REASONS.TIMEOUT)
    ok('and reports it exactly once', seen.length === 1)
  }

  console.log('\nappCheckResilient — a HEALTHY provider records nothing')
  {
    resetAttestationState()
    // App Check initialised on this page — otherwise the pre-init rule below
    // reports degraded regardless of the placeholder history.
    setAttestationArmed(true)
    const seen = []
    const good = { token: 'real-token', expireTimeMillis: Date.now() + 60_000 }
    const res = await resilientGetToken(async () => good, { onPlaceholder: (r) => seen.push(r) })
    ok('the real token passes through', res.token === 'real-token')
    ok('no placeholder recorded', readAttestationState().placeholderCount === 0)
    ok('onPlaceholder never fired', seen.length === 0)
    ok('attestation is not degraded', attestationDegraded() === false)
  }

  console.log('\nappCheckResilient — attestationDegraded is a WINDOW, not a latch')
  {
    resetAttestationState()
    setAttestationArmed(true)
    ok('clean state is not degraded', attestationDegraded() === false)
    const clock = 1_000_000
    await resilientGetToken(() => { throw new Error('boom') }, { now: () => clock })
    ok('degraded immediately after a placeholder', attestationDegraded(APPCHECK_PLACEHOLDER_TTL_MS, () => clock) === true)
    ok('still degraded at the TTL boundary',
      attestationDegraded(APPCHECK_PLACEHOLDER_TTL_MS, () => clock + APPCHECK_PLACEHOLDER_TTL_MS) === true)
    ok('recovered once the placeholder has expired',
      attestationDegraded(APPCHECK_PLACEHOLDER_TTL_MS, () => clock + APPCHECK_PLACEHOLDER_TTL_MS + 1) === false)
  }

  console.log('\nappCheckResilient — BEFORE App Check initialises, attestation is degraded')
  {
    // The regression this locks: App Check init is deferred off the cold-start
    // path, so the SDK's own boot check (accounts:lookup) can go out with no
    // X-Firebase-AppCheck header at all. An enforced Identity Platform answers
    // 401 "Firebase App Check token is invalid." — indistinguishable, to every
    // policy downstream, from a rejected credential. Reporting "not degraded"
    // in that window is what let a live session be signed out on every reload.
    resetAttestationState()
    setAttestationExpected(true)
    ok('a build that expects attestation is degraded before init',
      attestationDegraded() === true)
    ok('readAttestationState exposes both flags',
      readAttestationState().attestationExpected === true
      && readAttestationState().attestationArmed === false)
    setAttestationArmed(true)
    ok('the arrival of a provider clears it', attestationDegraded() === false)
    // Expected but never delivered — an unregistered native plugin, a
    // reCAPTCHA render that threw. Nothing on that page is attested, and
    // saying so is both honest and the safe direction.
    setAttestationArmed(false)
    ok('expected-but-missing stays degraded for the life of the page',
      attestationDegraded() === true)
    // A build that never intended to attest is NOT degraded. On a project
    // without enforcement it works fine, and a terminal auth code there must
    // still be allowed to end the session.
    setAttestationExpected(false)
    ok('a build with no provider configured is not degraded',
      attestationDegraded() === false)
    resetAttestationState()
    ok('reset clears both flags',
      readAttestationState().attestationExpected === false
      && readAttestationState().attestationArmed === false)
  }

  console.log('\nappCheckResilient — a telemetry sink must never break the token path')
  {
    resetAttestationState()
    const res = await resilientGetToken(() => { throw new Error('boom') }, {
      onPlaceholder: () => { throw new Error('sentry is down') },
    })
    ok('a throwing sink still yields the placeholder', res.token === APPCHECK_PLACEHOLDER_TOKEN)
    ok('and the state is still recorded', readAttestationState().placeholderCount === 1)
  }

  // ── The placeholder must not drive the SDK's refresher at zero delay ──────
  //
  // @firebase/app-check schedules its next mint at
  //   max(0, min(issuedAt + 0.5×TTL + 5min, expireTime − 5min) − now)
  // so a token that does not outlive the five-minute buffer schedules ZERO and
  // the SDK re-enters the provider immediately, forever. That is a CPU spin on
  // web and a spin across the Capacitor bridge on Android. This reproduces the
  // SDK's arithmetic rather than trusting the constant to look big enough.
  console.log('\nappCheckResilient — the placeholder TTL clears the SDK refresh buffer')
  {
    const issuedAt = 1_700_000_000_000
    const { expireTimeMillis } = makePlaceholderToken(() => issuedAt)
    const nextRefreshAt = Math.min(
      issuedAt + (expireTimeMillis - issuedAt) * 0.5 + APPCHECK_SDK_REFRESH_BUFFER_MS,
      expireTimeMillis - APPCHECK_SDK_REFRESH_BUFFER_MS,
    )
    const delayMs = Math.max(0, nextRefreshAt - issuedAt)
    ok('TTL outlives the SDK refresh buffer',
      APPCHECK_PLACEHOLDER_TTL_MS > APPCHECK_SDK_REFRESH_BUFFER_MS)
    ok('so the next refresh is scheduled with a real delay, not 0', delayMs > 0)
    // The margin over the buffer IS the retry cadence; keep it inside a
    // sane band so a placeholder neither spins nor strands a recovered device.
    ok('and that delay is the documented ~1 minute',
      delayMs === APPCHECK_PLACEHOLDER_TTL_MS - APPCHECK_SDK_REFRESH_BUFFER_MS)
    ok('which is between 30s and 5min', delayMs >= 30_000 && delayMs <= 5 * 60_000)
  }


  // ── createInflightTokenSource: a late real token is kept, not dropped ────
  // The sign-in "couldn't verify this device" refusals: the first reCAPTCHA
  // token on a slow line arrived after the 5s race, and was thrown away.
  {
    let clock = 1_000_000
    const now = () => clock
    let calls = 0
    let release
    const inner = () => { calls += 1; return new Promise((r) => { release = r }) }
    const src = createInflightTokenSource(inner, { now })

    // A caller races the fetch and loses (placeholder after the timeout).
    const res1 = await resilientGetToken(src.get, {
      timeoutMs: 5000, now,
      // The 5s timeout fires "now", before the slow fetch settles.
      setTimer: (fn) => setTimeout(fn, 0), clearTimer: (h) => clearTimeout(h),
    })
    ok('slow first fetch → caller gets a placeholder', res1.token === APPCHECK_PLACEHOLDER_TOKEN)
    ok('the real fetch is still running', src.isFetching())

    // A second caller while it is still running JOINS it — no second run.
    const joined = src.get()
    await new Promise((r) => setTimeout(r, 0))
    ok('a caller during the fetch does not start another one', calls === 1)

    // The real token lands late.
    release({ token: 'real-late', expireTimeMillis: clock + 60 * 60_000 })
    const joinedRes = await joined
    ok('the joined caller gets the real token', joinedRes.token === 'real-late')
    ok('fetch settled', !src.isFetching())
    ok('the late token is kept', src.peekLate() && src.peekLate().token === 'real-late')

    // delivered() for the joiner clears it, so it isn't handed out twice.
    src.delivered(joinedRes)
    ok('delivered() clears the kept token', src.peekLate() === null)
  }

  {
    // Nobody was waiting when it landed: the NEXT call returns it at once.
    let clock = 5_000_000
    const now = () => clock
    let calls = 0
    let release
    const inner = () => { calls += 1; return new Promise((r) => { release = r }) }
    const src = createInflightTokenSource(inner, { now })
    src.get()
    await new Promise((r) => setTimeout(r, 0))
    release({ token: 'kept', expireTimeMillis: clock + 30 * 60_000 })
    await new Promise((r) => setTimeout(r, 0))
    const next = await src.get()
    ok('next call returns the kept token without a new fetch', next.token === 'kept' && calls === 1)
    ok('and it is handed out only once', src.peekLate() === null)

    // A kept token too close to expiry is not handed out — a fresh fetch runs.
    src.get()
    await new Promise((r) => setTimeout(r, 0))
    release({ token: 'stale', expireTimeMillis: clock + 30 * 60_000 })
    await new Promise((r) => setTimeout(r, 0))
    clock += 30 * 60_000 - LATE_TOKEN_MIN_REMAINING_MS + 1
    src.get()
    await new Promise((r) => setTimeout(r, 0))
    ok('a nearly-expired kept token starts a fresh fetch instead', calls === 3)
  }

  {
    // Placeholders and empty results are never kept.
    const src = createInflightTokenSource(async () => ({ token: APPCHECK_PLACEHOLDER_TOKEN, expireTimeMillis: Date.now() + 600_000 }))
    await src.get()
    ok('a placeholder is never kept as a late token', src.peekLate() === null)
    const src2 = createInflightTokenSource(async () => ({ token: '', expireTimeMillis: 0 }))
    await src2.get()
    ok('an empty result is never kept', src2.peekLate() === null)
  }

  {
    // Errors pass through, and the next call starts a fresh fetch.
    let calls = 0
    const src = createInflightTokenSource(async () => { calls += 1; throw new Error('exchange 403') })
    let threw = false
    try { await src.get() } catch { threw = true }
    ok('a provider error reaches the caller (resilientGetToken turns it into a placeholder)', threw)
    try { await src.get() } catch { /* expected */ }
    ok('after an error the next call fetches again', calls === 2)
    const viaRace = await resilientGetToken(src.get, { timeoutMs: 50 })
    ok('through resilientGetToken an error is still a placeholder', viaRace.token === APPCHECK_PLACEHOLDER_TOKEN)
  }

  {
    // A fetch that never settles (a broken reCAPTCHA render) is abandoned
    // after INFLIGHT_MAX_AGE_MS, and reset() drops it at once.
    let clock = 9_000_000
    const now = () => clock
    let calls = 0
    const src = createInflightTokenSource(() => { calls += 1; return new Promise(() => {}) }, { now })
    src.get()
    src.get()
    await new Promise((r) => setTimeout(r, 0))
    ok('joins while young', calls === 1)
    clock += INFLIGHT_MAX_AGE_MS
    ok('a hung fetch past the max age no longer counts as running', !src.isFetching())
    src.get()
    await new Promise((r) => setTimeout(r, 0))
    ok('and the next call starts a fresh one', calls === 2)
    src.reset()
    ok('reset() forgets the running fetch', !src.isFetching())
    src.get()
    await new Promise((r) => setTimeout(r, 0))
    ok('so the call after reset() starts a fresh one', calls === 3)
  }

  console.log(`\n✓ appCheckResilient: ${passed} assertions passed`)
}

run().catch((e) => { console.error(e); process.exit(1) })
