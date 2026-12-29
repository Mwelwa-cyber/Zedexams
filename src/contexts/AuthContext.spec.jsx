/**
 * Behavioural tests for AuthProvider's role + access resolution.
 *
 * AuthContext derives a large set of access flags (isLearner / isTeacher /
 * isAdmin / isSuperAdmin / isPremium / isPaidTeacher / canAccessFullContent
 * / canAccessLearnerPortal / isSuspended) from the Firestore user profile.
 * A regression here mis-routes every user — a learner could see teacher
 * surfaces, or a paid teacher could slip into the learner portal — so these
 * are locked down here.
 *
 * Strategy: mock only the Firebase + side-effect modules. The pure
 * role/permission helpers (subscriptionConfig, permissions) are the REAL
 * implementations, so this exercises the genuine resolution logic rather
 * than a stub of it. We capture the onAuthStateChanged + onSnapshot
 * callbacks the provider registers and drive them to push a profile.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'

// Shared capture holders (vi.hoisted runs before the mock factories).
const h = vi.hoisted(() => ({
  onAuthCb: { current: null },
  snap: { next: null, error: null },
  signOut: vi.fn(() => Promise.resolve()),
  releasePush: vi.fn(() => Promise.resolve()),
  // One shared callable stand-in: AuthContext binds `bootstrapUserProfile` at
  // module scope, so the deletion tests below need a spy that survives that.
  callable: vi.fn(() => Promise.resolve({ data: {} })),
  setAuthStateTag: vi.fn(),
  reportAuthInitFailure: vi.fn(),
  // The boot-session guard's verdict. Default: nothing was rescued, which is
  // every existing test in this file.
  disarmGuard: vi.fn(() => ({ preserved: false, verdict: null })),
  // App Check attestation gate fetchUserProfile spends on a permission-denied
  // retry. Default: already attested, which is every existing test in this
  // file — only the dedicated recovery describe block below overrides it.
  ensureAuthAttestation: vi.fn(() => Promise.resolve({ ok: true, reason: 'attested' })),
}))

// The guard itself is unit-tested under plain node
// (src/firebase/authSessionGuard.test.js). What matters HERE is what the
// provider does with its answer.
vi.mock('../firebase/authSessionGuard', () => ({
  disarmAuthSessionGuard: (...a) => h.disarmGuard(...a),
}))

vi.mock('../firebase/config', () => ({
  default: {},
  auth: { currentUser: null },
  db: {},
  googleProvider: {},
  // Every sign-in path awaits this before minting a session.
  authPersistenceReady: Promise.resolve(),
  ensureAuthAttestation: (...a) => h.ensureAuthAttestation(...a),
}))

vi.mock('firebase/auth', () => ({
  multiFactor: (user) => ({ enrolledFactors: user.factors || [] }),
  onAuthStateChanged: (_auth, cb) => { h.onAuthCb.current = cb; return () => {} },
  signOut: (...a) => h.signOut(...a),
  createUserWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  GoogleAuthProvider: { credential: vi.fn() },
  updateProfile: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  doc: (...a) => ({ __ref: a }),
  onSnapshot: (_ref, next, error) => { h.snap.next = next; h.snap.error = error; return () => {} },
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  getDocFromServer: vi.fn(() => Promise.resolve({ exists: () => false })),
  setDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: () => 'ts',
}))

vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => h.callable,
}))

// Side-effect utils — stubbed; their behaviour is not under test here.
vi.mock('../utils/runtime', () => ({ isNativePlatform: () => false }))
vi.mock('../utils/sentry', () => ({
  setSentryUser: vi.fn(),
  clearSentryUser: vi.fn(),
  setAuthStateTag: h.setAuthStateTag,
  reportAuthInitFailure: h.reportAuthInitFailure,
}))
vi.mock('../utils/analytics', () => ({ capture: vi.fn(), identifyUser: vi.fn(), resetAnalytics: vi.fn() }))
vi.mock('../services/notifications/fcm', () => ({
  refreshTokenIfGranted: () => Promise.resolve(),
  clearPushUser: () => {},
  releasePushOnSignOut: (...a) => h.releasePush(...a),
}))
vi.mock('../utils/referrals', () => ({
  mintAndPersistReferralCode: vi.fn(() => Promise.resolve(null)),
  readPendingReferral: () => null,
  clearPendingReferral: vi.fn(),
}))
vi.mock('../hooks/useAuthRecovery', () => ({ useAuthRecovery: () => {} }))

// NOTE: ../engines/payment-engine/subscriptionConfig and ../utils/permissions are deliberately
// NOT mocked — the real role-resolution logic is what we're testing.

import { createUserWithEmailAndPassword, signInWithPopup } from 'firebase/auth'
import { getDoc, getDocFromServer, setDoc } from 'firebase/firestore'
import { auth } from '../firebase/config'
import { AuthProvider, useAuth } from './AuthContext'
import { beginAccountDeletion, endAccountDeletion } from '../utils/accountDeletionState'

function Probe() {
  const a = useAuth()
  const flags = {
    isLearner: a.isLearner,
    isTeacher: a.isTeacher,
    isAdmin: a.isAdmin,
    isAdminOnly: a.isAdminOnly,
    isSuperAdmin: a.isSuperAdmin,
    isPremium: a.isPremium,
    isPaidTeacher: a.isPaidTeacher,
    canAccessFullContent: a.canAccessFullContent,
    canAccessLearnerPortal: a.canAccessLearnerPortal,
    isSuspended: a.isSuspended,
    userStatus: a.userStatus,
    hasProfile: !!a.userProfile,
    emailVerified: a.emailVerified,
    needsEmailVerification: a.needsEmailVerification,
  }
  return <span data-testid="flags">{JSON.stringify(flags)}</span>
}

// Render the provider, fire the auth-state callback with `user`, then push a
// profile snapshot. Returns the parsed derived flags.
function resolveFlags(profile, { user = { uid: 'u1', getIdToken: vi.fn() } } = {}) {
  render(<AuthProvider><Probe /></AuthProvider>)
  act(() => { h.onAuthCb.current(user) })
  if (profile !== undefined) {
    act(() => { h.snap.next({ exists: () => true, data: () => profile }) })
  }
  return JSON.parse(screen.getByTestId('flags').textContent)
}

describe('AuthProvider role + access resolution', () => {
  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.snap.error = null
    h.signOut.mockClear()
  })

  it('a free learner gets learner-only, no premium, no portal', () => {
    const f = resolveFlags({ role: 'learner' })
    expect(f.isLearner).toBe(true)
    expect(f.isTeacher).toBe(false)
    expect(f.isAdmin).toBe(false)
    expect(f.isSuperAdmin).toBe(false)
    expect(f.isPremium).toBe(false)
    expect(f.canAccessFullContent).toBe(false)
    expect(f.canAccessLearnerPortal).toBe(false)
    expect(f.isSuspended).toBe(false)
    expect(f.userStatus).toBe('active')
  })

  it("the legacy 'student' role is a learner here too", () => {
    // The role vocabularies disagreed: getRoleLandingPath sent a 'student'
    // account to /dashboard while this flag said it was not a learner, so
    // LearnerOnlyRoute refused the page the redirect had just chosen — and the
    // refusal card's only way out led back to /dashboard. A free legacy
    // account was locked out of the learner app in a loop.
    //
    // Nothing writes 'student' any more, but four admin surfaces count it, so
    // such accounts are expected to exist. Both sides now read LEARNER_ROLES.
    const f = resolveFlags({ role: 'student' })
    expect(f.isLearner).toBe(true)
    expect(f.isTeacher).toBe(false)
    expect(f.isAdmin).toBe(false)
    // Unchanged: portal access is still a subscription question, not a role
    // one. The point is that this account now reaches the ROLE branch of
    // LearnerOnlyRoute rather than falling through to the premium branch —
    // which is also what puts it back under LearnerGradeGate.
    expect(f.canAccessLearnerPortal).toBe(false)
  })

  it('a premium learner unlocks full content + the learner portal', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    const f = resolveFlags({ role: 'learner', subscriptionStatus: 'active', subscriptionExpiry: future })
    expect(f.isLearner).toBe(true)
    expect(f.isPremium).toBe(true)
    expect(f.canAccessFullContent).toBe(true)
    expect(f.canAccessLearnerPortal).toBe(true)
    expect(f.isPaidTeacher).toBe(false)
  })

  it('a free teacher is a teacher but has no premium and no full content', () => {
    const f = resolveFlags({ role: 'teacher' })
    expect(f.isTeacher).toBe(true)
    expect(f.isLearner).toBe(false)
    expect(f.isAdmin).toBe(false)
    expect(f.isPremium).toBe(false)
    expect(f.isPaidTeacher).toBe(false)
    expect(f.canAccessFullContent).toBe(false)
  })

  it('a paid teacher gets full content but is STILL barred from the learner portal', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    const f = resolveFlags({ role: 'teacher', subscriptionStatus: 'active', subscriptionExpiry: future })
    expect(f.isTeacher).toBe(true)
    expect(f.isPremium).toBe(true)
    expect(f.isPaidTeacher).toBe(true)
    expect(f.canAccessFullContent).toBe(true)
    // The teacher/learner portals are fully separate — a paid teacher
    // account must never reach the learner side.
    expect(f.canAccessLearnerPortal).toBe(false)
  })

  it('a superAdmin is admin everywhere, premium without a subscription, and overlaps isTeacher', () => {
    const f = resolveFlags({ role: 'superAdmin' })
    expect(f.isSuperAdmin).toBe(true)
    expect(f.isAdmin).toBe(true)
    expect(f.isAdminOnly).toBe(true)
    expect(f.isTeacher).toBe(true) // legacy overlap — admin can use teacher tools
    expect(f.isLearner).toBe(false)
    expect(f.isPremium).toBe(true)
    expect(f.canAccessFullContent).toBe(true)
    expect(f.canAccessLearnerPortal).toBe(true)
  })

  it('the legacy "admin" role resolves to super-admin access too', () => {
    const f = resolveFlags({ role: 'admin' })
    expect(f.isSuperAdmin).toBe(true)
    expect(f.isAdmin).toBe(true)
    expect(f.isAdminOnly).toBe(true)
  })

  it('an expired premium learner does not get premium access', () => {
    const past = new Date(Date.now() - 86_400_000).toISOString()
    const f = resolveFlags({ role: 'learner', subscriptionStatus: 'active', subscriptionExpiry: past })
    expect(f.isPremium).toBe(false)
    expect(f.canAccessFullContent).toBe(false)
  })

  it('a suspended profile signs the user out instead of populating flags', () => {
    const f = resolveFlags({ role: 'learner', status: 'suspended' })
    // The snapshot handler nulls the profile and signs out rather than
    // letting a suspended account keep navigating.
    expect(h.signOut).toHaveBeenCalledTimes(1)
    expect(f.hasProfile).toBe(false)
    expect(f.isLearner).toBe(false)
  })

  it('a deleted profile is also force-signed-out', () => {
    const f = resolveFlags({ role: 'teacher', status: 'deleted' })
    expect(h.signOut).toHaveBeenCalledTimes(1)
    expect(f.hasProfile).toBe(false)
  })

  it('signed-out state exposes no role and never calls signOut', () => {
    const f = resolveFlags(undefined, { user: null })
    expect(f.hasProfile).toBe(false)
    expect(f.isLearner).toBe(false)
    expect(f.isTeacher).toBe(false)
    expect(f.isAdmin).toBe(false)
    expect(f.canAccessFullContent).toBe(false)
    expect(h.signOut).not.toHaveBeenCalled()
  })

  it('an unverified email/password user exposes needsEmailVerification', () => {
    const f = resolveFlags({ role: 'learner' }, {
      user: { uid: 'u1', emailVerified: false, getIdToken: vi.fn() },
    })
    expect(f.emailVerified).toBe(false)
    expect(f.needsEmailVerification).toBe(true)
  })

  it('a verified (or Google) user does not need verification', () => {
    const f = resolveFlags({ role: 'learner' }, {
      user: { uid: 'u1', emailVerified: true, getIdToken: vi.fn() },
    })
    expect(f.emailVerified).toBe(true)
    expect(f.needsEmailVerification).toBe(false)
  })

  it('signed-out state reports emailVerified null and no verification need', () => {
    const f = resolveFlags(undefined, { user: null })
    expect(f.emailVerified).toBe(null)
    expect(f.needsEmailVerification).toBe(false)
  })
})

// refreshEmailVerification is the single choke point the /verify-email page,
// the banner, and AuthAction rely on: it must reload the user, force a token
// refresh (rules see the claim NOW, not in ≤1h), mirror onto the users doc,
// and flip the context state so guards re-evaluate.
describe('AuthProvider refreshEmailVerification', () => {
  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.snap.error = null
    h.signOut.mockClear()
  })

  function ProbeRefresh() {
    const a = useAuth()
    return (
      <>
        <span data-testid="verified">{JSON.stringify(a.emailVerified)}</span>
        <button onClick={() => a.refreshEmailVerification()}>refresh</button>
      </>
    )
  }

  it('reloads, force-refreshes the token, mirrors to Firestore, and flips context state', async () => {
    const { auth } = await import('../firebase/config')
    const { updateDoc } = await import('firebase/firestore')
    const user = {
      uid: 'u1',
      emailVerified: false,
      getIdToken: vi.fn(() => Promise.resolve('tok')),
      reload: vi.fn(function () {
        // The real reload() mutates the user in place.
        this.emailVerified = true
        return Promise.resolve()
      }),
    }
    auth.currentUser = user

    render(<AuthProvider><ProbeRefresh /></AuthProvider>)
    act(() => { h.onAuthCb.current(user) })
    expect(screen.getByTestId('verified').textContent).toBe('false')

    await act(async () => {
      screen.getByText('refresh').click()
    })

    expect(user.reload).toHaveBeenCalled()
    expect(user.getIdToken).toHaveBeenCalledWith(true)
    expect(updateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ emailVerified: true }),
    )
    expect(screen.getByTestId('verified').textContent).toBe('true')
    auth.currentUser = null
  })

  it('does NOT touch the token or the mirror when still unverified', async () => {
    const { auth } = await import('../firebase/config')
    const { updateDoc } = await import('firebase/firestore')
    updateDoc.mockClear()
    const user = {
      uid: 'u1',
      emailVerified: false,
      getIdToken: vi.fn(() => Promise.resolve('tok')),
      reload: vi.fn(() => Promise.resolve()),
    }
    auth.currentUser = user

    render(<AuthProvider><ProbeRefresh /></AuthProvider>)
    act(() => { h.onAuthCb.current(user) })
    await act(async () => {
      screen.getByText('refresh').click()
    })

    expect(user.reload).toHaveBeenCalled()
    expect(user.getIdToken).not.toHaveBeenCalled()
    expect(updateDoc).not.toHaveBeenCalled()
    expect(screen.getByTestId('verified').textContent).toBe('false')
    auth.currentUser = null
  })
})

// Regression: the profile-snapshot auth-error path must not sign users out on
// a transient/offline forced-refresh failure. A stale ID token on reload shows
// up as a permission-denied snapshot error; AuthProvider force-refreshes the
// token, and the failure branch used to call expireSession() unconditionally —
// which logged people out whenever that refresh hit a flaky Zambian mobile
// link ("random signed out on reload"). It must now defer to shouldExpireSession
// and only end the session on a genuinely terminal auth failure.
describe('AuthProvider profile-snapshot auth-error recovery', () => {
  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.snap.error = null
    h.signOut.mockClear()
  })

  async function driveSnapshotError({ code, refreshRejection }) {
    const user = {
      uid: 'u1',
      getIdToken: vi.fn(() => Promise.reject(refreshRejection)),
    }
    render(<AuthProvider><Probe /></AuthProvider>)
    act(() => { h.onAuthCb.current(user) })
    await act(async () => { await h.snap.error({ code }) })
    return user
  }

  it('keeps the session on a permission-denied whose forced refresh fails with a network error', async () => {
    const user = await driveSnapshotError({
      code: 'permission-denied',
      refreshRejection: { code: 'auth/network-request-failed' },
    })
    expect(user.getIdToken).toHaveBeenCalledWith(true)
    // Transient network failure → recoverable, NOT a logout.
    expect(h.signOut).not.toHaveBeenCalled()
    const flags = JSON.parse(screen.getByTestId('flags').textContent)
    expect(flags.hasProfile).toBe(false)
  })

  it('ends the session when the forced refresh fails with a terminal auth error', async () => {
    const user = await driveSnapshotError({
      code: 'unauthenticated',
      refreshRejection: { code: 'auth/user-token-expired' },
    })
    expect(user.getIdToken).toHaveBeenCalledWith(true)
    // Genuinely dead token → expireSession → signOut.
    expect(h.signOut).toHaveBeenCalledTimes(1)
  })

  it('does not sign out when the forced refresh fails with an unclassifiable error', async () => {
    await driveSnapshotError({
      code: 'permission-denied',
      refreshRejection: new Error('boom'),
    })
    // No auth/* code to classify → default to keeping the session.
    expect(h.signOut).not.toHaveBeenCalled()
  })
})

// Regression: "Account Repair Needed" on every login. Login/Register call
// ensureUserProfile → fetchUserProfile the instant a sign-in resolves, and
// MissingProfileRecovery's "Repair My Account" button calls the same path —
// none of them go through the onSnapshot listener above, so none of them got
// its stale-token retry. A profile read that raced App Check's deferred init
// (a placeholder token) or carried a stale ID token failed once and stayed
// failed on every subsequent visit, because retrying re-sent the exact same
// unattested/stale credentials. fetchUserProfile now spends one retry after
// actually fixing what could be stale, mirroring the listener's own recovery.
describe('AuthProvider fetchUserProfile — attestation/token retry on permission-denied', () => {
  beforeEach(() => {
    h.onAuthCb.current = null
    h.ensureAuthAttestation.mockClear()
    h.ensureAuthAttestation.mockImplementation(() => Promise.resolve({ ok: true, reason: 'attested' }))
  })

  function FetchProbe({ onReady }) {
    const a = useAuth()
    onReady(a)
    return <span data-testid="issue">{JSON.stringify(a.profileIssue)}</span>
  }

  it('recovers a permission-denied read after ensuring attestation and refreshing the token', async () => {
    const { getDoc } = await import('firebase/firestore')
    const { auth } = await import('../firebase/config')
    getDoc
      .mockRejectedValueOnce({ code: 'permission-denied' })
      .mockResolvedValueOnce({ exists: () => true, data: () => ({ role: 'teacher' }) })
    const user = { uid: 'u1', getIdToken: vi.fn(() => Promise.resolve('fresh-token')) }
    auth.currentUser = user

    let ctx
    render(<AuthProvider><FetchProbe onReady={(a) => { ctx = a }} /></AuthProvider>)

    let profile
    await act(async () => { profile = await ctx.fetchUserProfile('u1') })

    expect(h.ensureAuthAttestation).toHaveBeenCalledTimes(1)
    expect(user.getIdToken).toHaveBeenCalledWith(true)
    expect(profile).toEqual({ id: 'u1', role: 'teacher' })
    // Recovered — must NOT be left on the Account Repair screen.
    expect(screen.getByTestId('issue').textContent).toBe('null')

    auth.currentUser = null
  })

  it('still reports unreadable when the retry also fails — no false "fixed"', async () => {
    const { getDoc } = await import('firebase/firestore')
    getDoc
      .mockRejectedValueOnce({ code: 'unauthenticated' })
      .mockRejectedValueOnce({ code: 'unauthenticated' })

    let ctx
    render(<AuthProvider><FetchProbe onReady={(a) => { ctx = a }} /></AuthProvider>)

    let profile
    await act(async () => { profile = await ctx.fetchUserProfile('u1') })

    expect(h.ensureAuthAttestation).toHaveBeenCalledTimes(1)
    expect(profile).toBe(null)
    expect(screen.getByTestId('issue').textContent).toBe('"unreadable"')
  })

  it('does not spend the attestation retry on an error unrelated to auth/App Check', async () => {
    const { getDoc } = await import('firebase/firestore')
    getDoc.mockRejectedValueOnce({ code: 'unavailable' })

    let ctx
    render(<AuthProvider><FetchProbe onReady={(a) => { ctx = a }} /></AuthProvider>)

    let profile
    await act(async () => { profile = await ctx.fetchUserProfile('u1') })

    expect(h.ensureAuthAttestation).not.toHaveBeenCalled()
    expect(profile).toBe(null)
    expect(screen.getByTestId('issue').textContent).toBe('"unreadable"')
  })
})

/* ── authSettled vs loading ──────────────────────────────────────────────────
   Two signals that look interchangeable and are not. `loading` answers "stop
   waiting, render something" and is ALSO cleared by the restoration watchdog —
   after 5s with no session hint, 30s with one — precisely so a slow cold start
   shows a page instead of hanging. In that window a returning learner is
   `loading === false` with `currentUser === null`.

   `authSettled` answers "this IS the answer" and is set only by
   `onAuthStateChanged`. Anything that FREEZES a per-user decision must wait for
   it; `useAssessmentEngineFlag`'s latch is the first such consumer, and gating
   it on `loading` would have committed a returning learner to the anonymous
   rollout bucket for the whole attempt. */

