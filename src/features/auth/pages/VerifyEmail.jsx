import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { resolvePostAuthPath } from '../../../utils/navigation'
import { friendlyVerificationError } from '../../../utils/verification'
import { sendGuardianConsentRequest } from '../../../utils/ageGateService'
import { requiresGuardianConsent } from '../../../utils/guardianConsent'
import { clearReturnTo } from '../../../utils/returnTo'
import { lockAgeAnswer, writeSignupFlow } from '../../../utils/signupOnboarding'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import AuthShell, { AUTH_TEXT_LINK } from '../components/AuthShell'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import FullScreenLoader from '../../../shared/components/FullScreenLoader'
import { choseToSignOut, signInPage } from '../../../shared/utils/signedOutPage'

// Silent focus/visibility re-checks are throttled so switching tabs
// repeatedly doesn't hammer the Auth server.
const AUTO_CHECK_THROTTLE_MS = 10_000
// With the page open in front of them it also asks by itself, for the first
// five minutes only: every question is a call to the sign-in server.
const AUTO_CHECK_EVERY_MS = 15_000
const AUTO_CHECK_TIMES = 20

/** What a second sign-up need not ask again (never the address: it was wrong). */
function answersToKeep(profile) {
  if (!profile) return null
  const { role, displayName, dob, dobSource, guardian } = profile
  return {
    role,
    displayName,
    ...(role === 'learner' && dob ? { dob, dobSource, isMinor: requiresGuardianConsent(dob) } : {}),
    ...(guardian?.channel === 'email' && guardian.contact && !guardian.sharedAddress ? { guardianDraft: guardian.contact } : {}),
  }
}

/**
 * The verification gate for unverified email/password accounts. Every route
 * guard funnels unverified users here; this page redirects verified users
 * away, so the two can never loop. Renders without a Firestore profile on
 * purpose — a user whose profile read failed must still be able to verify,
 * resend, or sign out.
 *
 * A learner who signed up with a grown-up's address waits here for one message
 * to be answered instead: Approve confirms the address with the okay.
 */
