import ConfirmDialog from './ConfirmDialog'
import { Mail } from './icons'

/**
 * "Are you sure?" before a Settings button emails a password-reset link.
 *
 * Those buttons used to send at one tap, and the teacher one sits beside
 * Sign out, so a stray tap put a reset email in the inbox that nobody
 * remembered asking for. The sign-in page's Forgot password form does not
 * need this: it already takes a typed address and a second press.
 */
export default function PasswordResetConfirm({ open, email, loading = false, onConfirm, onCancel }) {
  return (
    <ConfirmDialog
      open={open}
      title="Send a password reset email?"
      message={`We'll email a link to ${email || 'your address'}. Your password stays the same until you use it.`}
      confirmLabel="Send email"
      variant="primary"
      icon={Mail}
      loading={loading}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