function SettleProbe() {
  const { loading, authSettled, authReady, currentUser } = useAuth()
  return (
    <span data-testid="settle">
      {JSON.stringify({ loading, authSettled, authReady, uid: currentUser?.uid ?? null })}
    </span>
  )
}
const readSettle = () => JSON.parse(screen.getByTestId('settle').textContent)

describe('AuthProvider authSettled', () => {
  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.snap.error = null
    h.signOut.mockClear()
    window.localStorage.clear()
  })

  it('starts false — nothing has been heard yet', () => {
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    expect(readSettle()).toEqual({ loading: true, authSettled: false, authReady: false, uid: null })
  })

  it('the WATCHDOG clears loading without settling auth', () => {
    // The state the engine flag's latch must not commit on. Driven through the
    // real timer the provider installs, so this fails if the watchdog is ever
    // rewired to set both.
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      act(() => { vi.advanceTimersByTime(31_000) })
      const state = readSettle()
      expect(state.loading).toBe(false)   // render something
      expect(state.authSettled).toBe(false) // but do not claim to know who
      expect(state.uid).toBe(null)
    } finally {
      vi.useRealTimers()
    }
  })

  it('the first auth event settles it, signed in or out', () => {
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    expect(readSettle().authSettled).toBe(true)
    expect(readSettle().uid).toBe('u1')
  })

  it('a signed-OUT answer settles it too — "nobody" is an answer', () => {
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    act(() => { h.onAuthCb.current(null) })
    expect(readSettle()).toEqual({ loading: false, authSettled: true, authReady: true, uid: null })
  })

  it('a late auth event after the watchdog still settles it', () => {
    // The correctable path: the watchdog gave up, then Firebase spoke.
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      act(() => { vi.advanceTimersByTime(31_000) })
      expect(readSettle().authSettled).toBe(false)
      act(() => { h.onAuthCb.current({ uid: 'late-1', getIdToken: vi.fn() }) })
      expect(readSettle()).toMatchObject({ authSettled: true, uid: 'late-1' })
    } finally {
      vi.useRealTimers()
    }
  })
})

