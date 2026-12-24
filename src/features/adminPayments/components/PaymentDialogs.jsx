import { useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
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
