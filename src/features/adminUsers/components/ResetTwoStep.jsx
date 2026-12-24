import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../contexts/AuthContext'
import { isRecentLoginError, mfaErrorMessage } from '../../../utils/mfaErrors'
import { actionError, personName } from '../lib/accountActionsCore'
import { resetTwoStepSignIn } from '../services/resetTwoStep'

const MIN_REASON = 5 // functions/security/resetAdminMfaCore.js MIN_REASON_LENGTH

/** Super admins only: help another admin who lost the phone with their codes. */
export default function ResetTwoStep({ person }) {
  const toast = useToast()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [tooOld, setTooOld] = useState(false)
  const name = personName(person)

  async function reset() {
    setBusy(true)
    try {
      await resetTwoStepSignIn({ uid: person.id, reason: reason.trim() })
      toast.success(`${name} can now sign in with their password and set up a new authenticator app.`)
      setOpen(false)
    } catch (e) {
      if (isRecentLoginError(e)) setTooOld(true)
      else toast.error(`The two-step sign-in was not reset. ${mfaErrorMessage(e, { fallback: actionError(e) })}`)
    } finally {
      setBusy(false)
    }
  }

  async function signInAgain() {
    setBusy(true)
    try {
      await logout()
      navigate('/login', { state: { from: location } })
    } catch {
      toast.error('Could not sign you out. Check your connection and try again.')
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="secondary" size="lg" onClick={() => { setReason(''); setTooOld(false); setOpen(true) }}>
        Reset two-step sign-in
      </Button>
      <ConfirmDialog
        open={open}
        title={tooOld ? 'Sign in again first' : 'Reset two-step sign-in?'}
        message={tooOld ? (
          <p>This needs a sign-in from the last 30 minutes. Sign in again and you come back to this page.</p>
        ) : (
          <div className="space-y-3">
            <p>
              Use this when {name} lost the phone with their codes. The old phone stops working, they are signed out,
              and they set up a new authenticator app at the next sign-in.
            </p>
            <p>Call them first and make sure it is really them asking.</p>
            <label className="block">
              <span className="block text-xs font-black theme-text-muted mb-1">Reason (kept in the security log)</span>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. lost their phone"
                className="theme-input w-full rounded-xl border theme-border px-3 py-2 text-base"
              />
            </label>
          </div>
        )}
        confirmLabel={tooOld ? 'Sign in again' : 'Reset'}
        variant={tooOld ? 'primary' : 'danger'}
        confirmDisabled={!tooOld && reason.trim().length < MIN_REASON}
        loading={busy}
        onConfirm={tooOld ? signInAgain : reset}
        onCancel={() => setOpen(false)}
      />
    </>
  )
}