/**
 * Profile repair vs. account deletion.
 *
 * The profile listener treats a missing `users/{uid}` as damage and repairs it
 * by calling `bootstrapUserProfile`. That is right for the case it was written
 * for — a signup whose profile write did not land — and was the client half of
 * the deletion bug: the purge deleted `users/{uid}` while the tab was still
 * signed in, this listener fired, and the callable wrote a fresh `learner`
 * profile back carrying the email we had been asked to erase.
 *
 * Both directions are pinned here, because the fix is only correct if it does
 * nothing at all when a deletion is NOT in flight.
 */
describe('AuthProvider profile repair during account deletion', () => {
  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.callable.mockClear()
    endAccountDeletion()
  })

  afterEach(() => { endAccountDeletion() })

  const vanish = async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    // The profile is there, then it is not — the shape of a purge.
    act(() => { h.snap.next({ exists: () => true, data: () => ({ role: 'learner' }) }) })
    await act(async () => { h.snap.next({ exists: () => false }) })
  }

  it('does NOT rebuild a profile that is being deleted on purpose', async () => {
    beginAccountDeletion()
    await vanish()
    expect(h.callable).not.toHaveBeenCalled()
    const f = JSON.parse(screen.getByTestId('flags').textContent)
    expect(f.hasProfile).toBe(false)
  })

  it('still repairs a genuinely missing profile when no deletion is in flight', async () => {
    await vanish()
    expect(h.callable).toHaveBeenCalledTimes(1)
  })

  it('resumes repairing once the deletion flag is cleared', async () => {
    beginAccountDeletion()
    endAccountDeletion()
    await vanish()
    expect(h.callable).toHaveBeenCalledTimes(1)
  })
})

