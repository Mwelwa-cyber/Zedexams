import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth'
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { auth, db } from '../../../firebase/config'
import AuthShell, { AUTH_INPUT_CLASS, AUTH_LABEL_CLASS } from '../components/AuthShell'
import EyeButton from '../components/EyeButton'
import Button from '../../../shared/components/Button'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { MIN_PASSWORD_LENGTH, passwordIssue } from '../../../utils/passwordPolicy'
import { isNativePlatform } from '../../../utils/runtime'

const FRIENDLY = {
  'auth/expired-action-code':  'This link is old and no longer works.',
  'auth/invalid-action-code':  'This link has already been used, or is not complete.',
  'auth/network-request-failed': 'No internet. Check your connection, then open the link again.',
  'auth/user-disabled':        'This account has been disabled. Please contact support.',
  'auth/user-not-found':       'We could not find an account for this link.',
  'auth/weak-password':        'That password is too weak. Use at least 6 characters.',
}

const TEXT = 'text-center text-[15px] leading-relaxed text-[color:var(--text-muted)] break-words'

function friendlyError(err, fallback) {
  return FRIENDLY[err?.code] ?? fallback
}

// Email links open in the browser, also for somebody who uses the Android app.
const mayUseTheApp = () => !isNativePlatform() && /Android/i.test(navigator.userAgent || '')
const BACK_TO_APP = {
  verifyEmail: 'Do you use the ZedExams app? Go back to it. It will carry on by itself.',
  resetPassword: 'Do you use the ZedExams app? Go back to it and sign in there with your new password.',
}

// Firebase restores a signed-in session a moment after the page opens. Never
// longer than this: the link has been checked either way.
const SESSION_WAIT_MS = 5000

/** The signed-in person as the server knows them now, or null. */
async function freshUser() {
  await Promise.race([
    auth.authStateReady(),
    new Promise((resolve) => setTimeout(resolve, SESSION_WAIT_MS)),
  ])
  const user = auth.currentUser
  if (user) {
    await user.reload()
    if (user.emailVerified) await user.getIdToken(true)
  }
  return user
}

