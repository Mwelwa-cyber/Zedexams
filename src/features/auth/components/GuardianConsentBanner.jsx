import { useCallback, useMemo, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import {
  resolveLearnerAccess,
  CONSENT_STATUS,
  CONTACT_CHANNEL,
  DEFAULT_CONTACT_CHANNEL,
  OFFERED_CONTACT_CHANNELS,
  normalizeGuardianContact,
} from '../../../utils/guardianConsent'
import { sendGuardianConsentRequest } from '../../../utils/ageGateService'

/**
 * The learner-facing half of limited mode, and the migration prompt for
 * accounts that predate the consent flow.
 *
 * The server is what actually refuses (functions/consentGuard.js). This is
 * what tells a child WHY, and gives them the one action that fixes it. A gate
 * with no visible explanation is indistinguishable from a broken app, and a
 * nine-year-old will conclude the second one.
 *
 * ── Three states, three different asks ──────────────────────────────────
 *
 *   pending / expired — a guardian was named and has not answered. The action
 *     is Resend, rate-limited to once a day by the server (the recipient did
 *     not ask for any of this).
 *
 *   unknown — an account created before this flow existed. The action is to
 *     ADD a guardian, because we have never asked. This is the migration
 *     prompt, and it is deliberately not blocking: `enforceGuardianConsentMigration`
 *     is off by default, so these learners keep working while the fleet
 *     migrates. The banner is how the fleet migrates.
 *
 *   denied — a guardian said no. There is no action a child can take, so the
 *     banner offers none; it points at support, which is the only real route.
 *
 * A granted or adult account renders nothing at all.
 */

const WRAP = 'rounded-radius-md border px-3 py-2.5 text-[13px] leading-relaxed mb-3'

const BANNER_CHANNEL_LABELS = {
  [CONTACT_CHANNEL.WHATSAPP]: 'WhatsApp',
  [CONTACT_CHANNEL.EMAIL]: 'Email',
}

export default function GuardianConsentBanner() {
  const { currentUser, userProfile } = useAuth()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [contact, setContact] = useState('')
  // Same default and same offer as the sign-up step (email only since
  // 2026-12-19) — the two must not disagree about one decision. See
  // guardianContactCore.
  const [method, setMethod] = useState(DEFAULT_CONTACT_CHANNEL)
  const [adding, setAdding] = useState(false)

  const access = useMemo(
    // enforceMigration is deliberately NOT passed: this banner should appear
    // for an unmigrated account whether or not enforcement is switched on.
    // Showing it early is how guardians get collected before the switch.
    () => resolveLearnerAccess(userProfile),
    [userProfile],
  )

  const resend = useCallback(async () => {
    setBusy(true)
    setNote('')
    try {
      const res = await sendGuardianConsentRequest()
      if (res?.waLink) {
        // WhatsApp: we cannot message a guardian who has never contacted us
        // (Meta's 24-hour window), so the composer opens on this device with
        // the message pre-filled.
        window.open(res.waLink, '_blank', 'noopener')
        setNote('WhatsApp is open — send the message to your parent or guardian.')
      } else {
        setNote('Sent. Ask them to check their email.')
      }
    } catch (err) {
      // The server's message names the wait ("in 15 minutes") or the reason;
      // only a transport failure has nothing better to say than "try again".
      setNote(
        err?.code === 'functions/resource-exhausted' || err?.code === 'functions/invalid-argument'
          ? err?.message || 'We could not send that just now. Please try again in a moment.'
          : 'We could not send that just now. Please try again in a moment.',
      )
    } finally {
      setBusy(false)
    }
  }, [])

  const addGuardian = useCallback(async (event) => {
    event.preventDefault()
    // The shared normaliser, not a second regex: the one this replaced
    // accepted any nine-to-fifteen digits as a WhatsApp number, so a landline
    // or a truncated number was sent a message nobody ever received.
    const checked = normalizeGuardianContact({ contact, channel: method })
    if (!checked.ok) {
      setNote(checked.message)
      return
    }
    const value = checked.value
    setBusy(true)
    setNote('')
    try {
      // The contact is handed to the SERVER, not written from here.
      // firestore.rules blocks the client from touching `guardian` at all,
      // because a client that could edit the contact could edit
      // consentStatus alongside it and approve its own account.
      const res = await sendGuardianConsentRequest({ contact: value, channel: method })
      if (res?.waLink) {
        window.open(res.waLink, '_blank', 'noopener')
        setNote('WhatsApp is open — send the message to your parent or guardian.')
      } else {
        setNote('Sent. Ask them to check their messages.')
      }
      setAdding(false)
    } catch (err) {
      setNote(
        err?.message && err?.code === 'functions/invalid-argument'
          ? err.message
          : 'We could not save that just now. Please try again in a moment.',
      )
    } finally {
      setBusy(false)
    }
  }, [contact, method])

  if (!currentUser || !userProfile) return null
  if (access.reason === 'not-a-learner' || access.reason === 'adult-learner') return null
  if (access.status === CONSENT_STATUS.GRANTED) return null

  if (access.status === CONSENT_STATUS.DENIED) {
    return (
      <div className={`${WRAP} border-rose-200 bg-rose-50 text-rose-900`} role="status">
        <strong className="font-black">This account has been switched off.</strong>{' '}
        A parent or guardian asked us to remove it. If that was a mistake, ask them to
        email <a className="underline font-bold" href="mailto:support@zedexams.com">support@zedexams.com</a>.
      </div>
    )
  }

  const needsGuardian = access.status === CONSENT_STATUS.UNKNOWN

  return (
    <div className={`${WRAP} border-amber-200 bg-amber-50 text-amber-900`} role="status">
      <p>
        <strong className="font-black">
          {needsGuardian
            ? 'We need a parent or guardian to approve your account.'
            : access.status === CONSENT_STATUS.EXPIRED
              ? 'The approval link we sent has expired.'
              : 'Waiting for a parent or guardian to approve your account.'}
        </strong>{' '}
        {needsGuardian
          ? (OFFERED_CONTACT_CHANNELS.includes(CONTACT_CHANNEL.WHATSAPP)
            ? 'Add their email or WhatsApp number and we will send them a link.'
            : 'Add their email address and we will send them a link.')
          : 'You can keep reading lessons and past papers. The leaderboard unlocks once they approve.'}
      </p>

      {needsGuardian && !adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-2 font-black underline"
        >
          Add a parent or guardian
        </button>
      )}

      {needsGuardian && adding && (
        <form onSubmit={addGuardian} className="mt-2 space-y-2">
          {OFFERED_CONTACT_CHANNELS.length > 1 && (
            <div className="flex gap-2">
              {OFFERED_CONTACT_CHANNELS.map((value) => [value, BANNER_CHANNEL_LABELS[value]]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => { setMethod(value); setContact('') }}
                  aria-pressed={method === value}
                  className={`px-2.5 py-1 rounded-radius-md border text-[12px] font-bold ${
                    method === value ? 'border-amber-700 bg-amber-100' : 'border-amber-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <input
            type={method === 'email' ? 'email' : 'tel'}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            aria-label={method === 'email' ? "Parent or guardian's email" : "Parent or guardian's WhatsApp number"}
            placeholder={method === 'email' ? 'parent@example.com' : '+260 97 1234567'}
            className="w-full rounded-radius-md border border-amber-300 bg-white px-2.5 py-1.5 text-[13px]"
          />
          <button
            type="submit"
            disabled={busy}
            className="font-black underline disabled:opacity-60"
          >
            {busy ? 'Sending…' : 'Send them a link'}
          </button>
        </form>
      )}

      {!needsGuardian && (
        <button
          type="button"
          onClick={resend}
          disabled={busy}
          className="mt-2 font-black underline disabled:opacity-60"
        >
          {busy ? 'Sending…' : 'Resend the link'}
        </button>
      )}

      {note && <p className="mt-1.5 text-[12px]">{note}</p>}
    </div>
  )
}