/* ── sign-up and the missing-profile repair ──────────────────────────────────
   Firebase announces a new account before register() has written its profile.
   The repair used to answer that with bootstrapUserProfile, which could win the
   race and leave a teacher with a bare learner account. */
describe('AuthProvider profile repair during sign-up', () => {
  const user = { uid: 'new1', email: 't@example.com', emailVerified: false, getIdToken: vi.fn() }
  let api

  function ApiProbe() {
    api = useAuth()
    return null
  }

  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.callable.mockClear()
    setDoc.mockReset().mockResolvedValue(undefined)
    createUserWithEmailAndPassword.mockReset().mockImplementation(async () => {
      auth.currentUser = user
      h.onAuthCb.current(user)
      h.snap.next({ exists: () => false }) // nothing written yet
      return { user }
    })
  })

  afterEach(() => { auth.currentUser = null })

  it('leaves the profile to the sign-up, and the chosen role is what is written', async () => {
    render(<AuthProvider><Probe /><ApiProbe /></AuthProvider>)
    const calledAtWrite = []
    setDoc.mockImplementation(async (_ref, record) => {
      calledAtWrite.push(h.callable.mock.calls.length)
      h.snap.next({ exists: () => true, data: () => record })
    })

    await act(async () => { await api.register('t@example.com', 'pw', 'Mrs T', null, 'School', 'teacher') })

    expect(calledAtWrite).toEqual([0])
    expect(setDoc.mock.calls[0][1].role).toBe('teacher')
    expect(JSON.parse(screen.getByTestId('flags').textContent).isTeacher).toBe(true)
  })

  it('still repairs the profile when the sign-up could not write it', async () => {
    render(<AuthProvider><Probe /><ApiProbe /></AuthProvider>)
    setDoc.mockRejectedValue(new Error('offline'))

    await act(async () => { await api.register('t@example.com', 'pw', 'Mrs T').catch(() => null) })
    expect(h.callable).not.toHaveBeenCalled()
    await act(async () => { h.snap.next({ exists: () => false }) }) // the re-attached listener

    expect(h.callable).toHaveBeenCalledTimes(1)
  })

  it('says so on the credential when the sign-up email could not be sent, and still signs up', async () => {
    const { sendEmailVerification } = await import('firebase/auth')
    const down = async () => { throw Object.assign(new Error('down'), { code: 'functions/internal' }) }
    render(<AuthProvider><Probe /><ApiProbe /></AuthProvider>)
    let cred
    await act(async () => { cred = await api.register('t@example.com', 'pw', 'Mrs T') })
    expect(cred.verificationEmailSent).toBeUndefined()

    h.callable.mockImplementation(down)
    sendEmailVerification.mockImplementation(down)
    try {
      await act(async () => { cred = await api.register('t@example.com', 'pw', 'Mrs T') })
      expect(cred.user).toBe(user)
      expect(cred.verificationEmailSent).toBe(false)
    } finally {
      h.callable.mockReset().mockImplementation(() => Promise.resolve({ data: {} }))
      sendEmailVerification.mockReset()
    }
  })

  it('logout takes the push token off the account before the session ends', async () => {
    render(<AuthProvider><Probe /><ApiProbe /></AuthProvider>)
    auth.currentUser = user
    h.signOut.mockClear()
    h.releasePush.mockReset().mockImplementation(async () => { expect(h.signOut).not.toHaveBeenCalled() })

    await act(async () => { await api.logout() })

    expect(h.releasePush).toHaveBeenCalledWith('new1')
    expect(h.signOut).toHaveBeenCalledTimes(1)
  })
})

/* ── the session-restoration watchdog on a device that HAS a session ─────────
   Sentry PYTHON-K. Firebase Auth's IndexedDB persistence closes its database on
   `visibilitychange → hidden` and refuses to retry, so a tab hidden while auth
   is initialising leaves `_initializationPromise` rejected and `_isInitialized`
   false permanently. `registerStateListener` attaches its callback with a bare
   `.then()` — no rejection path — so `onAuthStateChanged` NEVER fires, and
   `notifyAuthListeners` is gated behind `_isInitialized` so no later sign-in
   can revive it either.

   The watchdog is the only thing that runs in that state. Dropping the loading
   gate there leaves `loading === false && currentUser === null`, which
   ProtectedRoute reads as "genuinely signed out" and redirects to /login —
   logging out a user whose session was fine. On a hinted device it must
   RELOAD instead, which is the only way to re-drive Firebase's init. */

