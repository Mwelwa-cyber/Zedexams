import { useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { arrivedZMW } from '../../../shared/utils/paymentMoney'
import { canCheck, kwacha, planName } from '../lib/paymentWords'

const INPUT = 'theme-input mt-1 w-full rounded-xl border theme-border px-3 py-2.5 text-base'

/**
 * The question before a payment is confirmed by hand. For a payment of the
 * wrong amount it also asks what really arrived, so income is not counted at
 * the full price. Mount it with `key={payment.id}`: it keeps what is typed.
 */
export function ConfirmPaymentDialog({ payment, busy, onConfirm, onCancel }) {
  const mismatch = payment.status === 'amount_mismatch'
  const collected = Number(payment.collectedAmount)
  const known = payment.collectedAmount != null && Number.isFinite(collected)
  const [amount, setAmount] = useState(known ? String(collected) : '')
  const typed = amount.trim() === '' ? NaN : Number(amount)
  const valid = !mismatch || (Number.isFinite(typed) && typed >= 0)
  const payer = payment.displayName || payment.email || 'This person'
  // A payment made for a child credits the child, not the payer.
  const name = payment.beneficiaryUid && payment.beneficiaryUid !== payment.userId ? `The child ${payer} paid for` : payer
  const plan = planName(payment)

  return (
    <ConfirmDialog
      open
      title={mismatch ? 'Give the plan for a different amount?' : 'Confirm this payment?'}
      message={(
        <>
          {mismatch && (
            <p>
              {known
                ? <>Only <strong className="theme-text">{kwacha(collected)}</strong> arrived for a {kwacha(payment.amountZMW)} plan.</>
                : <>The amount that arrived is not the price of the plan ({kwacha(payment.amountZMW)}).</>}
            </p>
          )}
          <p className={mismatch ? 'mt-2' : ''}>
            <strong className="theme-text">{name}</strong> gets the full{' '}
            <strong className="theme-text">{plan}</strong> plan{mismatch ? '' : ` (${kwacha(payment.amountZMW)})`} straight away.
          </p>
          {!mismatch && (
            <p className="mt-2">
              Only do this if you have seen the money arrive.
              {canCheck(payment) && ' If you are not sure, go back and press Check with the payment company.'}
            </p>
          )}
          {mismatch && (
            <label className="mt-3 block text-sm font-bold theme-text">
              How much arrived? (Kwacha)
              <input type="number" inputMode="decimal" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={INPUT} />
              <span className="mt-1 block text-xs font-normal theme-text-muted">This is the amount counted as income.</span>
            </label>
          )}
        </>
      )}
      confirmLabel="Yes, give the plan"
      cancelLabel="Go back"
      variant="primary"
      loading={busy}
      confirmDisabled={!valid}
      onConfirm={() => onConfirm(mismatch ? typed : null)}
      onCancel={onCancel}
    />
  )
}

/** The question before a payment is rejected, with an optional reason for the record. */
export function RejectPaymentDialog({ payment, busy, onConfirm, onCancel }) {
  const [reason, setReason] = useState('')
  return (
    <ConfirmDialog
      open
      title="Reject this payment?"
      message={(
        <>
          <p>
            <strong className="theme-text">{payment.displayName || payment.email || 'This person'}</strong> will not get
            the {planName(payment)} plan from this payment of {kwacha(payment.amountZMW)}. No money is sent back.
          </p>
          <label className="mt-3 block text-sm font-bold theme-text">
            Why? <span className="font-normal theme-text-muted">(you can leave this empty)</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. Paid twice" className={INPUT} />
            <span className="mt-1 block text-xs font-normal theme-text-muted">Kept with the payment for admins.</span>
          </label>
        </>
      )}
      confirmLabel="Reject payment"
      loading={busy}
      onConfirm={() => onConfirm(reason.trim())}
      onCancel={onCancel}
    />
  )
}

/**
 * Write down a refund the owner has already made. Nothing here moves money,
 * and the first line says so. Mount it with `key={payment.id}`.
 */
export function RefundPaymentDialog({ payment, busy, onConfirm, onCancel }) {
  const arrived = arrivedZMW(payment)
  const [amount, setAmount] = useState(String(arrived))
  const [reason, setReason] = useState('')
  const [endPlan, setEndPlan] = useState(false)
  const typed = amount.trim() === '' ? NaN : Number(amount)
  const tooMuch = typed > arrived
  const valid = typed > 0 && !tooMuch && reason.trim() !== ''
  return (
    <ConfirmDialog
      open
      title="Mark as refunded?"
      message={(
        <>
          <p>
            <strong className="theme-text">This does not send any money.</strong>{' '}
            {payment.provider === 'google_play'
              ? 'The refund itself is made in Google Play. Do that first, then write it down here.'
              : `Send the money back to ${payment.displayName || payment.email || 'this person'} yourself first, then write it down here.`}
          </p>
          <label className="mt-3 block text-sm font-bold theme-text">
            How much did you give back? (Kwacha)
            <input type="number" inputMode="decimal" min={0} max={arrived} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={INPUT} />
            <span className={`mt-1 block text-xs font-normal ${tooMuch ? 'text-red-700' : 'theme-text-muted'}`}>
              {tooMuch ? `Only ${kwacha(arrived)} arrived.` : `${kwacha(arrived)} arrived. What you give back comes off your income.`}
            </span>
          </label>
          <label className="mt-3 block text-sm font-bold theme-text">
            Why?
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. Paid twice" className={INPUT} />
          </label>
          <label className="mt-3 flex min-h-[44px] items-start gap-3 text-sm font-bold theme-text">
            <input type="checkbox" checked={endPlan} onChange={(e) => setEndPlan(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
            <span>
              End their plan now
              <span className="block text-xs font-normal theme-text-muted">Only works when their plan came from this payment. A plan paid by another payment stays on.</span>
            </span>
          </label>
        </>
      )}
      confirmLabel="Mark as refunded"
      cancelLabel="Go back"
      loading={busy}
      confirmDisabled={!valid}
      onConfirm={() => onConfirm({ amountZMW: typed, reason: reason.trim(), endPlan })}
      onCancel={onCancel}
    />
  )
}
