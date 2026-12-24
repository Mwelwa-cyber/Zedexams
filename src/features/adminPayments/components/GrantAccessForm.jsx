import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import { findUserById } from '../../../hooks/firestore/adminData'
import { PLANS, daysUntilExpiry, hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { resolveTermEnd } from '../../../engines/payment-engine/subscriptionUpgrade'
import { adminGrantPremium, adminRevokePremium } from '../lib/adminPaymentsService'
import { sendActivationConfirmation } from '../lib/whatsapp'
import { customerWhatsAppUrl, dayWords, grantMessage, kwacha, planGroupsFor } from '../lib/paymentWords'
import { arrivedZMW, refundLabel } from '../../../shared/utils/paymentMoney'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

const LABEL = 'mb-1 block text-sm font-bold theme-text'
const INPUT = 'theme-input w-full rounded-xl border theme-border px-3 py-2.5 text-base min-h-[44px]'
const ADMIN_ROLES = ['admin', 'superAdmin']
const looksLikeEmail = (v) => v.includes('@') && v.includes('.')

/** The person's own plan with an end date or for life; a free trial is not one an admin can end. */
const hasOwnPlan = (u) => hasPremiumAccess(u) && !ADMIN_ROLES.includes(u.role)
  && (daysUntilExpiry(u) != null || u.subscriptionLifetime === true)

function PersonCard({ user, lastPayment, preview, onEnd }) {
  const daysLeft = daysUntilExpiry(user)
  const isAdmin = ADMIN_ROLES.includes(user.role)
  const planLabel = PLANS[user.subscriptionPlan]?.name || 'A plan'
  let plan = 'No plan now'
  if (isAdmin) plan = 'Admins can open everything already'
  else if (hasOwnPlan(user)) plan = `${planLabel} plan, ${daysLeft == null ? 'with no end date' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}`
  else if (hasPremiumAccess(user)) plan = 'On the free trial'
  return (
    <div className="rounded-xl border theme-border theme-bg-subtle p-3 text-sm" data-testid="grant-person">
      <p className="break-words font-black theme-text">
        {user.displayName || user.email || 'No name'}
        <span className="ml-2 font-normal theme-text-muted">{user.role === 'teacher' ? 'Teacher' : isAdmin ? 'Admin' : 'Learner'}</span>
      </p>
      <p className="theme-text">{plan}</p>
      {lastPayment && (
        <p className="theme-text-muted">
          Last payment: {kwacha(arrivedZMW(lastPayment))}{lastPayment.createdAt ? ` on ${dayWords(lastPayment.createdAt)}` : ''}{refundLabel(lastPayment) ? ` (${refundLabel(lastPayment).toLowerCase()})` : ''}
        </p>
      )}
      {preview && <p className="mt-1 text-blue-700">{preview}</p>}
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link to={`/admin/users/${encodeURIComponent(user.id)}`} className="inline-flex min-h-[44px] items-center font-bold theme-accent-text underline underline-offset-2">Open their page</Link>
        {hasOwnPlan(user) && (
          <button type="button" onClick={onEnd} className="min-h-[44px] font-bold text-red-700 underline underline-offset-2">End their plan</button>
        )}
      </p>
    </div>
  )
}

/**
 * Give somebody a plan by hand: a gift, or because they paid outside the site.
 * `forUid` fills the person in (the link on their own page). The server writes
 * the plan, the payment record and the activity log together.
 */
export default function GrantAccessForm({ forUid = '', onClearFor, onChanged }) {
  const { currentUser } = useAuth()
  const { findUserByEmail, getMyPayments, grantAccessByEmail, revokePremium } = useFirestore()
  const toast = useToast()

  const [email, setEmail] = useState('')
  const [target, setTarget] = useState(null) // { uid } | { email }
  const [lookup, setLookup] = useState(null) // { user, lastPayment } | { notFound } | { failed }
  const [looking, setLooking] = useState(false)
  const [phone, setPhone] = useState('')
  // The number the lookup filled in, so changing the person can take it back
  // out. A number the admin typed is never touched.
  const autoPhoneRef = useRef('')
  const [planId, setPlanId] = useState('monthly')
  const [days, setDays] = useState(PLANS.monthly.durationDays)
  const [kind, setKind] = useState('')
  const [amount, setAmount] = useState(String(PLANS.monthly.priceZMW))
  const [reference, setReference] = useState('')
  const [asking, setAsking] = useState('') // 'grant' | 'end'
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)

  const user = lookup?.user || null
  const groups = planGroupsFor(user)
  const plan = PLANS[planId]
  const daysNum = Math.round(Number(days)) || plan.durationDays || 30
  const free = kind === 'free'
  const amountNum = Number(amount)
  const amountOk = free || (amount.trim() !== '' && Number.isFinite(amountNum) && amountNum > 0)
  const name = user?.displayName || user?.email || 'this person'
  const lifetime = user?.subscriptionLifetime === true && !user.subscriptionExpiry
  const end = user && daysNum > 0 && !lifetime ? resolveTermEnd({ user, planId, days: daysNum }) : null

  const choosePlan = useCallback((id) => {
    setPlanId(id)
    setDays(PLANS[id].durationDays ?? 30)
    setAmount(String(PLANS[id].priceZMW ?? ''))
  }, [])

  useEffect(() => { if (forUid) setTarget({ uid: forUid }) }, [forUid])

  // Find the person. An email is looked up once the typing stops.
  useEffect(() => {
    if (!target) { setLookup(null); setLooking(false); return undefined }
    let cancelled = false
    setLooking(true)
    setLookup(null)
    const handle = setTimeout(async () => {
      let next
      try {
        const found = target.uid ? await findUserById(target.uid) : await findUserByEmail(target.email)
        if (!found) next = { notFound: true }
        else {
          const [lastPayment] = await getMyPayments(found.id, { limit: 1 })
          next = { user: found, lastPayment: lastPayment || null }
        }
      } catch { next = { failed: true } }
      if (cancelled) return
      setLookup(next)
      setLooking(false)
      if (!next.user) return
      if (target.uid) setEmail(next.user.email || '')
      const onFile = next.user.subscriptionPhoneNumber || next.lastPayment?.phoneNumber || ''
      if (onFile) {
        autoPhoneRef.current = onFile
        setPhone((typed) => (typed.trim() ? typed : onFile))
      }
    }, target.uid ? 0 : 400)
    return () => { cancelled = true; clearTimeout(handle) }
  }, [target, findUserByEmail, getMyPayments])

  // A plan the person cannot use must not stay chosen from the last one.
  useEffect(() => {
    if (!user) return
    const [{ ids }] = planGroupsFor(user)
    if (!ids.includes(planId)) choosePlan(ids.includes('monthly') ? 'monthly' : ids[0])
  }, [user, planId, choosePlan])

  function typeEmail(value) {
    setEmail(value)
    const filled = autoPhoneRef.current
    autoPhoneRef.current = ''
    if (filled) setPhone((current) => (current === filled ? '' : current))
    const clean = value.trim().toLowerCase()
    setTarget(looksLikeEmail(clean) ? { email: clean } : null)
    if (forUid) onClearFor?.()
  }

  function submit(e) {
    e.preventDefault()
    if (user && kind && amountOk) setAsking('grant')
  }

  async function grant() {
    setBusy(true)
    const toPhone = phone.trim()
    try {
      const res = await adminGrantPremium(
        {
          uid: user.id,
          planId,
          durationDays: daysNum,
          payment: { kind, amountZMW: free ? 0 : amountNum, paymentReference: reference.trim(), phoneNumber: toPhone },
        },
        () => grantAccessByEmail({
          email: user.email, planId, durationDays: daysNum, paymentReference: reference, phoneNumber: toPhone,
          adminId: currentUser.uid, free, amountZMW: free ? 0 : amountNum,
        }),
      )
      const expiry = res?.data?.expiresAtMs ?? res?.expiry ?? null
      const untilWords = dayWords(expiry)
      const message = grantMessage({
        name: user.displayName, planLabel: plan.name, email: user.email, untilWords, free, amountZMW: amountNum,
      })
      // Soft: with no WhatsApp set up, or a refused message, the admin still
      // has the words below to send by hand.
      let sent = null
      if (toPhone) {
        try { sent = (await sendActivationConfirmation({ phone: toPhone, body: message })).status === 'sent' } catch { sent = false }
      }
      setDone({ name, planLabel: plan.name, untilWords, phone: toPhone, message, sent })
      toast.success(`Done. ${name} has the ${plan.name} plan${untilWords ? ` until ${untilWords}` : ''}.`)
      autoPhoneRef.current = ''
      setEmail(''); setPhone(''); setReference(''); setKind(''); setTarget(null)
      choosePlan('monthly')
      if (forUid) onClearFor?.()
      onChanged?.()
    } catch (err) {
      toast.error(serverMessage(err) || 'That did not work. Nothing was changed. Try again.')
    }
    setBusy(false)
    setAsking('')
  }

  async function endPlan() {
    setBusy(true)
    try {
      await adminRevokePremium({ uid: user.id }, () => revokePremium(user.id))
      toast.success(`${name} is on the free plan now.`)
      setTarget((t) => ({ ...t }))
      onChanged?.()
    } catch (err) {
      toast.error(serverMessage(err) || 'That did not work. Nothing was changed. Try again.')
    }
    setBusy(false)
    setAsking('')
  }

  function copyMessage() {
    if (!navigator.clipboard?.writeText) { toast.error('Could not copy. Press and hold the message to copy it.'); return }
    navigator.clipboard.writeText(done.message)
      .then(() => toast.success('Message copied.'))
      .catch(() => toast.error('Could not copy. Press and hold the message to copy it.'))
  }

  let missing = ''
  if (!user) missing = looking ? 'Looking for this person…' : 'Type the email of a person who has an account.'
  else if (!kind) missing = 'Choose why you are giving access.'
  else if (!amountOk) missing = 'Type the amount they paid.'

  return (
    <section className="theme-card theme-border rounded-2xl border p-4 shadow-sm sm:p-5" aria-label="Give access" id="give-access">
      <h2 className="mb-3 text-base font-black theme-text">Give access by hand</h2>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="grant-email" className={LABEL}>Their email</label>
          <input id="grant-email" type="email" autoComplete="off" value={email} onChange={(e) => typeEmail(e.target.value)} placeholder="parent.mwape@gmail.com" className={INPUT} />
        </div>

        {looking && <p className="text-sm theme-text-muted" role="status">Looking for this person…</p>}
        {lookup?.failed && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border theme-border p-3 text-sm">
            <p className="font-bold theme-text">Could not check. Try again.</p>
            <Button variant="secondary" size="sm" className="!min-h-[44px]" onClick={() => setTarget((t) => ({ ...t }))}>Try again</Button>
          </div>
        )}
        {lookup?.notFound && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900">
            {target?.uid ? 'This account could not be found. It may have been deleted.' : 'No account with that email. Ask them to sign up at zedexams.com first.'}
          </p>
        )}
        {user && (
          <PersonCard
            user={user}
            lastPayment={lookup.lastPayment}
            preview={end && daysUntilExpiry(user) > 0 ? `Days they still have are kept: the plan will run until ${dayWords(end)}.` : ''}
            onEnd={() => setAsking('end')}
          />
        )}

        <fieldset>
          <legend className={LABEL}>Why are you giving access?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ['free', 'Free access', 'A gift. Not counted as income.'],
              ['paid_outside', 'They paid me outside the site', 'Counted as income.'],
            ].map(([id, title, hint]) => (
              <label key={id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${kind === id ? 'border-[var(--accent)] theme-bg-subtle' : 'theme-border'}`}>
                <input type="radio" name="grant-kind" value={id} checked={kind === id} onChange={() => setKind(id)} className="mt-1" />
                <span className="text-sm">
                  <span className="block font-bold theme-text">{title}</span>
                  <span className="theme-text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="grant-plan" className={LABEL}>Plan</label>
            <select id="grant-plan" value={planId} onChange={(e) => choosePlan(e.target.value)} className={INPUT}>
              {groups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.ids.map((id) => <option key={id} value={id}>{PLANS[id].name} ({kwacha(PLANS[id].priceZMW)}, {PLANS[id].durationDays} day{PLANS[id].durationDays === 1 ? '' : 's'})</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="grant-days" className={LABEL}>For how many days</label>
            <input id="grant-days" type="number" inputMode="numeric" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} className={INPUT} />
          </div>
          {kind === 'paid_outside' && (
            <>
              <div>
                <label htmlFor="grant-amount" className={LABEL}>How much they paid (Kwacha)</label>
                <input id="grant-amount" type="number" inputMode="decimal" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={INPUT} />
              </div>
              <div>
                <label htmlFor="grant-reference" className={LABEL}>Payment reference <span className="font-normal theme-text-muted">(if you have it)</span></label>
                <input id="grant-reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="MP260524.1422.A12345" className={INPUT} />
              </div>
            </>
          )}
          <div>
            <label htmlFor="grant-phone" className={LABEL}>WhatsApp number <span className="font-normal theme-text-muted">(to tell them)</span></label>
            <input id="grant-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0977 740 465" className={INPUT} />
          </div>
        </div>

        <Button type="submit" size="lg" fullWidth disabled={Boolean(missing) || busy}>Give this plan</Button>
        {missing && <p className="text-center text-sm theme-text-muted">{missing}</p>}
      </form>

      {done && (
        <div className="mt-4 rounded-2xl border-2 border-green-300 bg-green-50 p-4" role="status">
          <p className="text-sm font-bold text-green-800">
            {done.name} has the {done.planLabel} plan{done.untilWords ? ` until ${done.untilWords}` : ''}.
          </p>
          <p className="mt-1 text-sm text-green-800">
            {done.sent === true && `A WhatsApp message was sent to ${done.phone}.`}
            {done.sent === false && 'The WhatsApp message could not be sent. Send this yourself:'}
            {done.sent === null && 'Nobody has told them yet. Send this to them:'}
          </p>
          <p className="my-3 whitespace-pre-wrap break-words rounded-lg border theme-border theme-card p-3 text-sm theme-text">{done.message}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="!min-h-[44px]" onClick={copyMessage}>Copy message</Button>
            <Button as="a" size="sm" className="!min-h-[44px]" variant="secondary" href={customerWhatsAppUrl(done.phone, done.message)} target="_blank" rel="noopener noreferrer">Open WhatsApp</Button>
            <Button size="sm" className="!min-h-[44px]" variant="ghost" onClick={() => setDone(null)}>Close</Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={asking === 'grant'}
        title={`Give ${name} the ${plan.name} plan?`}
        message={(
          <>
            <p>
              {lifetime
                ? 'Their account has no end date, and it stays that way.'
                : <>They get it straight away, until <strong className="theme-text">{dayWords(end)}</strong>.</>}
            </p>
            <p className="mt-2">{free ? 'This is free access. It is not counted as income.' : <>You received <strong className="theme-text">{kwacha(amountNum)}</strong> from them. It is counted as income.</>}</p>
            {phone.trim() && <p className="mt-2">We will try to send a WhatsApp message to {phone.trim()}.</p>}
          </>
        )}
        confirmLabel="Yes, give access"
        cancelLabel="Go back"
        variant="primary"
        loading={busy}
        onConfirm={grant}
        onCancel={() => setAsking('')}
      />
      <ConfirmDialog
        open={asking === 'end'}
        title={`End ${name}'s plan?`}
        message={(
          <>
            <p>They go back to the free plan straight away and lose the days they have left. No money is sent back.</p>
            {user?.subscriptionProvider === 'google_play' && <p className="mt-2">They pay through Google Play, which keeps charging them until they cancel it there.</p>}
          </>
        )}
        confirmLabel="End their plan"
        cancelLabel="Keep it"
        loading={busy}
        onConfirm={endPlan}
        onCancel={() => setAsking('')}
      />
    </section>
  )
}