describe('AuthProvider restoration watchdog — hinted device recovery', () => {
  let reload
  let realLocation
  let visibility

  beforeEach(() => {
    h.onAuthCb.current = null
    // These spies live at module scope, so without an explicit reset a test
    // asserting on call COUNTS inherits every call the previous ones made.
    h.reportAuthInitFailure.mockClear()
    h.setAuthStateTag.mockClear()
    window.localStorage.clear()
    window.sessionStorage.clear()
    visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    })
    reload = vi.fn()
    realLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...realLocation, reload },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: realLocation,
    })
    delete document.visibilityState
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  // 31s for the watchdog itself, then the full 1s + 3s + 8s retry ladder before
  // any terminal verdict is reachable. `advanceTimersByTimeAsync` rather than
  // the sync form because each rung awaits a probe, and a sync advance would
  // step the clock past timers that had not been scheduled yet — the ladder
  // would appear to stall at rung one.
  const WATCHDOG_MS = 31_000
  const LADDER_MS = 1_000 + 3_000 + 8_000
  const runWatchdog = async ({ ms = WATCHDOG_MS + LADDER_MS + 1_000 } = {}) => {
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
    } finally {
      vi.useRealTimers()
    }
  }

  it('reloads instead of presenting the user as signed out', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    await runWatchdog()
    expect(reload).toHaveBeenCalledTimes(1)
    // Critically it must NOT have revealed: loading:false + uid:null is exactly
    // what ProtectedRoute turns into a redirect to /login.
    expect(readSettle().loading).toBe(true)
    expect(readSettle().authSettled).toBe(false)
  })

  it('spends the reload only once — a second failure reveals instead of looping', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    window.sessionStorage.setItem('auth:initRecoveryAttempted', '1')
    await runWatchdog()
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().loading).toBe(false)
  })

  it('defers the reload while the tab is hidden, then recovers on return', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    visibility = 'hidden'
    await runWatchdog()
    // Reloading a hidden tab re-runs init in the very conditions that break it.
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().loading).toBe(true)

    visibility = 'visible'
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  // ── The backoff ladder ─────────────────────────────────────────────────
  it('retries three times before it will call the session wedged', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    // Stop inside the final 8s rung: all three retries have been scheduled and
    // reported, and NOTHING has been concluded — the loader still holds, the
    // session is untouched, and no reload has been spent.
    await runWatchdog({ ms: 31_000 + 1_000 + 3_000 })
    expect(reload).not.toHaveBeenCalled()
    expect(h.signOut).not.toHaveBeenCalled()
    expect(readSettle().loading).toBe(true)
    expect(readSettle().authReady).toBe(false)
    const actions = h.reportAuthInitFailure.mock.calls.map(([arg]) => arg.action)
    expect(actions).toEqual(['retry', 'retry', 'retry'])
    // The ladder climbs 1s → 3s → 8s, so the third rung is reported at 34s and
    // does not resolve until 42s. Until then there is no verdict to file.
    expect(h.setAuthStateTag).not.toHaveBeenCalledWith('wedged')
  })

  it('keeps the stored session hint across every retry', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    await runWatchdog({ ms: 31_000 + 1_000 })
    // The hint is what tells the NEXT load there is a session worth waiting
    // for. Dropping it mid-ladder would turn a recoverable failure into a
    // silent logout on the following visit.
    expect(window.localStorage.getItem('auth:hasSession')).toBe('1')
    expect(h.signOut).not.toHaveBeenCalled()
  })

  it('reports wedged only after the whole ladder has failed', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    await runWatchdog()
    expect(h.setAuthStateTag).toHaveBeenCalledWith('wedged')
    const actions = h.reportAuthInitFailure.mock.calls.map(([arg]) => arg.action)
    expect(actions.slice(0, 3)).toEqual(['retry', 'retry', 'retry'])
    // The terminal verdict comes last, and exactly once.
    expect(actions.filter((a) => a === 'reload')).toHaveLength(1)
    expect(actions).toHaveLength(4)
  })

  it('never runs the ladder for a device with no session', async () => {
    // A signed-out visitor has nothing to rescue; 12s of retries in front of
    // the public pages would be a regression, not a fix.
    await runWatchdog()
    expect(h.reportAuthInitFailure).not.toHaveBeenCalled()
    expect(readSettle().loading).toBe(false)
  })

  it('never reloads a device with no session — nothing to rescue', async () => {
    await runWatchdog()
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().loading).toBe(false)
  })

  it('a real auth event returns the reload to the tab for a later episode', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    window.sessionStorage.setItem('auth:initRecoveryAttempted', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    expect(window.sessionStorage.getItem('auth:initRecoveryAttempted')).toBe(null)
  })
})

/* ── the fast path, and the telemetry that made this bug hard to triage ──────
   Two follow-ups to the PYTHON-K fix.

   1. LATENCY. The watchdog is a backstop, not a detector: a hinted device
      waited 30 s before recovering. Firebase's wedged init surfaces as an
      unhandled rejection immediately, so the rejection is the trigger and the
      preconditions (hint + unresolved + hid-during-init) are the evidence —
      deliberately NOT the error message, which would bind us to one SDK
      version's wording and go quietly dead when it changed.

   2. TRIAGE. `setSentryUser` is only called from the auth callback this bug
      prevents, so the issue reported "Users impacted: 0" for eight days while
      it was logging people out. The failure now reports itself. */