export default function AuthAction() {
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const mode     = params.get('mode')
  const oobCode  = params.get('oobCode')
  // continueUrl + lang are passed through by Firebase; we don't need them here.

  const [status, setStatus]     = useState('loading') // loading | form | success | error
  const [error, setError]       = useState('')
  const [accountEmail, setAccountEmail] = useState('')

  // Password-reset form state
  const [newPassword, setNewPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [submitting, setSubmitting]   = useState(false)

  useEffect(() => {
    let cancelled = false

    async function run() {
      if (!mode || !oobCode) {
        setError('This link is missing information. Please request a new email.')
        setStatus('error')
        return
      }

      try {
        if (mode === 'resetPassword') {
          const email = await verifyPasswordResetCode(auth, oobCode)
          if (cancelled) return
          setAccountEmail(email)
          setStatus('form')
          return
        }

        if (mode === 'verifyEmail') {
          const info = await checkActionCode(auth, oobCode)
          await applyActionCode(auth, oobCode)
          // If the link was opened in the same browser as the live session,
          // refresh the local user + force a new ID token so the route guards
          // and Firestore rules see email_verified=true immediately instead
          // of after the old token's ≤1h lifetime. Best-effort — a sessionless
          // open (e.g. link tapped on another device) just skips this.
          try {
            const user = await freshUser()
            if (user) {
              updateDoc(doc(db, 'users', user.uid), {
                emailVerified: true,
                emailVerifiedAt: serverTimestamp(),
              }).catch(() => null)
            }
          } catch { /* verified server-side regardless; /verify-email re-checks */ }
          if (cancelled) return
          setAccountEmail(info?.data?.email ?? '')
          setStatus('success')
          return
        }

        if (mode === 'recoverEmail') {
          const info = await checkActionCode(auth, oobCode)
          await applyActionCode(auth, oobCode)
          if (cancelled) return
          setAccountEmail(info?.data?.email ?? '')
          setStatus('success')
          return
        }

        setError('Unsupported action. Please request a new email.')
        setStatus('error')
      } catch (err) {
        // A verify link opened a second time (a mail program may open it first)
        // is not a problem for somebody it has already verified.
        const user = mode === 'verifyEmail' ? await freshUser().catch(() => null) : null
        if (cancelled) return
        if (user?.emailVerified) {
          setAccountEmail(user.email ?? '')
          setStatus('success')
          return
        }
        const used = err?.code === 'auth/invalid-action-code' || err?.code === 'auth/expired-action-code'
        setError(mode === 'verifyEmail' && used && !user
          ? 'You may already be verified. Try signing in.'
          : friendlyError(err, 'This link could not be verified. Please request a new email.'))
        setStatus('error')
      }
    }

    run()
    return () => { cancelled = true }
  }, [mode, oobCode])

  async function handlePasswordReset(e) {
    e.preventDefault()
    setError('')

    // One policy for every surface that sets a password — length AND the
    // whitespace rules. See src/utils/passwordPolicy.js: a reset that lands a
    // space-padded password is the same lockout as a signup that does.
    const policyIssue = passwordIssue(newPassword)
    if (policyIssue) {
      setError(policyIssue)
      return
    }
    setSubmitting(true)
    try {
      await confirmPasswordReset(auth, oobCode, newPassword)
      setStatus('success')
    } catch (err) {
      setError(friendlyError(err, 'We could not reset your password. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  // What a link that did not work leads to.
  const wayOn = mode === 'resetPassword'
    ? { label: 'Send me a new link', to: '/login?reset=1' }
    : mode === 'verifyEmail' && auth.currentUser
      ? { label: 'Get a new link', to: '/verify-email' }
      : { label: 'Go to sign in', to: '/login' }

  const title = {
    loading: 'Checking your link…',
    form: 'Set a new password',
    success: { resetPassword: 'Password updated', verifyEmail: 'Email verified', recoverEmail: 'Email change reverted' }[mode],
    error: 'This link did not work',
  }[status]

  return (
    <AuthShell title={title} logoLink={status !== 'form'}>
      <SeoHelmet
        title="Account action"
        description="Confirming your email or password reset link."
        path="/auth/action"
        noIndex
      />

      {status === 'loading' && (
        <p className={TEXT}>One moment while ZedExams checks this email link.</p>
      )}

      {status === 'form' && (
        <>
          {accountEmail && (
            <p className={`${TEXT} mb-5`}>
              For <span className="font-semibold text-[color:var(--text)] break-all">{accountEmail}</span>
            </p>
          )}
          <form onSubmit={handlePasswordReset} className="space-y-4">
            <div>
              <label htmlFor="new-password" className={AUTH_LABEL_CLASS}>New password</label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete="new-password"
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  className={`${AUTH_INPUT_CLASS} pr-12`}
                />
                <EyeButton shown={showPw} onClick={() => setShowPw(v => !v)} />
              </div>
              <p className="text-[13px] text-[color:var(--text-muted)] mt-1.5">Tap the eye to check what you typed.</p>
            </div>

            {error && (
              <p aria-live="polite" className="text-danger bg-danger-subtle border rounded-xl px-4 py-3 text-body-sm" style={{ borderColor: 'var(--danger-fg)' }}>
                {error}
              </p>
            )}

            <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
              {submitting ? 'Saving…' : 'Save new password'}
            </Button>
          </form>
        </>
      )}

      {status === 'success' && (
        <>
          <p className={TEXT}>
            {mode === 'resetPassword' && 'You can now sign in to ZedExams with your new password.'}
            {mode === 'verifyEmail' && (auth.currentUser
              ? <>Thanks for confirming {accountEmail || 'your email address'}. You&apos;re all set.</>
              : <>Thanks for confirming {accountEmail || 'your email address'}. You can now sign in to ZedExams.</>)}
            {mode === 'recoverEmail' && <>Your ZedExams sign-in email has been restored to {accountEmail || 'the previous address'}.</>}
          </p>
          {/* With a live session, "/" → RootRedirect lands the user on their
              role dashboard; signed-out opens the login form. */}
          <Button
            variant="primary"
            size="lg"
            fullWidth
            className="mt-6"
            onClick={() => navigate(auth.currentUser ? '/' : '/login', {
              replace: true,
              state: auth.currentUser ? null : { email: accountEmail },
            })}
          >
            {auth.currentUser ? 'Continue' : 'Continue to sign in'}
          </Button>
          {BACK_TO_APP[mode] && mayUseTheApp() && <p className={`${TEXT} mt-5`}>{BACK_TO_APP[mode]}</p>}
        </>
      )}

      {status === 'error' && (
        <>
          <p role="alert" className={TEXT}>{error}</p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            className="mt-6"
            onClick={() => navigate(wayOn.to, { replace: true })}
          >
            {wayOn.label}
          </Button>
        </>
      )}
    </AuthShell>
  )
}
