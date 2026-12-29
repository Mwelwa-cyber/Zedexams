import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { ShieldCheck, Copy, Check, Key, LogOut, AlertTriangle } from '../../../shared/components/icons'
import Logo from '../../../shared/components/Logo'
import Button from '../../../shared/components/Button'
import CheckingSignIn from '../../../shared/components/CheckingSignIn'
import Icon from '../../../shared/components/Icon'
import { OtpInput, GoogleSignInButton } from '../../auth'
import { useAuth } from '../../../contexts/AuthContext'
import {
  beginTotpEnrollment,
  completeTotpEnrollment,
  reauthenticateWithGoogle,
  reauthenticateWithPassword,
  primaryProviderId,
  recordMfaEnrollmentEvent,
} from '../../../services/adminMfa'
import { mfaErrorMessage } from '../../../utils/mfaErrors'
import { friendlyAuthMessage } from '../../../utils/friendlyErrors'
import { choseToSignOut, signInPage } from '../../../shared/utils/signedOutPage'
import { useGooglePopupReady } from '../../../hooks/useGooglePopupReady'

/**
 * MfaSetupPage — mandatory authenticator-app (TOTP) enrolment for administrator
 * accounts. Route-gated to admins; renders full-screen (no admin chrome) so a
 * not-yet-enrolled admin gets a single focused task.
 *
 * The enrolment secret lives ONLY in component state (`secretRef` / local
 * state), is never logged or persisted, and is cleared on success/unmount.
 */
export default function MfaSetupPage() {
  // Until the server answers, an admin who finished long ago looks like one who
  // never started. Asking them to set it up again would be wrong.
  const { mfaUnknown } = useAuth()
  return mfaUnknown ? <CheckingSignIn /> : <MfaSetup />
}