describe('AuthProvider auth-init fast path + telemetry', () => {
  let reload
  let realLocation
  let visibility

  beforeEach(() => {
    h.onAuthCb.current = null
    h.setAuthStateTag.mockClear()
    h.reportAuthInitFailure.mockClear()
    window.localStorage.clear()
    window.sessionStorage.clear()
    visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true, get: () => visibility,
    })
    reload = vi.fn()
    realLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true, writable: true, value: { ...realLocation, reload },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true, writable: true, value: realLocation,
    })
    delete document.visibilityState
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  const hide = () => {
    visibility = 'hidden'
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  const show = () => {
    visibility = 'visible'
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  // A bare Event is enough precisely because nothing inspects the reason.
  const reject = () => act(() => { window.dispatchEvent(new Event('unhandledrejection')) })

  it('recovers on the rejection instead of waiting out the 30s watchdog', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    hide()
    reject()
    // Still hidden, so it defers rather than reloading a background tab.
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().loading).toBe(true)
    // The user comes back — and it recovers immediately, no timers advanced.
    show()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('recovers immediately when the page is already visible again', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    hide()
    show()
    reject()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('ignores a rejection when the page never hid — not this failure', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    reject()
    expect(reload).not.toHaveBeenCalled()
    expect(h.reportAuthInitFailure).not.toHaveBeenCalled()
  })

  it('ignores a rejection on a device with no session', () => {
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    hide()
    reject()
    show()
    expect(reload).not.toHaveBeenCalled()
    expect(h.reportAuthInitFailure).not.toHaveBeenCalled()
  })

  it('stops listening once auth speaks, so a later rejection is inert', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    hide()
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    reject()
    show()
    expect(reload).not.toHaveBeenCalled()
  })

  it('tags auth as unresolved on mount and resolved once Firebase speaks', () => {
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    expect(h.setAuthStateTag).toHaveBeenCalledWith('unresolved')
    act(() => { h.onAuthCb.current(null) })
    expect(h.setAuthStateTag).toHaveBeenCalledWith('resolved')
  })

  it('reports the failure to Sentry with the context triage needed', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    hide()
    reject()
    expect(h.setAuthStateTag).toHaveBeenCalledWith('wedged')
    expect(h.reportAuthInitFailure).toHaveBeenCalledTimes(1)
    expect(h.reportAuthInitFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'defer', viaFastPath: true, documentHidden: true, hidDuringInit: true,
      }),
    )
  })

  it('reports once per episode, not once per path that reaches the same verdict', () => {
    window.localStorage.setItem('auth:hasSession', '1')
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      hide()
      reject()
      reject()
      act(() => { vi.advanceTimersByTime(31_000) })
      expect(h.reportAuthInitFailure).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does NOT report a slow signed-out cold start — that is ordinary', () => {
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      act(() => { vi.advanceTimersByTime(31_000) })
      expect(readSettle().loading).toBe(false)
      expect(h.reportAuthInitFailure).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

// ── Action identity ────────────────────────────────────────────────────────
// 219 files call useAuth(). An action with a fresh identity on every render is
// unusable in a consumer's dependency array — an `useEffect(…, [logout])`
// re-fires on every auth render — so the memoisation of these actions is a
// contract, not an optimisation detail, and it regresses silently the moment
// someone converts one back to a plain `function` declaration.
//
// The second test is the more important one: the two actions that close over
// the `currentUser` STATE must NOT be stable across a user change. Freezing
// them would be a stale closure over the previous account, and
// updateProfileFields WRITES to users/{uid} — so the bug would be one account's
// fields landing on another's document.
describe('AuthProvider action identity', () => {
  function IdentityProbe({ seen }) {
    const a = useAuth()
    seen.push({
      login: a.login,
      logout: a.logout,
      register: a.register,
      resetPassword: a.resetPassword,
      loginWithGoogle: a.loginWithGoogle,
      refreshProfile: a.refreshProfile,
      updateProfileFields: a.updateProfileFields,
    })
    return null
  }

  it('session-independent actions keep one identity across auth re-renders', () => {
    const seen = []
    render(<AuthProvider><IdentityProbe seen={seen} /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    act(() => { h.snap.next({ exists: () => true, data: () => ({ role: 'learner' }) }) })

    expect(seen.length).toBeGreaterThan(1)
    const first = seen[0]
    for (const key of ['login', 'logout', 'register', 'resetPassword', 'loginWithGoogle']) {
      for (const render_ of seen) {
        expect(render_[key], `${key} identity changed between renders`).toBe(first[key])
      }
    }
  })

  it('actions that close over the signed-in user are rebuilt when the user changes', () => {
    const seen = []
    render(<AuthProvider><IdentityProbe seen={seen} /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    const afterFirstUser = seen[seen.length - 1]
    act(() => { h.onAuthCb.current({ uid: 'u2', getIdToken: vi.fn() }) })
    const afterSecondUser = seen[seen.length - 1]

    expect(afterSecondUser.updateProfileFields).not.toBe(afterFirstUser.updateProfileFields)
    expect(afterSecondUser.refreshProfile).not.toBe(afterFirstUser.refreshProfile)
  })
})

describe('AuthProvider — a session the SDK gave up on but the guard kept', () => {
  let reload
  let realLocation

  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
    h.snap.error = null
    h.signOut.mockClear()
    h.reportAuthInitFailure.mockClear()
    h.disarmGuard.mockReturnValue({ preserved: false, verdict: null })
    window.localStorage.clear()
    window.sessionStorage.clear()
    reload = vi.fn()
    realLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...realLocation, reload },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: realLocation,
    })
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  // Firebase deletes the persisted user on any boot-check failure that is not a
  // rejected fetch — a rate limit, a 5xx, an attestation refusal. It then
  // reports `user === null`, which is indistinguishable from a real sign-out.
  // This is the whole bug: revealing that as signed out is what bounced a
  // working account to /login on every reload.
  const bootWithRescue = async (verdict = 'infrastructural') => {
    window.localStorage.setItem('auth:hasSession', '1')
    h.disarmGuard.mockReturnValue({ preserved: true, verdict })
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      await act(async () => { h.onAuthCb.current(null) })
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    } finally {
      vi.useRealTimers()
    }
  }

  it('re-drives initialisation instead of presenting the user as signed out', async () => {
    await bootWithRescue()
    expect(reload).toHaveBeenCalledTimes(1)
    // The loader must still be up. loading:false + uid:null is exactly the pair
    // ProtectedRoute turns into a redirect to /login.
    expect(readSettle().loading).toBe(true)
    expect(readSettle().authSettled).toBe(false)
  })

  it('keeps the session hint, so the next load still knows to wait', async () => {
    await bootWithRescue()
    expect(window.localStorage.getItem('auth:hasSession')).toBe('1')
  })

  it('files the rescue as its own event, naming the verdict', async () => {
    await bootWithRescue('infrastructural')
    expect(h.reportAuthInitFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'session-rescued',
        errorCode: 'boot-verdict-infrastructural',
      }),
    )
  })

  it('reloads a bounded number of times — a condition that outlives the ladder must not loop', async () => {
    // The count the earlier attempts recorded is still in sessionStorage,
    // exactly as it would be on the reloaded page, and the ladder is spent.
    window.sessionStorage.setItem('auth:sessionRescueAttempts', '2')
    await bootWithRescue()
    expect(reload).not.toHaveBeenCalled()
    // …and it falls through to the ordinary signed-out reveal rather than
    // holding the loader forever.
    expect(readSettle().authSettled).toBe(true)
    expect(readSettle().uid).toBe(null)
  })

  it('climbs the ladder rather than giving up after the first attempt', async () => {
    // One rung already spent. The second is 6s, so the 2s the harness advances
    // must NOT have reloaded yet — and must not have revealed either.
    window.sessionStorage.setItem('auth:sessionRescueAttempts', '1')
    await bootWithRescue()
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().authSettled).toBe(false)
    expect(readSettle().loading).toBe(true)
    expect(window.sessionStorage.getItem('auth:sessionRescueAttempts')).toBe('2')
  })

  it('reports the exhaustion that actually loses the session', async () => {
    // The moment a valid session becomes a trip to /login. It used to be a bare
    // console.warn — the only outcome in this path with no telemetry, which is
    // why triage saw the rescues that succeeded and never the ones that did not.
    window.sessionStorage.setItem('auth:sessionRescueAttempts', '2')
    await bootWithRescue()
    expect(h.reportAuthInitFailure).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'session-rescue-exhausted' }),
    )
  })

  // ── THE REGRESSION ────────────────────────────────────────────────────────
  // The wedge recovery (onAuthStateChanged never fires) and this rescue (it
  // fires with user === null after a failed boot check) are different failures,
  // and they shared ONE single-use flag. The wedge reloads WITHOUT that callback
  // ever running, and the flag is only cleared from inside it — so it survived
  // into the next load and this rescue read a spent attempt that was never its
  // own. It was then refused, fell through, and set authReady with
  // currentUser === null, which every route guard correctly turns into /login.
  // The session blob was still on disk and had never been rejected by anyone.
  it("is not denied its rescue by the wedge recovery's spent reload", async () => {
    window.sessionStorage.setItem('auth:initRecoveryAttempted', '1')
    await bootWithRescue()
    expect(reload).toHaveBeenCalledTimes(1)
    // Above all: it must NOT have revealed. loading:false + uid:null is exactly
    // the pair ProtectedRoute turns into a redirect to /login.
    expect(readSettle().authSettled).toBe(false)
    expect(readSettle().loading).toBe(true)
  })

  it("does not spend the wedge recovery's reload either", async () => {
    // The same interference in the other direction: a tab that rescued must
    // still have its wedge reload for a later, different failure.
    await bootWithRescue()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem('auth:initRecoveryAttempted')).toBe(null)
  })

  it('returns both budgets to the tab once auth actually settles', async () => {
    window.sessionStorage.setItem('auth:initRecoveryAttempted', '1')
    window.sessionStorage.setItem('auth:sessionRescueAttempts', '1')
    window.localStorage.setItem('auth:hasSession', '1')
    render(<AuthProvider><SettleProbe /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', emailVerified: true, getIdToken: vi.fn() }) })
    expect(window.sessionStorage.getItem('auth:initRecoveryAttempted')).toBe(null)
    expect(window.sessionStorage.getItem('auth:sessionRescueAttempts')).toBe(null)
  })

  it('does nothing when the guard rescued nothing', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      await act(async () => { h.onAuthCb.current(null) })
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    } finally {
      vi.useRealTimers()
    }
    // A genuine sign-out. Reloading here would make "Log out" impossible.
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().authSettled).toBe(true)
    expect(window.localStorage.getItem('auth:hasSession')).toBe(null)
  })

  it('never holds a signed-in user back', async () => {
    window.localStorage.setItem('auth:hasSession', '1')
    h.disarmGuard.mockReturnValue({ preserved: true, verdict: 'infrastructural' })
    vi.useFakeTimers()
    try {
      render(<AuthProvider><SettleProbe /></AuthProvider>)
      await act(async () => { h.onAuthCb.current({ uid: 'u1', emailVerified: true, getIdToken: vi.fn() }) })
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    } finally {
      vi.useRealTimers()
    }
    expect(reload).not.toHaveBeenCalled()
    expect(readSettle().uid).toBe('u1')
  })
})

