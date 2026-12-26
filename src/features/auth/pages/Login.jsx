import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { fetchSignInMethodsForEmail, signOut } from 'firebase/auth'
import { Mail, Eye, EyeOff } from 'lucide-react'
import { useAuth, SESSION_EXPIRED_KEY, hasAuthSessionHint } from '../../../contexts/AuthContext'
import { auth, assertAuthAttested, warmAuthAttestation } from '../../../firebase/config'
import { isLearnerOnlyPath, resolvePostAuthPath, returnLocationFromSearch } from '../../../utils/navigation'
import { previousPathFor, readHistoryIdx, stepBack } from '../../../shared/utils/navHistoryCore.js'
import { useBackTo, useGoUp } from '../../../shared/hooks/useGoBack'
import { clearReturnTo, joinLink, rememberReturnTo } from '../../../utils/returnTo'
import { isWithinVerificationGrace, needsEmailVerification as userNeedsVerification } from '../../../utils/verification'
import { friendlyAuthMessage } from '../../../utils/friendlyErrors'
import { assessAction, shouldBlock } from '../../../utils/recaptcha'
import { getResolver } from '../../../services/adminMfa'
import { isMfaRequiredError } from '../../../utils/mfaErrors'
import { signInReason } from '../lib/signInReason'
import MfaChallenge from '../components/MfaChallenge'
import AuthShell, { AUTH_INPUT_CLASS, AUTH_LABEL_CLASS } from '../components/AuthShell'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import GoogleSignInButton from '../components/GoogleSignInButton'
import AuthDivider from '../components/AuthDivider'
import SecurityReassurance from '../components/SecurityReassurance'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import FullScreenLoader from '../../../shared/components/FullScreenLoader'
import SupportLinks from '../../../shared/components/SupportLinks'

// Auth-error copy now lives centrally in src/utils/friendlyErrors.js
// (friendlyAuthMessage) so Login + Register share one source of truth — see
// that module for the full per-code map, including the native Google
// sign-in failure modes surfaced from AuthContext.signInWithGoogleNative.

// Firebase silently replaces an email/password account's password provider
// with Google's when the email was unverified and the same Google email is
// later used to sign in. After that, the password no longer works. When a
// password sign-in fails, look up which providers actually exist for the
// email so we can tell the user to use Google or reset to set a new password.
const PASSWORD_FAILURE_CODES = new Set([
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/user-not-found',
])

async function diagnosePasswordFailure(email) {
  const trimmed = email.trim()
  if (!trimmed) return null
  try {
    const methods = await fetchSignInMethodsForEmail(auth, trimmed)
    if (!methods || methods.length === 0) return null
    const hasPassword = methods.includes('password')
    // `methods` is Firebase's array of provider IDs; 'google.com' here is the
    // GoogleAuthProvider.PROVIDER_ID constant, not a URL. Compare each entry
    // with exact equality so this can never degrade into a substring match.
    const hasGoogle = methods.some((method) => method === 'google.com')
    if (hasGoogle && !hasPassword) {
      return 'This email signs in with Google. Use "Continue with Google" above, or click "Forgot password?" to set up a password.'
    }
  } catch {
    /* enumeration protection or network error — fall back to default copy */
  }
  return null
}

// Why an account cannot come in (AuthContext's accountBlocked, or Firebase's
// own auth/user-disabled).
const BLOCKED_WORDS = {
  suspended: 'This account is paused, so you cannot sign in with it. Message us and we will help.',
  deleted: 'This account is closed. If that is a mistake, message us and we will help.',
  declined: 'Your grown-up said no to this account. Ask them to message us if that was a mistake.',
}