export default function VerifyEmail() {
  const {
    currentUser, userProfile, loading, authReady, emailVerified,
    refreshEmailVerification, resendVerificationEmail, logout,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [checking, setChecking] = useState(false)
  const [resending, setResending] = useState(false)
  // Which question is open: 'email' or 'signout'. Both end the session.
  const [asking, setAsking] = useState('')
  // Signing out redraws this page before `logout` returns; while they start
  // again it waits here, so their answers are kept before /register reads them.
  const [startingAgain, setStartingAgain] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [feedback, setFeedback] = useState(null) // { kind: 'ok'|'err'|'info', text }
  const lastAutoCheckRef = useRef(0)
  // Set by Register when the sign-up email could not be sent. Kept in the
  // history entry, so a refresh does not turn it back into "We sent it".
  const sendFailed = location.state?.verificationSendFailed === true
  const parentsEmail = location.state?.parentsEmail === true || userProfile?.guardian?.sharedAddress === true

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearInterval(t)
  }, [cooldown])

  // Zero-click flow: the user verifies in another tab (or on their phone) and
  // comes back — re-check on mount and whenever the page regains focus.
  const silentCheck = useCallback(() => {
    const now = Date.now()
    if (now - lastAutoCheckRef.current < AUTO_CHECK_THROTTLE_MS) return
    lastAutoCheckRef.current = now
    refreshEmailVerification().catch(() => null)
  }, [refreshEmailVerification])

  useEffect(() => {
    if (!currentUser || emailVerified !== false) return
    silentCheck()
    const onFocus = () => silentCheck()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    let left = AUTO_CHECK_TIMES
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') silentCheck()
      left -= 1
      if (!left) clearInterval(timer)
    }, AUTO_CHECK_EVERY_MS)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [currentUser, emailVerified, silentCheck])

  // Where a guard, or the sign-in page, found them. Opening it here is the one
  // time it is opened (utils/returnTo).
  const from = location.state?.from
  const fromPath = from ? `${from.pathname || ''}${from.search || ''}` || null : null
  useEffect(() => {
    if (emailVerified && fromPath) clearReturnTo()
  }, [emailVerified, fromPath])

  // ── Guard block: this page renders ONLY for signed-in, unverified users ──
  if (!authReady || loading || (currentUser && emailVerified === null)) {
    return <FullScreenLoader label="Restoring your session…" />
  }
  if (!currentUser) {
    return startingAgain
      ? <FullScreenLoader label="One moment…" />
      : <Navigate to="/login" replace />
  }
  if (emailVerified) {
    // Same rule as Login: the stashed page is honoured only when this account
    // can actually open it, so verifying never lands a teacher on a learner
    // route they were bounced from.
    return <Navigate to={resolvePostAuthPath(userProfile, fromPath, '/')} replace />
  }

  async function handleConfirmVerified() {
    setChecking(true)
    setFeedback(null)
    try {
      const verified = await refreshEmailVerification()
      // On success the guard block above redirects on the next render.
      if (!verified) {
        setFeedback({
          kind: 'err',
          text: parentsEmail
            ? 'They have not said yes yet. Ask them to open the email and tap Approve, then try again.'
            : 'Your email has not been verified yet. Open the verification email and click the verification link, then try again.',
        })
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: friendlyVerificationError(err) })
    } finally {
      setChecking(false)
    }
  }

  /**
   * Ask the grown-up again. When our own message cannot go, or they have said
   * yes and the address is still not confirmed, the ordinary link goes to the
   * same inbox: nobody is left worse off than before there was one message.
   */
  async function askAgain() {
    try {
      const result = await sendGuardianConsentRequest({ signInAddress: true })
      if (!result?.alreadyGranted) return 'asked'
      if (await refreshEmailVerification()) return 'verified'
    } catch (err) {
      if (err?.code === 'functions/resource-exhausted') throw err
    }
    await resendVerificationEmail()
    return 'link'
  }

  async function handleResend() {
    setResending(true)
    setFeedback(null)
    try {
      const sent = parentsEmail ? await askAgain() : await resendVerificationEmail()
      if (sent === 'verified') return
      setCooldown(60)
      if (sendFailed) {
        navigate('/verify-email', {
          replace: true,
          state: { ...location.state, verificationSendFailed: false },
        })
      }
      setFeedback({
        kind: 'ok',
        text: !parentsEmail
          ? `Sent! Check ${currentUser.email || 'your inbox'} — and the spam or junk folder.`
          : sent === 'link'
            ? `Sent! Ask your grown-up to open the link we sent to ${currentUser.email || 'their inbox'}.`
            : 'Sent! Ask your grown-up to check their email, and the spam or junk folder.',
      })
    } catch (err) {
      setFeedback({ kind: 'err', text: friendlyVerificationError(err) })
    } finally {
      setResending(false)
    }
  }

  async function handleChangeEmail() {
    // An unverified account can't prove it owns the old address, so the safe
    // "change email" is: sign out and register again with the right one.
    // (In-place verifyBeforeUpdateEmail is a possible future enhancement.)
    const answers = answersToKeep(userProfile)
    setStartingAgain(true)
    await logout()
    if (answers) {
      writeSignupFlow(answers)
      // The birthday they gave is still the answer on this device.
      if (answers.dob) lockAgeAnswer(answers.dob, answers.dobSource)
    }
    navigate(answers ? '/register?step=auth' : '/register', { replace: true })
  }

  async function handleSignOut() {
    choseToSignOut()
    await logout()
    navigate(signInPage(), { replace: true })
  }

  const busy = checking || resending

  return (
    <AuthShell title={parentsEmail ? 'Ask your grown-up' : 'Verify your email'} logoLink={false}>
      <SeoHelmet
        title="Verify your email"
        description="Confirm your email address to start using ZedExams."
        path="/verify-email"
        noIndex
      />

        <div className="text-center mb-6 text-[15px] leading-relaxed text-[color:var(--text-muted)]">
          <p>
            {parentsEmail
              ? (sendFailed ? 'We could not send the email to' : 'We sent one email to your parent or guardian at')
              : (sendFailed ? 'We could not send the link to' : 'We sent a verification link to')}
            {' '}
            <span className="font-semibold text-[color:var(--text)] break-all">
              {currentUser.email || 'your email address'}
            </span>
            .
          </p>
          <p className="mt-2">
            {sendFailed ? (
              <>Your account is made. Check your internet, then tap <strong>{parentsEmail ? 'Send the email' : 'Send the link'}</strong> to try again.</>
            ) : parentsEmail ? (
              <>When they open it and tap <strong>Approve</strong>, you can start.
                If they can&apos;t find it, ask them to check the <strong>spam or junk</strong> folder.</>
            ) : (
              <>Open the email and click the link, then come back here. If you
                can&apos;t find it, check your <strong>spam or junk</strong> folder.</>
            )}
          </p>
        </div>

        {feedback && (
          <p
            aria-live="polite"
            className={`text-[13px] rounded-xl px-4 py-3 mb-4 border ${
              feedback.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <div className="space-y-3">
          <Button
            variant={sendFailed ? 'secondary' : 'primary'}
            size="lg"
            fullWidth
            loading={checking}
            disabled={busy}
            onClick={handleConfirmVerified}
          >
            {checking ? 'Checking…' : parentsEmail ? 'They said yes' : 'I have verified my email'}
          </Button>
          <Button
            variant={sendFailed ? 'primary' : 'secondary'}
            size="lg"
            fullWidth
            loading={resending}
            disabled={busy || cooldown > 0}
            onClick={handleResend}
          >
            {resending
              ? 'Sending…'
              : cooldown > 0
                ? `${parentsEmail ? 'Send it again' : 'Resend verification email'} (${cooldown}s)`
                : parentsEmail
                  ? (sendFailed ? 'Send the email' : 'Send it again')
                  : sendFailed ? 'Send the link' : 'Resend verification email'}
          </Button>
        </div>

        <p className="mt-3 text-center text-[14px] text-[color:var(--text-muted)]">
          While you wait,{' '}
          <Link to="/papers" className={`${AUTH_TEXT_LINK} text-[var(--accent)]`}>look at the past papers</Link>
        </p>

        <div className="flex items-center justify-center gap-3 mt-1 text-[14px]">
          <button
            type="button"
            onClick={() => setAsking('email')}
            disabled={busy}
            className={`${AUTH_TEXT_LINK} text-[var(--accent)] disabled:opacity-50`}
          >
            Start again with a different email
          </button>
          <span aria-hidden="true" className="text-[color:var(--border)]">|</span>
          <button
            type="button"
            onClick={() => setAsking('signout')}
            disabled={busy}
            className={`${AUTH_TEXT_LINK} text-[color:var(--text-muted)] disabled:opacity-50`}
          >
            Sign out
          </button>
        </div>

        {/* Say what the link does. It reads as "change the address on this
            account"; it actually signs out and registers a NEW one, because an
            unverified account cannot prove it owns the old address (see
            handleChangeEmail). Without this sentence the first account is
            abandoned silently. */}
        <p className="mt-3 text-center text-[11.5px] leading-snug text-[color:var(--text-muted)]">
          Starting again makes a new account. This one stays unverified and
          unused.
        </p>
        <ConfirmDialog
          open={!!asking}
          emphasis="cancel"
          title={asking === 'email' ? 'Start again with a different email?' : 'Sign out of ZedExams?'}
          message={asking === 'email'
            ? 'You will be signed out and make a new account.'
            : 'You will need to sign in again to come back.'}
          cancelLabel={asking === 'email' ? 'Stay here' : 'Stay signed in'}
          confirmLabel={asking === 'email' ? 'Start again' : 'Sign out'}
          onCancel={() => setAsking('')}
          onConfirm={() => {
            const which = asking
            setAsking('')
            if (which === 'email') handleChangeEmail()
            else handleSignOut()
          }}
        />
    </AuthShell>
  )
}