describe('AuthProvider resendVerificationEmail — ZedExams Support first, Firebase as backup', () => {
  function ProbeResend({ onResult }) {
    const a = useAuth()
    return (
      <button onClick={() => a.resendVerificationEmail().then(
        (r) => onResult({ ok: r }),
        (e) => onResult({ err: e }),
      )}>resend</button>
    )
  }

  async function resendWith(callableImpl) {
    const { auth } = await import('../firebase/config')
    const { sendEmailVerification } = await import('firebase/auth')
    sendEmailVerification.mockClear()
    h.callable.mockReset()
    h.callable.mockImplementation(callableImpl)
    const user = { uid: 'u1', emailVerified: false, getIdToken: vi.fn() }
    auth.currentUser = user
    let result = null
    render(<AuthProvider><ProbeResend onResult={(r) => { result = r }} /></AuthProvider>)
    act(() => { h.onAuthCb.current(user) })
    await act(async () => { screen.getByText('resend').click() })
    auth.currentUser = null
    const out = { result, firebaseCalls: sendEmailVerification.mock.calls.length }
    h.callable.mockReset()
    h.callable.mockImplementation(() => Promise.resolve({ data: {} }))
    return out
  }

  beforeEach(() => {
    h.onAuthCb.current = null
    h.snap.next = null
  })

  it('sends from support and does not also send Firebase’s email', async () => {
    const { result, firebaseCalls } = await resendWith(() => Promise.resolve({ data: { status: 'sent' } }))
    expect(result).toEqual({ ok: 'support' })
    expect(firebaseCalls).toBe(0)
  })

  it('falls back to Firebase’s email when our send fails', async () => {
    const err = Object.assign(new Error('Could not send'), { code: 'functions/internal' })
    const { result, firebaseCalls } = await resendWith(() => Promise.reject(err))
    expect(result).toEqual({ ok: 'firebase' })
    expect(firebaseCalls).toBe(1)
  })

  it('does NOT fall back on our own rate limit, so a tap never sends two emails', async () => {
    const err = Object.assign(new Error('Please wait a minute'), { code: 'functions/resource-exhausted' })
    const { result, firebaseCalls } = await resendWith(() => Promise.reject(err))
    expect(result.err).toBe(err)
    expect(firebaseCalls).toBe(0)
  })
})

/* ── a Google login is not an account yet ────────────────────────────────────
   Google makes the login before anybody has asked "learner or teacher?" and
   the birthday. Nothing may be written, or repaired into a learner, until they
   have answered, however long that takes. */
describe('AuthProvider — a new person who signs in with Google', () => {
  let api
  let claims
  const user = {
    uid: 'g1', email: 'chola@gmail.com', displayName: 'Chola', emailVerified: true,
    providerData: [{ providerId: 'google.com' }],
    getIdToken: vi.fn(() => Promise.resolve('tok')),
    getIdTokenResult: vi.fn(() => Promise.resolve({ claims })),
  }
  function ApiProbe() { api = useAuth(); return null }
  const missing = { exists: () => false }
  const start = () => { render(<AuthProvider><ApiProbe /></AuthProvider>) }
  const comeBack = async () => {
    start()
    auth.currentUser = user
    act(() => { h.onAuthCb.current(user) })
    await act(async () => { h.snap.next(missing) })
  }

  beforeEach(() => {
    claims = { role: 'learner' } // what the server gives every new login
    h.callable.mockReset().mockImplementation(() => Promise.resolve({ data: {} }))
    getDoc.mockReset().mockResolvedValue(missing)
    getDocFromServer.mockReset().mockResolvedValue(missing)
    setDoc.mockReset().mockResolvedValue(undefined)
    signInWithPopup.mockReset().mockImplementation(async () => {
      auth.currentUser = user
      h.onAuthCb.current(user)
      h.snap.next(missing)
      return { user }
    })
  })
  afterEach(() => { auth.currentUser = null })

  it('the sign-in page writes nothing, and says they must join', async () => {
    start()
    let cred
    await act(async () => { cred = await api.loginWithGoogle() })
    expect(cred.needsSignUp).toBe(true)
    await act(async () => { h.snap.next(missing) }) // the re-attached listener
    expect(api.profileIssue).toBe('join')
    expect(setDoc).not.toHaveBeenCalled()
    expect(h.callable).not.toHaveBeenCalled()
  })

  it.each([
    ['a learner with no birthday', { role: 'learner', onboarding: {} }],
    ['a teacher without the 18+ tick', { role: 'teacher', onboarding: { ageConfirmed18Plus: false } }],
  ])('never writes %s', async (_who, answers) => {
    start()
    await act(async () => { await api.loginWithGoogle(answers) })
    expect(setDoc).not.toHaveBeenCalled()
    await act(async () => { await api.finishGoogleSignUp(answers).catch(() => null) })
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('a refresh, or coming back days later, still asks and never repairs', async () => {
    await comeBack()
    expect(api.profileIssue).toBe('join')
    expect(h.callable).not.toHaveBeenCalled()
    let profile
    await act(async () => { profile = await api.ensureUserProfile(user) })
    expect(profile).toBeNull()
    expect(h.callable).not.toHaveBeenCalled()
  })

  it('asks again when they use another account and then come back to this one', async () => {
    h.disarmGuard.mockReturnValue({ preserved: false, verdict: null })
    await comeBack()
    auth.currentUser = null
    act(() => { h.onAuthCb.current(null) })
    expect(api.profileIssue).toBeNull()
    auth.currentUser = user
    act(() => { h.onAuthCb.current(user) })
    await act(async () => { h.snap.next(missing) })
    expect(api.profileIssue).toBe('join')
  })

  it('writes the account they described once they have answered', async () => {
    await comeBack()
    setDoc.mockImplementation(async (_ref, record) => { h.snap.next({ exists: () => true, data: () => record }) })
    let outcome
    await act(async () => {
      outcome = await api.finishGoogleSignUp({ role: 'learner', onboarding: { dob: '2014-03-14', dobSource: 'typed' } })
    })
    expect(outcome).toBe('created')
    expect(setDoc.mock.calls[0][1]).toMatchObject({ role: 'learner', dob: '2014-03-14', isMinor: true })
    expect(api.profileIssue).toBeNull()
    expect(api.userProfile.role).toBe('learner')
  })

  it('leaves an account that is already there alone', async () => {
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ role: 'teacher' }) })
    start()
    let cred
    await act(async () => { cred = await api.loginWithGoogle({ role: 'learner', onboarding: { dob: '2014-03-14' } }) })
    expect(cred).toMatchObject({ isNewAccount: false, needsSignUp: false })
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('still repairs a teacher or admin whose profile was lost', async () => {
    claims = { role: 'teacher' }
    await comeBack()
    expect(h.callable).toHaveBeenCalledTimes(1)
  })

  it('with no internet it decides nothing', async () => {
    getDocFromServer.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }))
    await comeBack()
    expect(api.profileIssue).toBe('unreadable')
    expect(h.callable).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
  })
})

describe('AuthProvider — an email confirmed while the app was closed', () => {
  it.each([[false, 1], [true, 0]])('token says %s: asks for a new one %i times', async (inToken, times) => {
    render(<AuthProvider><span /></AuthProvider>)
    const user = {
      uid: 'u1', emailVerified: true, getIdToken: vi.fn(() => Promise.resolve('t')),
      getIdTokenResult: vi.fn(() => Promise.resolve({ claims: { email_verified: inToken } })),
    }
    await act(async () => { h.onAuthCb.current(user) })
    expect(user.getIdToken.mock.calls.filter(([force]) => force === true)).toHaveLength(times)
  })
})