/** Pages a signed-out person is sent here from, besides the learner-only ones. */
const NEEDS_SIGN_IN = /^\/(?:profile|settings|my-subscription|offline)(?:[/?#]|$)/

// Shared with sign up (AuthShell), so the two doors keep one look.
const INPUT_CLASS = AUTH_INPUT_CLASS
const LABEL_CLASS = AUTH_LABEL_CLASS

export default function Login() {
  const {
    login, loginWithGoogle, resetPassword, ensureUserProfile,
    currentUser, userProfile, authReady, profileIssue, accountBlocked,
    needsEmailVerification,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // Where to send the user after sign-in. A route guard that bounced them
  // here stashes the page they were trying to open in location.state.from —
  // honour it so a refresh of /teacher/quiz-studio lands back on
  // /teacher/quiz-studio, not the generic dashboard. Falls back to the
  // role landing page when they came to /login directly, and ALSO when the
  // stashed page belongs to a portal this account can't open: the stash
  // records what the browser asked for, so a teacher following a learner's
  // /notes/:id link would otherwise be signed in and dropped on a learner
  // route. resolvePostAuthPath discards those.
  //
  // A plain link to /login (a past paper, the leaderboards) carries no router
  // state, so it names the page in `?next=` / `?redirect=` instead.
  const authState = useMemo(() => {
    if (location.state?.from) return location.state
    const from = returnLocationFromSearch(location.search)
    return from ? { ...location.state, from } : location.state
  }, [location.state, location.search])
  const fromPath = authState?.from
    ? `${authState.from.pathname || ''}${authState.from.search || ''}` || null
    : null
  // `/dashboard` is the fallback, not `/`. Sending a signed-in user to `/`
  // meant a second hop through RootRedirect to work out the same answer, and
  // that hop is a window in which a slow profile read renders the public
  // marketing page to somebody who just signed in. resolvePostAuthPath still
  // owns the role correction, so a teacher whose stashed `from` is a
  // learner-only path lands on /teacher rather than being bounced.
  // Opening their page here is the one time it is opened (utils/returnTo).
  const steppedBack = useRef(false)
  const goAfterLogin = (profile) => {
    if (steppedBack.current) return
    if (fromPath) clearReturnTo()
    const to = resolvePostAuthPath(profile, fromPath, '/dashboard')
    // The page they asked for is the one behind: go back to it. Opening it
    // again would leave two of it, and one press of Back that does nothing.
    if (previousPathFor(readHistoryIdx()) === to) {
      steppedBack.current = true
      stepBack(navigate)
      return
    }
    navigate(to, { replace: true })
  }
  // The email link often opens in another tab, which has no `state`.
  const goToEmailCheck = () => {
    rememberReturnTo(fromPath)
    navigate('/verify-email', { replace: true, state: authState })
  }
  // A new person has no account until /register has asked who they are.
  const registerPath = joinLink('/register', fromPath)

  // Start the device check (App Check) in the background once the form has
  // painted, so a real token is usually ready before the button is pressed.
  // Waiting until the press put the whole reCAPTCHA download + run on the
  // critical moment, on a cold page — the slowest place for it.
  useEffect(() => { warmAuthAttestation() }, [])

  // A user who is ALREADY signed in has no business on the login form —
  // this is what makes the "bounced to /login while Firebase was still
  // restoring the session" case self-heal: the moment restoration completes,
  // they're sent straight back to where they were.
  useEffect(() => {
    // `authReady`, not `authLoading`. The restoration watchdog drops
    // `authLoading` without knowing who the user is, so gating on it let this
    // effect run — and decline to redirect — while Firebase was still
    // restoring, which is what left a signed-in learner sitting on the sign-in
    // form after a cold load bounced them here.
    if (!authReady || !currentUser) return
    // Unverified email/password session — the verification gate, not the
    // dashboard, is where they continue. Carry fromPath through so verifying
    // returns them to the page they originally wanted.
    if (needsEmailVerification && !isWithinVerificationGrace(userProfile)) {
      goToEmailCheck()
      return
    }
    if (profileIssue === 'join') {
      navigate(registerPath, { replace: true })
      return
    }
    if (profileIssue) {
      // Signed in but the profile couldn't be read — let RootRedirect show
      // the recovery screen rather than stranding them on the login form.
      navigate('/', { replace: true })
      return
    }
    if (userProfile) goAfterLogin(userProfile)
    // The two `go…` functions are recreated every render and would re-run this
    // effect on each one; they read only `fromPath` and `authState`, declared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, currentUser, userProfile, profileIssue, fromPath, navigate, needsEmailVerification, authState])

  // Sign up and the password link hand over the email somebody already typed.
  const knownEmail = location.state?.email || ''
  const [email, setEmail]         = useState(knownEmail)
  const [password, setPassword]   = useState('')
  const [showPw, setShowPw]       = useState(false)
  const [loading, setLoading]     = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setErrorText]     = useState('')
  // Which button the message is about, so it shows beside that one.
  const [errorAt, setErrorAt]     = useState('form')
  const setError = (text, at = 'form') => { setErrorText(text); setErrorAt(at) }
  const [disabled, setDisabled]   = useState(false)
  const blocked = disabled ? 'suspended' : accountBlocked
  // Move keyboard/screen-reader focus to the alert when an error lands so
  // assistive tech announces it and a keyboard user isn't left hunting.
  const errorRef = useRef(null)
  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])
  // Firebase multi-factor resolver, set when a first-factor sign-in throws
  // auth/multi-factor-auth-required. Held in component state ONLY (never
  // serialised) — a refresh clears it and drops the user back to the form.
  const [mfaResolver, setMfaResolver] = useState(null)
  // True when AuthContext force-expired a stale/revoked session and bounced
  // the user here. Read-once breadcrumb so a normal visit to /login stays
  // clean. Cleared immediately so a refresh doesn't re-show it.
  const [sessionExpired] = useState(() => {
    try {
      if (sessionStorage.getItem(SESSION_EXPIRED_KEY)) {
        sessionStorage.removeItem(SESSION_EXPIRED_KEY)
        return true
      }
    } catch { /* private mode / quota — no notice, no harm */ }
    return false
  })

  // Forgot password flow. It lives in the address (/login?reset=1), so the
  // phone's own Back returns to the form instead of leaving sign-in.
  const forgotMode = new URLSearchParams(location.search).get('reset') === '1'
  const [resetEmail, setResetEmail]       = useState(knownEmail)
  const [resetLoading, setResetLoading]   = useState(false)
  const [resetSuccess, setResetSuccess]   = useState(false)
  const [resetError, setResetError]       = useState('')

  function openReset() {
    const params = new URLSearchParams(location.search)
    params.set('reset', '1')
    setResetEmail(email)
    navigate(`/login?${params}`, { state: location.state })
  }
  // Leaving it any way (this button or the phone's Back) clears what it said.
  useEffect(() => {
    if (!forgotMode) { setResetSuccess(false); setResetError('') }
  }, [forgotMode])
  // Straight to the reset view from a link: there is no form behind it.
  const closeReset = useGoUp('/login')

  // Back leaves by the page they came from (a past paper), or the front page.
  // Never to a learner's own page: signed out, that page sends them here again.
  const backTo = useBackTo('/')
  const goFrontPage = useGoUp('/')
  const cameFrom = previousPathFor(readHistoryIdx())
  const back = forgotMode
    ? { label: 'Back to sign in', go: closeReset }
    : isLearnerOnlyPath(cameFrom) || NEEDS_SIGN_IN.test(cameFrom || '') ? { label: 'Back', go: goFrontPage } : backTo

  // Shared post-first-factor tail: resolve the profile, honour the verification
  // gate, then land the user. Used by the email/password flow, the Google flow,
  // AND the MFA challenge's onSuccess so all three continue identically.
  async function completePostLogin(cred) {
    if (cred.needsSignUp) {
      navigate(registerPath, { replace: true })
      return
    }
    const profile = await ensureUserProfile(cred.user)
    // A paused, closed or refused account has just been signed out again, and
    // this page is the one that says why (accountBlocked).
    if (auth.currentUser === null) return
    // Unverified email/password account (no grace window): continue at the
    // verification gate. location.state.from rides along so verifying lands
    // them on the page they originally asked for.
    if (userNeedsVerification(cred.user) && !isWithinVerificationGrace(profile)) {
      goToEmailCheck()
      return
    }
    // A null profile after a successful auth is almost always a transient
    // read failure on a flaky network (Zambia), NOT a missing profile.
    // AuthContext's onSnapshot listener runs concurrently and will populate the
    // profile — or surface profileIssue — on its own.
    //
    // With no profile there is no role, so there is nothing to land ON. `/` is
    // the destination on purpose: RootRedirect owns the recovery screen and
    // re-decides the moment the profile arrives. Sending them to the learner
    // landing instead would guess at a role we do not have — and guess wrong
    // for every teacher and admin.
    if (!profile) {
      navigate('/', { replace: true })
      return
    }
    goAfterLogin(profile)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(''); setDisabled(false)
    setLoading(true)
    try {
      // App Check enforcement is ON for Firebase Authentication, and a
      // request carrying only the fail-open placeholder token (a reCAPTCHA
      // timeout, a crashed render — see appCheckResilient.js) is REJECTED,
      // then re-sent unattested for the SDK's whole 6-minute placeholder
      // cache. Without this gate that showed as the generic, unmapped
      // "Login failed. Please try again." for up to six minutes at a time —
      // confirmed live via Firebase Console → App Check → APIs (Auth at a
      // sustained ~40% unverified while Storage/Firestore were healthy).
      // assertAuthAttested() spends one forced token refresh to recover from
      // a momentary stall before giving up, and never hangs the button — see
      // firebase/config.js for the full account.
      await assertAuthAttested()
      // reCAPTCHA Enterprise bot check (native Android only — no-op on web,
      // which is covered by App Check). Fail-open: only a definitive 'block'
      // verdict stops sign-in; a null token or any assessment error proceeds.
      if (shouldBlock(await assessAction('login'))) {
        setError('We could not verify this request. Please try again in a moment.')
        return
      }
      const cred = await login(email.trim(), password)
      await completePostLogin(cred)
    } catch (err) {
      // MFA-enrolled account: the first factor succeeded but Firebase needs the
      // second factor. Switch to the challenge instead of showing an error.
      if (isMfaRequiredError(err)) {
        setMfaResolver(getResolver(err))
        return
      }
      if (err.code === 'auth/user-disabled') { setDisabled(true); return }
      let message = friendlyAuthMessage(err.code, { online: navigator.onLine })
      if (PASSWORD_FAILURE_CODES.has(err.code)) {
        const hint = await diagnosePasswordFailure(email)
        if (hint) message = hint
      }
      setError(message)
    } finally { setLoading(false) }
  }

  async function handleGoogleSignIn() {
    setError(''); setDisabled(false)
    setGoogleLoading(true)
    try {
      // Same App Check attestation gate as handleSubmit above — see there and
      // firebase/config.js for the full account of why this is load-bearing,
      // not just a cold-start nicety.
      await assertAuthAttested()
      const cred = await loginWithGoogle()
      await completePostLogin(cred)
    } catch (err) {
      if (err.code === 'auth/cancelled-popup-request') return
      // MFA-enrolled Google admin: show the second-factor challenge.
      if (isMfaRequiredError(err)) {
        setMfaResolver(getResolver(err))
        return
      }
      if (err.code === 'auth/user-disabled') { setDisabled(true); return }
      // Google let them in and we signed them out again (a paused or refused
      // account) while their profile was being read. The page already says why.
      if (auth.currentUser === null && err.code === 'permission-denied') return
      // Log the raw code+message so an unmapped failure (e.g. a native Google
      // Play Services error) is diagnosable from the device console / Sentry
      // rather than hidden behind the generic fallback copy.
      console.error('[Google sign-in]', err?.code, err?.message)
      setError(friendlyAuthMessage(err.code, { online: navigator.onLine, fallback: 'Google sign-in failed. Please try again.' }), 'google')
    } finally { setGoogleLoading(false) }
  }

  // MFA challenge completed → continue the normal role/route resolution.
  async function handleMfaSuccess(cred) {
    setMfaResolver(null)
    try {
      await completePostLogin(cred)
    } catch {
      // A profile read hiccup post-MFA is handled by RootRedirect; land there.
      navigate('/', { replace: true })
    }
  }

  // Cancel the challenge: abandon the half-completed sign-in and return to the
  // form. signOut clears any partial state Firebase may hold.
  async function handleMfaCancel() {
    setMfaResolver(null)
    try { await signOut(auth) } catch { /* already signed out */ }
  }

  async function handleResetPassword(e) {
    e.preventDefault()
    setResetError('')
    setResetLoading(true)
    try {
      await resetPassword(resetEmail.trim())
      // Always show the same neutral confirmation — the server never
      // reveals whether an account exists for this email (anti-
      // enumeration), so the UI must not either.
      setResetSuccess(true)
    } catch (err) {
      // Only genuinely-bad input gets a specific message; everything
      // else is generic so we don't leak account existence.
      setResetError(
        err.code === 'functions/invalid-argument' || err.code === 'auth/invalid-email'
          ? 'Please enter a valid email address.'
          : navigator.onLine === false
            ? 'No internet. Check your connection, then tap Send reset link again.'
            : 'Failed to send reset email. Please try again.',
      )
    } finally { setResetLoading(false) }
  }

  // A first factor completed but Firebase requires the authenticator code —
  // show the second-factor challenge in place of the form.
  if (mfaResolver) {
    return <MfaChallenge resolver={mfaResolver} onSuccess={handleMfaSuccess} onCancel={handleMfaCancel} />
  }

  // This device has a known signed-in session that Firebase is still
  // restoring — hold on the branded loader rather than flashing the sign-in
  // form at a user who never signed out. A genuinely signed-out visitor has
  // no hint and falls straight through to the form.
  // Two cases, one screen:
  //   • auth is still resolving on a device with a known session — the old
  //     condition, kept;
  //   • auth HAS resolved and there is a live user — the redirect effect above
  //     is about to fire, and the form must not flash in the meantime. Without
  //     this an authenticated user saw the sign-in form for a frame on every
  //     bounce through /login.
  if (!authReady && !currentUser && hasAuthSessionHint()) {
    return <FullScreenLoader label="Restoring your session…" />
  }
  if (authReady && currentUser) {
    return <FullScreenLoader label="Taking you back…" />
  }

  const errorBox = error ? (
    <p
      ref={errorRef}
      role="alert"
      tabIndex={-1}
      className="text-danger bg-danger-subtle border rounded-xl px-4 py-3 text-body-sm outline-none"
      style={{ borderColor: 'var(--danger-fg)' }}
    >
      {error}
    </p>
  ) : null

  return (
    <AuthShell back={back}>
      <SeoHelmet
        title="Sign in"
        description="Sign in to your ZedExams account."
        path="/login"
        noIndex
      />

        {forgotMode ? (
          /* ── Forgot Password Flow ── */
          <div className="animate-slide-up motion-reduce:animate-none mt-4">
            <div className="text-center mb-6">
              <h1 className="text-[24px] font-bold text-[color:var(--text)]">Reset password</h1>
              <p className="text-[15px] text-[color:var(--text-muted)] mt-1">Enter your email and we'll send you a reset link.</p>
            </div>

            {resetSuccess ? (
              <div className="bg-success-subtle border rounded-2xl p-5 text-center" style={{ borderColor: 'var(--success-fg)' }}>
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle">
                  <Icon as={Mail} size="lg" className="text-success" label="Email sent" />
                </div>
                <p className="text-success text-display-md">Check your inbox</p>
                <p className="text-success text-body-sm mt-1 opacity-80">If an account exists for that email, we&apos;ve sent a link to reset your password.</p>
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={closeReset}
                  className="mt-4"
                >
                  Go to sign in
                </Button>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4" aria-busy={resetLoading}>
                <div>
                  <label htmlFor="reset-email" className={LABEL_CLASS}>Email address</label>
                  <div className="relative">
                    <input
                      id="reset-email"
                      name="resetEmail"
                      type="email"
                      value={resetEmail}
                      onChange={e => setResetEmail(e.target.value)}
                      required
                      placeholder="you@email.com"
                      autoComplete="email"
                      inputMode="email"
                      spellCheck={false}
                      autoCapitalize="none"
                      className={`${INPUT_CLASS} pr-12`}
                    />
                    <Mail size={20} className="absolute right-4 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)] pointer-events-none" aria-hidden="true" />
                  </div>
                </div>
                {resetError && (
                  <p role="alert" tabIndex={-1} className="text-danger bg-danger-subtle border rounded-xl px-4 py-3 text-body-sm outline-none" style={{ borderColor: 'var(--danger-fg)' }}>
                    {resetError}
                  </p>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={resetLoading}
                  className="min-h-[58px] rounded-[16px] text-[17px]"
                >
                  {resetLoading ? 'Sending…' : 'Send reset link'}
                </Button>
              </form>
            )}
          </div>
        ) : (
          /* ── Login Form ── */
          <>
            <div className="text-center mt-3 mb-6">
              <h1 className="text-[30px] sm:text-[32px] font-bold text-[color:var(--text)] tracking-tight">Welcome back</h1>
              <p className="text-[17px] sm:text-[18px] text-[color:var(--text-muted)] mt-1">{signInReason(fromPath)}</p>
            </div>

            {blocked && (
              <div role="alert" className="rounded-xl px-4 py-3 mb-4 bg-amber-50 text-amber-800 border border-amber-200">
                <p className="text-[15px] text-center font-semibold">{BLOCKED_WORDS[blocked]}</p>
                <SupportLinks className="mt-3" />
              </div>
            )}

            {sessionExpired && (              <p
                aria-live="polite"
                className="text-[14px] text-center rounded-xl px-4 py-2.5 mb-4 bg-amber-50 text-amber-800 border border-amber-200"
              >
                Your session ended for security. Please sign in again to continue.
              </p>
            )}

            <div className="animate-slide-up motion-reduce:animate-none space-y-3.5">
              <GoogleSignInButton
                onClick={handleGoogleSignIn}
                loading={googleLoading}
                disabled={loading}
              />
              {errorAt === 'google' && errorBox}
            </div>

            <AuthDivider />

            <form onSubmit={handleSubmit} className="space-y-4 animate-slide-up motion-reduce:animate-none" aria-busy={loading}>
              <div>
                <label htmlFor="login-email" className={LABEL_CLASS}>Email address</label>
                <div className="relative">
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    placeholder="you@email.com"
                    autoComplete="email"
                    inputMode="email"
                    spellCheck={false}
                    autoCapitalize="none"
                    className={`${INPUT_CLASS} pr-12`}
                  />
                  <Mail size={20} className="absolute right-4 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)] pointer-events-none" aria-hidden="true" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className={`${LABEL_CLASS} mb-0`}>Password</label>
                  <button
                    type="button"
                    onClick={openReset}
                    className="text-[14px] font-medium text-[var(--accent)] hover:opacity-75 bg-transparent shadow-none px-1 py-2 min-h-[44px] inline-flex items-center rounded-lg"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className={`${INPUT_CLASS} pr-14`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(v => !v)}
                    onMouseDown={e => e.preventDefault()}
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-[2] flex items-center justify-center w-11 h-11 rounded-xl text-[color:var(--text-muted)] hover:text-[color:var(--text)] transition-colors bg-transparent shadow-none p-0 min-h-0"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showPw}
                  >
                    {showPw
                      ? <EyeOff size={20} aria-hidden="true" />
                      : <Eye size={20} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {errorAt === 'form' && errorBox}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={loading}
                className="min-h-[58px] rounded-[16px] text-[17px]"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </Button>
            </form>
          </>
        )}

        <p className="text-center text-[15px] text-[color:var(--text-muted)] mt-6">
          New to ZedExams?{' '}
          <Link
            to={registerPath}
            className="text-[var(--accent)] font-semibold hover:underline rounded-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--accent)]/30 inline-flex min-h-[44px] items-center px-1"
          >
            Create a free account
          </Link>
        </p>

        <SecurityReassurance />

        {/* The same two documents sign-up asks people to agree to, by the
            same names, so they can be found again from the door they use
            most. */}
        <p className="text-center text-[13px] text-[color:var(--text-muted)] mt-4" data-testid="signin-legal-links">
          <Link to="/terms" className="font-semibold underline text-[var(--accent)] inline-flex min-h-[44px] items-center px-1">
            Terms &amp; Conditions
          </Link>
          <span aria-hidden="true"> · </span>
          <Link to="/privacy" className="font-semibold underline text-[var(--accent)] inline-flex min-h-[44px] items-center px-1">
            Privacy Policy
          </Link>
        </p>
    </AuthShell>
  )
}
