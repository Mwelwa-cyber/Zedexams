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
import EmailOwnerChoice, { EMAIL_OWNER } from './EmailOwnerChoice'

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
 *     is Resend, paced by the server (the recipient did not ask for any of
 *     this), or a different address. A child who skipped the question at
 *     sign-up is also `pending`, with no contact on file: there is nobody to
 *     resend to, so they get the add form instead.
 *
 *   unknown — an account created before this flow existed. The action is to
 *     ADD a guardian, because we have never asked. This is the migration
 *     prompt, and it is deliberately not blocking: `enforceGuardianConsentMigration`
 *     is off by default, so these learners keep working while the fleet
 *     migrates. The banner is how the fleet migrates.
 *
 * Before the add form, a learner nobody has been asked for says whose address
 * they sign in with (2026-12-29). Most of them use a parent's, and typing it in
 * the box was refused as their own. A parent's gets the same one email that
 * sign-up sends (`signInAddress`); nothing goes to anyone until the tap.
 *
 *   denied — a guardian said no. There is no action a child can take, so the
 *     banner offers none; it points at support, which is the only real route.
 *
 * A granted or adult account renders nothing at all.
 *
 * Mounted on Settings › Guardian and in the Guardian Zone. `initialContact`
 * fills the box with an address the learner already typed on that page; it is
 * never sent without a tap.
 */

// The learner shell's amber tokens, which have a Night value of their own.
const AMBER = 'border-[color:var(--lhx-amber-line,#ffd488)] bg-[color:var(--lhx-amber-wash,#fff2d6)] text-[color:var(--lhx-amber-ink,#8a5610)]'
const WRAP = 'rounded-[16px] border px-4 py-3 text-[14px] leading-relaxed mb-3'
const ACTION = 'inline-flex items-center justify-center min-h-[44px] rounded-[12px] px-4 font-black disabled:opacity-60'
const MAIN = `${ACTION} bg-amber-800 text-white`
const QUIET = `${ACTION} underline bg-transparent shadow-none`

const SENDING_FAILED = 'We could not send that just now. Please try again in a moment.'

/** The server's own words when it sent some ("in 15 minutes"), else ours. */
function sendError(err) {
  const spoke = ['functions/resource-exhausted', 'functions/invalid-argument', 'functions/failed-precondition'].includes(err?.code)
  return (spoke && err?.message) || SENDING_FAILED
}

const BANNER_CHANNEL_LABELS = {
  [CONTACT_CHANNEL.WHATSAPP]: 'WhatsApp',
  [CONTACT_CHANNEL.EMAIL]: 'Email',
}