function MfaSetup() {
  const { currentUser, isAdmin, mfaEnrolled, logout } = useAuth()
  const navigate = useNavigate()

  // phase: 'intro' | 'reauth' | 'setup' | 'done'
  const [phase, setPhase] = useState(mfaEnrolled ? 'done' : 'intro')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [password, setPassword] = useState('')

  const [qrDataUrl, setQrDataUrl] = useState('')
  const [secretKey, setSecretKey] = useState('')
  // The same address the QR code holds. Tapping it opens the authenticator app.
  const [appLink, setAppLink] = useState('')
  // Opened again by somebody who finished before: nothing is left to do.
  const [alreadyOn] = useState(Boolean(mfaEnrolled))
  // The TOTP secret object required to finish enrolment — memory only.
  const secretRef = useRef(null)
  const submitLockRef = useRef(false)

  const provider = primaryProviderId(currentUser)
  useGooglePopupReady(currentUser, provider === 'google.com')

  // Wipe any in-memory secret material when leaving the page.
  useEffect(() => () => {
    secretRef.current = null
  }, [])

  // Render the otpauth URI into a scannable QR image whenever a new secret is
  // generated. Failure is non-fatal — the manual key is the fallback.
  useEffect(() => {
    let active = true
    if (!secretRef.current) return
    const uri = secretRef.current.__qrUri
    if (!uri) return
    QRCode.toDataURL(uri, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
      .then((url) => { if (active) setQrDataUrl(url) })
      .catch(() => { if (active) setQrDataUrl('') })
    return () => { active = false }
  }, [phase])

  async function beginSetup() {
    setError('')
    setBusy(true)
    try {
      recordMfaEnrollmentEvent('started')
      const { secret, qrCodeUrl, secretKey: key } = await beginTotpEnrollment(currentUser)
      // Stash the secret + its QR URI in memory (not state, not logs).
      secret.__qrUri = qrCodeUrl
      secretRef.current = secret
      setSecretKey(key)
      setAppLink(qrCodeUrl || '')
      setPhase('setup')
    } catch (err) {
      // A stale session needs a fresh reauth before Firebase will issue an MFA
      // session — switch to the reauth step and let the admin confirm identity.
      if (err?.code === 'auth/requires-recent-login') {
        setPhase('reauth')
      } else if (err?.code === 'auth/unverified-email') {
        setError('Please verify your email address first, then come back here.')
      } else {
        setError(mfaErrorMessage(err, { fallback: "We couldn't start the setup. Please try again." }))
      }
    } finally {
      setBusy(false)
    }
  }

  async function doGoogleReauth() {
    setError('')
    setBusy(true)
    try {
      await reauthenticateWithGoogle(currentUser)
      await beginSetup()
    } catch (err) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        setError('Verification was cancelled. Please try again.')
      } else {
        setError(friendlyAuthMessage(err?.code, { online: navigator.onLine, fallback: "We couldn't verify your identity. Please try again." }))
      }
    } finally {
      setBusy(false)
    }
  }

  async function doPasswordReauth(e) {
    e?.preventDefault?.()
    setError('')
    if (!password) { setError('Please enter your current password.'); return }
    setBusy(true)
    try {
      await reauthenticateWithPassword(currentUser, password)
      setPassword('')
      await beginSetup()
    } catch (err) {
      setError(friendlyAuthMessage(err?.code, { online: navigator.onLine, fallback: "That didn't work. Please check your password and try again." }))
    } finally {
      setBusy(false)
    }
  }

  async function activate(e) {
    e?.preventDefault?.()
    if (submitLockRef.current || busy) return
    if (code.length !== 6) { setError('Enter the 6-digit code from your authenticator app.'); return }
    if (!secretRef.current) { setError('Your setup session expired. Please start again.'); setPhase('intro'); return }
    submitLockRef.current = true
    setBusy(true)
    setError('')
    try {
      await completeTotpEnrollment(currentUser, secretRef.current, code, 'Authenticator app')
      // Enrolment confirmed by Firebase — wipe the secret and audit success.
      // eslint-disable-next-line require-atomic-updates -- unconditional wipe of the secret ref, not a stale read-modify-write
      secretRef.current = null
      setSecretKey('')
      setAppLink('')
      setQrDataUrl('')
      recordMfaEnrollmentEvent('completed')
      setPhase('done')
    } catch (err) {
      recordMfaEnrollmentEvent('failed', err?.code)
      setError(mfaErrorMessage(err))
      setCode('')
    } finally {
      // eslint-disable-next-line require-atomic-updates -- unconditional release of the in-flight lock ref
      submitLockRef.current = false
      setBusy(false)
    }
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(secretKey)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copy failed — please select and copy the key manually.')
    }
  }

  async function handleSignOut() {
    choseToSignOut()
    try { await logout() } catch { /* already signed out */ }
    navigate(signInPage(), { replace: true })
  }

  // Defensive: the route guard already blocks non-admins, but never render the
  // enrolment UI for a non-admin even for a frame.
  if (!currentUser || !isAdmin) {
    return (
      <Shell>
        <p className="text-center text-[14px] theme-text-muted">This page is for administrators only.</p>
        <Button variant="ghost" size="sm" fullWidth className="mt-4" onClick={handleSignOut}>Sign out</Button>
      </Shell>
    )
  }

  return (
    <Shell>
      <div className="flex flex-col items-center text-center mb-5">
        <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#F8EADF]">
          <Icon as={ShieldCheck} size="xl" className="text-[#C5613F]" label="" />
        </span>
        <h1 className="text-[22px] font-bold theme-text">Set up two-step sign-in</h1>
        <p className="text-[13.5px] theme-text-muted mt-2 max-w-sm">
          Admins sign in with a password and a code from their phone, so a stolen password is not enough.
          {!alreadyOn && ' You do this once, then the admin pages open.'}
        </p>
      </div>

      {error && (
        <p aria-live="assertive" className="flex items-start gap-2 text-danger bg-danger-subtle border rounded-xl px-4 py-3 text-body-sm mb-4" style={{ borderColor: 'var(--danger-fg)' }}>
          <Icon as={AlertTriangle} size="sm" className="mt-0.5 shrink-0" label="" />
          <span>{error}</span>
        </p>
      )}

      {phase === 'intro' && (
        <div className="space-y-4">
          <ol className="text-[13px] theme-text-muted space-y-2 theme-bg-subtle rounded-xl p-4 border theme-border">
            <li>1. Install <strong>Google Authenticator</strong> on your phone, free from the Play Store or App Store. If you already use another authenticator app, that works too.</li>
            <li>2. Press the button below and add ZedExams to the app.</li>
            <li>3. Type the 6-digit code the app shows.</li>
          </ol>
          <Button variant="primary" size="lg" fullWidth loading={busy} onClick={beginSetup}>
            {busy ? 'Preparing…' : 'I have the app, start'}
          </Button>
        </div>
      )}

      {phase === 'reauth' && (
        <div className="space-y-4">
          <p className="text-[13px] theme-text-muted theme-bg-subtle rounded-xl p-4 border theme-border">
            Please confirm it&apos;s you first.
          </p>
          {provider === 'google.com' ? (
            <GoogleSignInButton onClick={doGoogleReauth} loading={busy} label="Continue with Google to verify" />
          ) : (
            <form onSubmit={doPasswordReauth} className="space-y-3">
              <label htmlFor="reauth-pw" className="block text-[13px] font-medium theme-text">Current password</label>
              <input
                id="reauth-pw"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                className="w-full h-[46px] rounded-[10px] border-[1.5px] theme-border theme-card theme-text text-sm px-3.5 outline-none focus:border-[var(--accent)] focus:ring-[3px] focus:ring-black/5"
                placeholder="••••••••"
              />
              <Button type="submit" variant="primary" size="lg" fullWidth loading={busy}>
                {busy ? 'Verifying…' : 'Verify and continue'}
              </Button>
            </form>
          )}
        </div>
      )}

      {phase === 'setup' && (
        <form onSubmit={activate} className="space-y-4">
          {appLink && <OpenAppLink href={appLink} />}
          <div className="flex flex-col items-center">
            <p className="mb-2 text-center text-[13px] theme-text-muted">
              Reading this on a computer? Scan this square with the app on your phone.
            </p>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR code — scan with your authenticator app"
                width={200}
                height={200}
                className="rounded-xl border theme-border p-2"
                // A QR code is scanned off this box: it stays white on every theme.
                style={{ backgroundColor: '#fff' }}
              />
            ) : (
              <div className="h-[200px] w-[200px] rounded-xl border border-dashed theme-border flex items-center justify-center text-[12px] theme-text-muted text-center px-4">
                Use the setup key below.
              </div>
            )}
          </div>

          {/* Manual entry fallback */}
          <div>
            <p className="text-[12px] font-medium theme-text-muted mb-1.5 flex items-center gap-1.5">
              <Icon as={Key} size="xs" label="" /> Neither works? In the app choose “Enter a setup key” and paste this:
            </p>
            <div className="flex items-stretch gap-2">
              <code className="flex-1 select-all break-all rounded-lg theme-bg-subtle border theme-border px-3 py-2 text-[13px] font-mono tracking-wide theme-text">
                {secretKey}
              </code>
              <button
                type="button"
                onClick={copyKey}
                aria-label="Copy setup key"
                className="shrink-0 flex items-center gap-1.5 rounded-lg border theme-border theme-card px-3 text-[12.5px] font-medium theme-text-muted hover:opacity-80 active:scale-95 transition"
              >
                <Icon as={copied ? Check : Copy} size="sm" label="" />
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="mfa-setup-code" className="block text-[13px] font-medium theme-text mb-1.5">
              Enter the 6-digit code from your app
            </label>
            <OtpInput
              id="mfa-setup-code"
              value={code}
              onChange={setCode}
              disabled={busy}
              invalid={!!error}
              autoFocus
              describedBy={error ? undefined : 'mfa-setup-help'}
            />
            <p id="mfa-setup-help" className="text-[12px] theme-text-muted mt-1.5">
              The code changes every 30 seconds.
            </p>
          </div>

          <Button type="submit" variant="primary" size="lg" fullWidth loading={busy} disabled={code.length !== 6}>
            {busy ? 'Turning on…' : 'Turn on'}
          </Button>
        </form>
      )}

      {phase === 'done' && (
        <div className="space-y-4">
          <div className="flex flex-col items-center text-center bg-success-subtle border rounded-2xl p-5" style={{ borderColor: 'var(--success-fg)' }}>
            <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle">
              <Icon as={Check} size="lg" className="text-success" label="Enabled" />
            </span>
            <p className="text-success font-semibold">Two-step sign-in is on</p>
            <p className="text-success text-body-sm mt-1 opacity-80">
              You need your phone as well as your password to sign in.
            </p>
          </div>
          <div className="text-[13px] theme-text-muted theme-bg-subtle rounded-xl p-4 border theme-border space-y-1.5">
            <p className="font-medium theme-text">Keep access safe:</p>
            <p>• You&apos;ll enter a code from your authenticator app each time you sign in.</p>
            <p>• If you lose your phone, another super admin can open your page under Users and press Reset two-step sign-in.</p>
            {!alreadyOn && <p>• Please sign in again now to finish.</p>}
          </div>
          <Button variant="primary" size="lg" fullWidth onClick={alreadyOn ? () => navigate('/admin') : handleSignOut}>
            {alreadyOn ? 'Go to dashboard' : 'Sign in again to continue'}
          </Button>
        </div>
      )}

      {phase !== 'done' && (
        <div className="mt-6 pt-4 border-t theme-border text-center">
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium theme-text-muted hover:opacity-80 transition bg-transparent shadow-none px-3 min-h-[44px]"
          >
            <Icon as={LogOut} size="xs" label="" /> Sign out
          </button>
        </div>
      )}
    </Shell>
  )
}

// Somebody working on one phone cannot scan their own screen. Hidden with a
// mouse, where no app answers the link.
function OpenAppLink({ href }) {
  return (
    <a
      href={href}
      className="hidden [@media(pointer:coarse)]:flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 text-center text-[15px] font-bold"
      style={{ background: 'var(--zt-accent)', color: 'var(--zt-on-accent)' }}
    >
      On this phone: open my authenticator app
    </a>
  )
}

// Full-screen branded card, matching the auth visual system.
function Shell({ children }) {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative overflow-y-auto"
      style={{ backgroundColor: 'var(--zt-surface)', '--accent': '#C5613F', '--accent-bg': '#F8EADF', '--accent-fg': '#83372C' }}
    >
      <div className="theme-card rounded-[18px] shadow-xl w-full max-w-[calc(100vw-2rem)] sm:max-w-[460px] px-5 sm:px-8 pt-8 pb-7 animate-scale-in relative z-10">
        <div className="flex flex-col items-center mb-5 gap-1">
          <Logo variant="full" size="md" />
        </div>
        {children}
      </div>
    </div>
  )
}
