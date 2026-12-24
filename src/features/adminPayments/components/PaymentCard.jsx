import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../../shared/components/Button'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { resendInvoiceEmail } from '../../../utils/invoices'
import { getLencoPaymentStatus } from '../../../utils/lenco'
import { adminConfirmPayment, adminRejectPayment } from '../lib/adminPaymentsService'
import { canCheck, checkAnswer, isFreeGrant, kwacha, moneyOf, paymentStatus, plainReason, planName } from '../lib/paymentWords'
import { ConfirmPaymentDialog, RejectPaymentDialog } from './PaymentDialogs'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

export function fmtDate(ts) {
  if (!ts) return '—'
  const d = ts?.toDate?.() ?? new Date(ts)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function StatusPill({ payment }) {
  const { label, tone } = paymentStatus(payment)
  return <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${tone}`}>{label}</span>
}

/**
 * One payment, and what an admin may do with it. `onChanged(id, fields)` tells
 * the page what is different now, so a long list keeps its place.
 */
export default function PaymentCard({ payment: p, onChanged }) {
  const { currentUser } = useAuth()
  const { confirmPayment, rejectPayment } = useFirestore()
  const toast = useToast()
  const [busy, setBusy] = useState('')
  const [asking, setAsking] = useState('')
  const [answer, setAnswer] = useState(null)

  const name = p.displayName || p.email || 'this person'
  const open = p.status === 'pending' || p.status === 'amount_mismatch'
  const paid = p.status === 'successful' || p.status === 'confirmed'
  const received = p.amountReceivedZMW != null && Number(p.amountReceivedZMW) !== Number(p.amountZMW)
  const reason = p.reason || (paymentStatus(p).group === 'failed' ? p.failureReason : '')

  async function run(what, fn) {
    if (busy) return
    setBusy(what)
    try { await fn() } catch (err) {
      toast.error(what === 'check'
        ? 'Could not ask the payment company. Check your connection and try again.'
        : serverMessage(err) || 'That did not work. Try again.')
    }
    setBusy('')
    setAsking('')
  }

  const check = () => run('check', async () => {
    setAnswer(null)
    const result = checkAnswer(await getLencoPaymentStatus(p.id), p.displayName)
    setAnswer(result)
    if (result.patch) {
      if (result.ok) toast.success(result.text)
      onChanged(p.id, result.patch)
    }
  })

  const confirm = (amountReceivedZMW) => run('confirm', async () => {
    const planId = p.planId ?? p.plan
    const res = await adminConfirmPayment(
      { paymentId: p.id, amountReceivedZMW },
      () => confirmPayment(p.id, p.userId, planId, PLANS[planId]?.durationDays ?? 30, currentUser.uid, amountReceivedZMW),
    )
    // The server never activates a payment twice (a double tap, or one the
    // payment company settled a moment ago) and says so.
    if (res?.data?.alreadyConfirmed) toast.info(`This payment was already done. Nothing changed for ${name}.`)
    else toast.success(`Done. ${name} has the ${planName(p)} plan.`)
    onChanged(p.id, res?.data?.alreadyConfirmed
      ? { status: res.data.status || 'successful' }
      : { status: 'confirmed', reason: '', ...(amountReceivedZMW == null ? {} : { amountReceivedZMW }) })
  })

  const reject = (why) => run('reject', async () => {
    const res = await adminRejectPayment({ paymentId: p.id, reason: why }, () => rejectPayment(p.id, currentUser.uid, why))
    toast.success(res?.data?.alreadyRejected ? 'This payment was already rejected.' : `Rejected the payment from ${name}.`)
    onChanged(p.id, { status: 'rejected', reason: why || 'Rejected by admin.' })
  })

  const resend = () => run('resend', async () => {
    const result = await resendInvoiceEmail(p.id)
    toast.success(result?.emailedTo ? `Receipt sent to ${result.emailedTo}.` : 'Receipt sent.')
  })

  return (
    <div className="theme-card theme-border rounded-2xl border p-4 shadow-sm" data-testid="payment-card">
      <div className="flex flex-wrap items-center gap-2">
        {p.userId
          ? <Link to={`/admin/users/${encodeURIComponent(p.userId)}`} className="min-w-0 break-words font-black theme-text underline underline-offset-2">{p.displayName || p.email || 'No name'}</Link>
          : <span className="min-w-0 break-words font-black theme-text">{p.displayName || 'No name'}</span>}
        <StatusPill payment={p} />
      </div>
      <p className="mt-1 text-sm font-bold theme-text">
        {planName(p)} · {received ? <>{kwacha(moneyOf(p))} arrived <span className="font-normal theme-text-muted">(price {kwacha(p.amountZMW)})</span></> : kwacha(p.amountZMW)}
      </p>
      {p.email && <p className="break-all text-sm theme-text-muted">{p.email}</p>}
      {p.phoneNumber && <p className="text-sm theme-text-muted">Paid from {p.phoneNumber}</p>}
      {p.paymentReference && <p className="break-all text-sm theme-text-muted">Reference {p.paymentReference}</p>}
      <p className="mt-1 text-xs theme-text-muted">{fmtDate(p.createdAt)}</p>
      {reason && !paid && <p className="mt-1 text-sm text-red-700">{p.status === 'rejected' ? reason : plainReason(reason)}</p>}
      {p.status === 'amount_mismatch' && (
        <p className="mt-1 text-sm font-bold text-red-700">
          {p.collectedAmount != null ? `Only ${kwacha(p.collectedAmount)} arrived; the price is ${kwacha(p.amountZMW)}.` : `The amount that arrived is not the price (${kwacha(p.amountZMW)}).`}
          {' '}Their plan is off until you decide.
        </p>
      )}
      {answer && <p role="status" className={`mt-2 rounded-xl border theme-border p-3 text-sm font-bold ${answer.ok ? 'text-green-700' : 'theme-text'}`}>{answer.text}</p>}

      {open && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canCheck(p) && p.status === 'pending' && (
            <Button size="md" loading={busy === 'check'} disabled={Boolean(busy)} onClick={check}>Check with the payment company</Button>
          )}
          <Button variant={canCheck(p) && p.status === 'pending' ? 'secondary' : 'primary'} disabled={Boolean(busy)} onClick={() => setAsking('confirm')}>Confirm</Button>
          <Button variant="secondary" disabled={Boolean(busy)} onClick={() => setAsking('reject')}>Reject</Button>
        </div>
      )}
      {paid && !isFreeGrant(p) && p.provider !== 'manual_grant' && (
        <div className="mt-3">
          <Button variant="secondary" size="sm" className="!min-h-[44px]" loading={busy === 'resend'} onClick={resend}>Send the receipt again</Button>
        </div>
      )}

      {asking === 'confirm' && <ConfirmPaymentDialog payment={p} busy={busy === 'confirm'} onConfirm={confirm} onCancel={() => setAsking('')} />}
      {asking === 'reject' && <RejectPaymentDialog payment={p} busy={busy === 'reject'} onConfirm={reject} onCancel={() => setAsking('')} />}
    </div>
  )
}
