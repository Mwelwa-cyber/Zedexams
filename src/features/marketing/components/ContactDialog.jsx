import { useEffect, useRef, useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { sendOrQueue } from '../../../shared/utils/sendOrQueue.js'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import { XMarkIcon, CheckCircleIcon, AlertTriangle } from '../../../shared/components/icons'

const ROLES = [
  { value: 'parent',  label: 'Parent / guardian' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'school',  label: 'School / admin' },
  { value: 'learner', label: 'Learner' },
  { value: 'other',   label: 'Other' },
]

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * The contact form, shared by the public pages and the signed-in help pages.
 *
 * A signed-in page may pass `sender` ({ name, email, role }). When both name
 * and email are known the form asks for neither, nor who they are, and shows
 * the address the reply goes to. Without it the form is as it always was.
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
  const senderRole = ROLES.some((r) => r.value === sender?.role) ? sender.role : 'parent'
  const knowsSender = Boolean(senderName) && EMAIL_RE.test(senderEmail)

  const panelRef = useRef(null)
  const firstFieldRef = useRef(null)
  const previouslyFocused = useRef(null)

  const [name, setName] = useState(senderName)
  const [email, setEmail] = useState(senderEmail)
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState(senderRole)
  const [message, setMessage] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [queued, setQueued] = useState(false) // saved on the device, not sent yet
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  // Reset state on open, restore focus on close
  useEffect(() => {
    if (open) {
      previouslyFocused.current = document.activeElement
      requestAnimationFrame(() => firstFieldRef.current?.focus())
      setError('')
      setDone(false)
    } else if (previouslyFocused.current instanceof HTMLElement) {
      previouslyFocused.current.focus()
    }
  }, [open])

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

  // Escape closes
  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  function validate() {
    if (!name.trim()) return 'Please enter your name.'
    if (!EMAIL_RE.test(email.trim())) return 'Please enter a valid email address.'
    if (!message.trim()) return 'Please write a short message.'
    if (message.trim().length > 2000) return 'Message is too long (max 2000 characters).'
    return ''
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (submitting) return
    const v = validate()
    if (v) { setError(v); return }
    setError('')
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
      setError("Sorry, we couldn't send that just now. Please try again, or message us on WhatsApp.")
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
        className="relative theme-card border theme-border rounded-t-3xl sm:rounded-3xl shadow-elev-xl w-full sm:max-w-lg max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between px-6 pt-6 pb-2">
          <div>
            <h2 id="contact-dialog-title" className="font-display font-black text-2xl theme-text">
              {title}
            </h2>
            <p className="text-sm theme-text-muted mt-1">
              We usually reply within one working day.
              {knowsSender && <> We will write to {senderEmail}.</>}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close"
            className="rounded-full p-2 theme-text-muted hover:theme-bg-subtle hover:theme-text disabled:opacity-50"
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
                : "Thanks for reaching out — we'll get back to you by email."}
            </p>
            <Button variant="primary" onClick={() => onClose?.()} fullWidth>
              Close
            </Button>
          </div>
        ) : (
          <form className="px-6 pb-6 pt-2 space-y-4" onSubmit={handleSubmit} noValidate>
            {!knowsSender && (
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
                className="w-full rounded-xl border theme-border theme-card px-4 py-2.5 text-sm theme-text outline-none focus:border-[color:var(--accent)]"
                placeholder="Mwansa Phiri"
              />
            </div>
            )}

            <div className={`grid grid-cols-1 gap-3 ${knowsSender ? '' : 'sm:grid-cols-2'}`}>
              {!knowsSender && (
              <div>
                <label htmlFor="contact-email" className="block text-sm font-black theme-text mb-1.5">
                  Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={200}
                  required
                  className="w-full rounded-xl border theme-border theme-card px-4 py-2.5 text-sm theme-text outline-none focus:border-[color:var(--accent)]"
                  placeholder="you@example.com"
                />
              </div>
              )}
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
                  className="w-full rounded-xl border theme-border theme-card px-4 py-2.5 text-sm theme-text outline-none focus:border-[color:var(--accent)]"
                  placeholder="+260 ..."
                />
              </div>
            </div>

            {!knowsSender && (
            <div>
              <label htmlFor="contact-role" className="block text-sm font-black theme-text mb-1.5">
                I'm a…
              </label>
              <select
                id="contact-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full rounded-xl border theme-border theme-card px-4 py-2.5 text-sm theme-text outline-none focus:border-[color:var(--accent)]"
              >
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
                ref={knowsSender ? firstFieldRef : undefined}
                id="contact-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                required
                className="w-full rounded-xl border theme-border theme-card px-4 py-2.5 text-sm theme-text outline-none focus:border-[color:var(--accent)] resize-y"
                placeholder={messagePlaceholder}
              />
              <div className="mt-1 text-xs theme-text-muted text-right">
                {message.length} / 2000
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-danger-subtle text-danger px-3 py-2 text-sm border" style={{ borderColor: 'var(--danger-fg)' }}>
                <Icon as={AlertTriangle} size="sm" className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onClose?.()}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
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