export default function GuardianConsentBanner({ initialContact = '' }) {
  const { currentUser, userProfile } = useAuth()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  // null until the learner types here, so the prefill can arrive later.
  const [typed, setTyped] = useState(null)
  // Same default and same offer as the sign-up step (email only since
  // 2026-12-19) — the two must not disagree about one decision. See
  // guardianContactCore.
  const [method, setMethod] = useState(DEFAULT_CONTACT_CHANNEL)
  const [adding, setAdding] = useState(false)
  // Whose address they sign in with, and whether they have said "mine".
  const [owner, setOwner] = useState('')
  const [ownEmail, setOwnEmail] = useState(false)
  const contact = typed ?? (method === CONTACT_CHANNEL.EMAIL ? String(initialContact || '') : '')

  const access = useMemo(
    // enforceMigration is deliberately NOT passed: this banner should appear
    // for an unmigrated account whether or not enforcement is switched on.
    // Showing it early is how guardians get collected before the switch.
    () => resolveLearnerAccess(userProfile),
    [userProfile],
  )

  const send = useCallback(async (payload) => {
    setBusy(true)
    setNote('')
    try {
      const res = await sendGuardianConsentRequest(payload)
      if (res?.waLink) {
        // WhatsApp: we cannot message a guardian who has never contacted us
        // (Meta's 24-hour window), so the composer opens on this device with
        // the message pre-filled.
        window.open(res.waLink, '_blank', 'noopener')
        setNote('WhatsApp is open. Send the message to your parent or guardian.')
      } else {
        setNote('Sent. Ask them to check their email, and the spam folder too.')
      }
      setAdding(false)
    } catch (err) {
      setNote(sendError(err))
    } finally {
      setBusy(false)
    }
  }, [])

  const addGuardian = useCallback((event) => {
    event.preventDefault()
    // The shared normaliser, not a second regex: the one this replaced
    // accepted any nine-to-fifteen digits as a WhatsApp number, so a landline
    // or a truncated number was sent a message nobody ever received.
    const checked = normalizeGuardianContact({ contact, channel: method })
    if (!checked.ok) {
      setNote(checked.message)
      return
    }
    // The contact is handed to the SERVER, not written from here.
    // firestore.rules blocks the client from touching `guardian` at all,
    // because a client that could edit the contact could edit
    // consentStatus alongside it and approve its own account.
    send({ contact: checked.value, channel: method })
  }, [contact, method, send])

  function answerOwner(event) {
    event.preventDefault()
    if (!owner) { setNote('Please choose one.'); return }
    setNote('')
    if (owner === EMAIL_OWNER.LEARNER) { setOwnEmail(true); return }
    send({ signInAddress: true })
  }

  function stopAdding() {
    setAdding(false)
    setNote('')
    setOwner('')
    setOwnEmail(false)
  }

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

  const asked = String(userProfile.guardian?.contact || '').trim()
  // Nobody has been asked yet: an older account, or a learner who chose
  // "I'll do this later" at sign-up.
  const needsGuardian = access.status === CONSENT_STATUS.UNKNOWN || !asked
  // Not asked when they have already typed a grown-up's address on this page
  // that is not the one they sign in with.
  const signInEmail = String(currentUser.email || '').trim()
  const typedHere = String(initialContact || '').trim().toLowerCase()
  const askOwner = !asked && !ownEmail && Boolean(signInEmail) &&
    (!typedHere || typedHere === signInEmail.toLowerCase())

  return (
    <div className={`${WRAP} ${AMBER}`} role="status">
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
          : <>We asked <span className="font-bold break-words">{asked}</span>.</>}{' '}
        Notes, past papers, quizzes and games still work. Your name shows on the leaderboard once they approve.
      </p>

      {adding && askOwner ? (
        <form onSubmit={answerOwner} noValidate className="mt-2 space-y-2">
          <EmailOwnerChoice
            legend={`You sign in with ${signInEmail}. Whose email is this?`}
            value={owner}
            onChange={(value) => { setOwner(value); setNote('') }}
          />
          {owner === EMAIL_OWNER.GUARDIAN && (
            <p className="text-[13px]">We will send them one email, asking if it is okay for you to use ZedExams.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={MAIN}>
              {busy ? 'Sending…' : owner === EMAIL_OWNER.GUARDIAN ? 'Send the email' : 'Continue'}
            </button>
            <button type="button" disabled={busy} onClick={stopAdding} className={QUIET}>
              Cancel
            </button>
          </div>
        </form>
      ) : adding ? (
        <form onSubmit={addGuardian} noValidate className="mt-2 space-y-2">
          {OFFERED_CONTACT_CHANNELS.length > 1 && (
            <div className="flex gap-2">
              {OFFERED_CONTACT_CHANNELS.map((value) => [value, BANNER_CHANNEL_LABELS[value]]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => { setMethod(value); setTyped(null) }}
                  aria-pressed={method === value}
                  className={`min-h-[44px] px-3 rounded-[12px] border text-[13px] font-bold ${
                    method === value ? 'border-current underline' : 'border-[color:var(--lhx-amber-line,#ffd488)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <input
            type={method === 'email' ? 'email' : 'tel'}
            inputMode={method === 'email' ? 'email' : 'tel'}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={contact}
            onChange={(e) => setTyped(e.target.value)}
            aria-label={method === 'email' ? "Parent or guardian's email" : "Parent or guardian's WhatsApp number"}
            placeholder={method === 'email' ? 'parent@example.com' : '+260 97 1234567'}
            className="w-full min-h-[44px] rounded-[12px] border border-[color:var(--lhx-amber-line,#ffd488)] bg-[color:var(--lhx-card,#fff)] text-[color:var(--lhx-ink,#23264d)] px-3 text-[16px]"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={MAIN}>
              {busy ? 'Sending…' : 'Send them a link'}
            </button>
            <button type="button" disabled={busy} onClick={stopAdding} className={QUIET}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {needsGuardian ? (
            <button type="button" onClick={() => { setNote(''); setAdding(true) }} className={MAIN}>
              Add a parent or guardian
            </button>
          ) : (
            <>
              <button type="button" onClick={() => send()} disabled={busy} className={MAIN}>
                {busy ? 'Sending…' : 'Resend the link'}
              </button>
              <button type="button" onClick={() => { setNote(''); setAdding(true) }} disabled={busy} className={QUIET}>
                Use a different email
              </button>
            </>
          )}
        </div>
      )}

      {note && <p className="mt-2 text-[13px] font-bold">{note}</p>}
    </div>
  )
}
