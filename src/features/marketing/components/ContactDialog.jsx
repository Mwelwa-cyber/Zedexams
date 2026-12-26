import { useEffect, useRef, useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { sendOrQueue } from '../../../shared/utils/sendOrQueue.js'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { XMarkIcon, CheckCircleIcon, AlertTriangle } from '../../../shared/components/icons'

const ROLES = [
  { value: 'parent',  label: 'Parent / guardian' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'school',  label: 'School / admin' },
  { value: 'learner', label: 'Learner' },
  { value: 'other',   label: 'Other' },
]

// A learner's form wears the learner buttons: 48px, one orange (learnerTheme.css).
const LEARNER_BTN = '!min-h-[48px] !text-base !rounded-2xl'
const LEARNER_MAIN = { background: 'var(--lhx-action, var(--accent))', color: 'var(--lhx-action-ink, var(--accent-text, #fff))' }

// A report about a child's safety gets the helpline on the form itself, and the
// server marks it urgent by this source (functions/learnerSafety).
const SAFETY_SOURCE = 'child-safety'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** What is wrong with the box above it. */
function FieldError({ id, children }) {
  if (!children) return null
  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm font-bold text-danger">
      <Icon as={AlertTriangle} size="sm" className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

function Childline() {
  return (
    <p className="mt-2 text-sm theme-text">
      If a child is in danger now, call Childline Zambia on{' '}
      <a className="font-black underline theme-accent-text" href="tel:116">116</a> (free) or the police.
    </p>
  )
}

/**
 * The contact form, shared by the public pages and the signed-in help pages.
 *
 * A signed-in page may pass `sender` ({ name, email, role }). When both name
 * and email are known the form asks for neither, nor who they are, and shows
 * the address the reply goes to. Without it the form is as it always was.
 *
 * With `role: 'learner'` it asks a child for as little as it can: the message,
 * and an email only when the account has none to write back to. Never a phone
 * number.
 */
export default function ContactDialog({
  open,
  onClose,
  source = 'marketing-page',
  sender = null,
  title = 'Talk to us',
  messagePlaceholder = "Tell us a bit about what you'd like to do with ZedExams.",
}) {
  const senderName = String(sender?.name || '').trim()
  const senderEmail = String(sender?.email || '').trim()
  const senderRole = ROLES.some((r) => r.value === sender?.role) ? sender.role : ''
  const knowsSender = Boolean(senderName) && EMAIL_RE.test(senderEmail)
  const isLearner = sender?.role === 'learner'
  const isSafety = source === SAFETY_SOURCE
  const asksName = isLearner ? !senderName : !knowsSender
  const mainBtn = isLearner ? { className: LEARNER_BTN, style: LEARNER_MAIN } : {}
  const firstField = asksName ? 'name' : knowsSender ? 'message' : 'email'

  const panelRef = useRef(null)
  const firstFieldRef = useRef(null)

  const [name, setName] = useState(senderName)
  const [email, setEmail] = useState(senderEmail)
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState(senderRole)
  const [message, setMessage] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [queued, setQueued] = useState(false) // saved on the device, not sent yet
  const [done, setDone] = useState(false)
  // { field, text }: field is the box to fix, or '' when sending itself failed.
  const [error, setError] = useState(null)

  // A fresh form each time it opens. Focus in, Tab, Escape and focus back are
  // useFocusTrap's; the phone's or browser's Back closes it like Escape does.
  useEffect(() => {
    if (!open) return
    setError(null)
    setDone(false)
  }, [open])
  useFocusTrap(panelRef, { active: open, initialFocusRef: firstFieldRef, onEscape: onClose })
  useBackClosesPopup(open)

  // The account can finish loading after the form is mounted. Only an empty box
  // is filled, so nothing typed is replaced.
  useEffect(() => {
    if (senderName) setName((v) => v || senderName)
    if (senderEmail) setEmail((v) => v || senderEmail)
    if (senderName || senderEmail) setRole(senderRole)
  }, [senderName, senderEmail, senderRole])

  // The page behind must not scroll while the form is open.
  useEffect(() => {
    if (!open) return undefined
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => { root.style.overflow = before }
  }, [open])

  if (!open) return null

  function validate() {
    if (!name.trim()) return { field: 'name', text: 'Please enter your name.' }
    if (!EMAIL_RE.test(email.trim())) return { field: 'email', text: 'Please enter a valid email address.' }
    if (!message.trim()) return { field: 'message', text: 'Please write a short message.' }
    return null
  }

  /** Props that tie a box to its own message. */
  function invalidProps(field) {
    if (error?.field !== field) return {}
    return { 'aria-invalid': true, 'aria-describedby': `contact-${field}-error` }
  }
  const boxClass = (field) => `w-full rounded-xl border theme-card px-4 py-2.5 text-sm theme-text outline-none focus:border-[color:var(--accent)] ${error?.field === field ? 'border-[color:var(--danger-fg)]' : 'theme-border'}`
  const errorFor = (field) => <FieldError id={`contact-${field}-error`}>{error?.field === field && error.text}</FieldError>

  async function handleSubmit(e) {
    e.preventDefault()
    if (submitting) return
    const v = validate()
    if (v) {
      setError(v)
      panelRef.current?.querySelector(`#contact-${v.field}`)?.focus()
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const payload = {
        name: name.trim().slice(0, 100),
        email: email.trim().slice(0, 200),
        message: message.trim().slice(0, 2000),
        source: source.slice(0, 60),
        createdAt: serverTimestamp(),
      }
      const trimmedPhone = phone.trim().slice(0, 30)
      if (trimmedPhone) payload.phone = trimmedPhone
      if (role) payload.role = role
      const outcome = await sendOrQueue(addDoc(collection(db, 'contactMessages'), payload), {
        onLateError: (err) => console.error('Contact form submit failed after queueing', err),
      })
      setQueued(outcome === 'queued')
      setDone(true)
      // Clear sensitive fields after success
      setName(senderName); setEmail(senderEmail); setPhone(''); setMessage(''); setRole(senderRole)
    } catch (err) {
      console.error('Contact form submit failed', err)
      setError({ field: '', text: "Sorry, we couldn't send that just now. Please try again, or message us on WhatsApp." })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[97] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-dialog-title"
    >
      <button
        type="button"
        aria-label="Close contact form"
        onClick={() => onClose?.()}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
      />

      <div
        ref={panelRef}
        className="sheet-safe relative theme-card border theme-border rounded-t-3xl sm:rounded-3xl shadow-elev-xl w-full sm:max-w-lg max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between px-6 pt-6 pb-2">
          <div>
            <h2 id="contact-dialog-title" className="font-display font-black text-2xl theme-text">
              {title}
            </h2>
            <p className="text-sm theme-text-muted mt-1">
              {isSafety ? 'A person reads this.' : 'We usually reply within one working day.'}
              {knowsSender && <> We will write to {senderEmail}.</>}
            </p>
            {isSafety && <Childline />}
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close"
            className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full theme-text-muted hover:theme-bg-subtle hover:theme-text disabled:opacity-50"
          >
            <Icon as={XMarkIcon} size="md" />
          </button>
        </div>

        {done ? (
          <div className="px-6 pb-8 pt-2 text-center">
            <div
              className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full mb-4"
              style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-fg)' }}
            >
              <Icon as={CheckCircleIcon} size="xl" />
            </div>
            <h3 className="font-display font-black text-xl theme-text mb-1">{queued ? 'Message saved' : 'Message sent'}</h3>
            <p className="theme-text-muted text-sm mb-6">
              {queued
                ? 'It will send when you are back online.'
                : isSafety
                  ? 'Thank you for telling us. We will write to you by email.'
                  : "Thanks for reaching out — we'll get back to you by email."}
            </p>
            <Button variant="primary" onClick={() => onClose?.()} fullWidth {...mainBtn}>
              Close
            </Button>
          </div>
        ) : (
          <form className="px-6 pb-6 pt-2 space-y-4" onSubmit={handleSubmit} noValidate>
            {asksName && (
            <div>
              <label htmlFor="contact-name" className="block text-sm font-black theme-text mb-1.5">
                Your name
              </label>
              <input
                ref={firstFieldRef}
                id="contact-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
                autoComplete="name"
                {...invalidProps('name')}
                className={boxClass('name')}
                placeholder="Mwansa Phiri"
              />
              {errorFor('name')}
            </div>
            )}

            {!(knowsSender && isLearner) && (
            <div className={`grid grid-cols-1 gap-3 ${knowsSender || isLearner ? '' : 'sm:grid-cols-2'}`}>
              {!knowsSender && (
              <div>
                <label htmlFor="contact-email" className="block text-sm font-black theme-text mb-1.5">
                  Email
                </label>
                <input
                  ref={firstField === 'email' ? firstFieldRef : undefined}
                  id="contact-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={200}
                  required
                  autoComplete="email"
                  {...invalidProps('email')}
                  className={boxClass('email')}
                  placeholder="you@example.com"
                />
                {errorFor('email')}
                {isLearner && (
                  <p className="mt-1 text-xs theme-text-muted">So we can write back. Your parent&rsquo;s email is fine.</p>
                )}
              </div>
              )}
              {!isLearner && (
              <div>
                <label htmlFor="contact-phone" className="block text-sm font-black theme-text mb-1.5">
                  Phone <span className="theme-text-muted font-normal">(optional)</span>
                </label>
                <input
                  id="contact-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  maxLength={30}
                  autoComplete="tel"
                  className={boxClass('phone')}
                  placeholder="+260 ..."
                />
              </div>
              )}
            </div>
            )}

            {!knowsSender && !isLearner && (
            <div>
              <label htmlFor="contact-role" className="block text-sm font-black theme-text mb-1.5">
                I'm a…
              </label>
              <select
                id="contact-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className={boxClass('role')}
              >
                <option value="">Choose one</option>
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            )}

            <div>
              <label htmlFor="contact-message" className="block text-sm font-black theme-text mb-1.5">
                Message
              </label>
              <textarea
                ref={firstField === 'message' ? firstFieldRef : undefined}
                id="contact-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                required
                {...invalidProps('message')}
                className={`${boxClass('message')} resize-y`}
                placeholder={messagePlaceholder}
              />
              {errorFor('message')}
              <div className="mt-1 text-xs theme-text-muted text-right">
                {message.length} / 2000
              </div>
            </div>

            {error && !error.field && (
              <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-subtle text-danger px-3 py-2 text-sm border" style={{ borderColor: 'var(--danger-fg)' }}>
                <Icon as={AlertTriangle} size="sm" className="mt-0.5 shrink-0" />
                <span>{error.text}</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onClose?.()}
                className={isLearner ? LEARNER_BTN : ''}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={submitting} {...mainBtn}>
                Send message
              </Button>
            </div>

            <p className="pt-3 text-center text-xs theme-text-muted">
              Prefer email? Write to{' '}
              <a className="underline theme-accent-text" href="mailto:support@zedexams.com">
                support@zedexams.com
              </a>
              .
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