describe('AuthProvider — why an account was signed out', () => {
  let api
  function ApiProbe() { api = useAuth(); return null }
  const arrive = (profile) => {
    render(<AuthProvider><ApiProbe /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    act(() => { h.snap.next({ exists: () => true, data: () => profile }) })
  }
  beforeEach(() => { sessionStorage.clear() })
  afterEach(() => { sessionStorage.clear() })

  it.each([
    ['suspended', { role: 'learner', status: 'suspended' }],
    ['deleted', { role: 'learner', status: 'deleted' }],
    ['declined', { role: 'learner', status: 'suspended', guardian: { consentStatus: 'denied' } }],
  ])('keeps "%s" for the sign-in page, through a refresh, with no browser alert', (reason, profile) => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    arrive(profile)
    expect(api.accountBlocked).toBe(reason)
    expect(sessionStorage.getItem('auth:accountBlocked')).toBe(reason)
    expect(alert).not.toHaveBeenCalled()
    alert.mockRestore()
  })

  // The phone's own copy answers first and may be days old.
  const savedCopy = async (profile, server) => {
    if (server instanceof Error) getDocFromServer.mockReset().mockRejectedValue(server)
    else getDocFromServer.mockReset().mockResolvedValue({ exists: () => true, data: () => server })
    h.signOut.mockClear()
    render(<AuthProvider><ApiProbe /></AuthProvider>)
    act(() => { h.onAuthCb.current({ uid: 'u1', getIdToken: vi.fn() }) })
    await act(async () => { h.snap.next({ exists: () => true, data: () => profile, metadata: { fromCache: true } }) })
  }

  it('lets in an account the phone remembers as paused but the server has let back in', async () => {
    await savedCopy({ role: 'teacher', status: 'suspended' }, { role: 'teacher', status: 'active' })
    expect(h.signOut).not.toHaveBeenCalled()
    expect(api.userProfile).toMatchObject({ role: 'teacher', status: 'active' })
    expect(api.accountBlocked).toBeNull()
  })

  it.each([
    ['the server agrees', { role: 'learner', status: 'suspended' }],
    ['the server cannot be reached', Object.assign(new Error('offline'), { code: 'unavailable' })],
  ])('still turns it away when %s', async (_when, server) => {
    await savedCopy({ role: 'learner', status: 'suspended' }, server)
    expect(h.signOut).toHaveBeenCalledTimes(1)
    expect(api.accountBlocked).toBe('suspended')
    expect(api.userProfile).toBeNull()
  })

  it('has signed a blocked account out by the time the sign-in page gets its profile', async () => {
    render(<AuthProvider><ApiProbe /></AuthProvider>)
    const user = { uid: 'u1', getIdToken: vi.fn() }
    auth.currentUser = user
    getDoc.mockReset().mockResolvedValue({ exists: () => true, data: () => ({ role: 'learner', status: 'suspended', guardian: { consentStatus: 'denied' } }) })
    h.signOut.mockImplementationOnce(async () => { auth.currentUser = null })
    await act(async () => { await api.ensureUserProfile(user) })
    expect(auth.currentUser).toBeNull()
    expect(api.accountBlocked).toBe('declined')
    expect(api.userProfile).toBeNull()
  })

  it('forgets it when an account that may come in signs in', () => {
    sessionStorage.setItem('auth:accountBlocked', 'suspended')
    arrive({ role: 'learner' })
    expect(api.accountBlocked).toBeNull()
    expect(sessionStorage.getItem('auth:accountBlocked')).toBeNull()
  })
})

// On a slow connection Firebase hands over the person saved on the device
// before the server has confirmed them (the boot limit in authSessionGuard).
describe('AuthProvider: opened before the server confirmed the session', () => {
  let user
  let api
  let quiet

  function ApiProbe() {
    api = useAuth()
    return null
  }
  const profile = { exists: () => true, data: () => ({ role: 'learner' }), metadata: { fromCache: true } }
  const denied = Object.assign(new Error('denied'), { code: 'permission-denied' })
  const after = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  beforeEach(() => {
    vi.useFakeTimers()
    h.signOut.mockReset().mockResolvedValue()
    quiet = ['warn', 'error'].map((level) => vi.spyOn(console, level).mockImplementation(() => {}))
    h.ensureAuthAttestation.mockReset().mockResolvedValue({ ok: true })
    h.disarmGuard.mockReset().mockReturnValue({ preserved: false, verdict: null, unverified: true })
    user = {
      uid: 'u1',
      emailVerified: false,
      getIdToken: vi.fn(() => Promise.resolve('token')),
      reload: vi.fn(() => Promise.resolve()),
    }
    auth.currentUser = user
  })
  afterEach(() => {
    vi.useRealTimers()
    for (const spy of quiet) spy.mockRestore()
    auth.currentUser = null
    h.disarmGuard.mockReset().mockReturnValue({ preserved: false, verdict: null })
  })

  const open = async () => {
    render(<AuthProvider><ApiProbe /></AuthProvider>)
    await act(async () => { h.onAuthCb.current(user) })
    await act(async () => { h.snap.next(profile) })
  }

  it('shows them their page at once and finishes the check in the background', async () => {
    user.reload.mockImplementation(async () => { user.emailVerified = true })
    await open()
    expect(api.loading).toBe(false)
    expect(api.userProfile.role).toBe('learner')
    expect(user.reload).not.toHaveBeenCalled()

    await after(2_000)
    expect(h.ensureAuthAttestation).toHaveBeenCalled()
    expect(user.reload).toHaveBeenCalledTimes(1)
    expect(api.emailVerified).toBe(true)
    await after(120_000)
    expect(user.reload).toHaveBeenCalledTimes(1)
  })

  it('does not call two-step sign-in off before the server has said so', async () => {
    user.reload.mockImplementation(async () => { user.factors = [{ uid: 'totp' }] })
    await open()
    expect(api.mfaEnrolled).toBe(false)
    expect(api.mfaUnknown).toBe(true)
    await after(2_000)
    expect(api.mfaEnrolled).toBe(true)
    expect(api.mfaUnknown).toBe(false)
  })

  it('says two-step sign-in is off once the server confirms there is none', async () => {
    await open()
    await after(2_000)
    expect(api.mfaEnrolled).toBe(false)
    expect(api.mfaUnknown).toBe(false)
  })

  it('keeps asking, a few times, while the network cannot answer', async () => {
    user.reload.mockRejectedValue(Object.assign(new Error('net'), { code: 'auth/network-request-failed' }))
    await open()
    await after(300_000)
    expect(user.reload).toHaveBeenCalledTimes(4)
    expect(h.signOut).not.toHaveBeenCalled()
    expect(api.userProfile.role).toBe('learner')
  })

  it('ends a session the server rejects', async () => {
    user.reload.mockRejectedValue(Object.assign(new Error('gone'), { code: 'auth/user-disabled' }))
    await open()
    await after(2_000)
    expect(h.signOut).toHaveBeenCalledTimes(1)
    expect(api.userProfile).toBeNull()
  })

  it('leaves a session Firebase did confirm alone', async () => {
    h.disarmGuard.mockReturnValue({ preserved: false, verdict: 'ok', unverified: false })
    await open()
    await after(120_000)
    expect(user.reload).not.toHaveBeenCalled()
  })

  it('keeps the page they are reading when the first live read is refused, then reads again', async () => {
    user.reload.mockRejectedValue(Object.assign(new Error('net'), { code: 'auth/network-request-failed' }))
    await open()
    // Refused, a fresh token, refused again: this used to replace the page.
    await act(async () => { await h.snap.error(denied) })
    await act(async () => { await h.snap.error(denied) })
    expect(api.userProfile.role).toBe('learner')
    expect(api.profileIssue).toBeNull()

    const before = h.snap.next
    await after(5_000)
    expect(h.snap.next).not.toBe(before)
    await act(async () => { h.snap.next({ ...profile, data: () => ({ role: 'learner', grade: 7 }), metadata: { fromCache: false } }) })
    expect(api.userProfile.grade).toBe(7)
  })

  it('says it could not load the account once every retry is refused', async () => {
    user.reload.mockRejectedValue(Object.assign(new Error('net'), { code: 'auth/network-request-failed' }))
    await open()
    await act(async () => { await h.snap.error(denied) })
    for (const ms of [5_000, 15_000, 30_000]) {
      await act(async () => { await h.snap.error(denied) })
      expect(api.profileIssue).toBeNull()
      await after(ms)
    }
    // Half a minute on, one more fresh token is tried first.
    await act(async () => { await h.snap.error(denied) })
    await act(async () => { await h.snap.error(denied) })
    expect(api.profileIssue).toBe('unreadable')
  })
})
