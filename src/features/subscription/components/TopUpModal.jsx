import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Sparkles, X } from '../../../shared/components/icons'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import { checkoutRefusalMessage, isUnclearPaymentStart } from '../lib/checkoutRefusal'
import { checkAgainPayload } from '../lib/checkAgain'
import useCheckoutDialog from '../lib/useCheckoutDialog'
import {
  initiateLencoPayment,
  looksLikeZambianPhone,
  pollLencoStatus,
  resolveOperator,
  submitLencoOtp,
} from '../../../utils/lenco'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import MobileMoneyBrands from './MobileMoneyBrands'
import NetworkField from './NetworkField'
import PaymentUnclear from './PaymentUnclear'

// One-off pay-per-generation top-up. Server-authoritative price + grant live
// in functions/plans.js (topup_generation, K25, +1 generationCredits) and
// functions/subscriptionActivation.js. The label here is display-only — the
// initiate callable resolves the real amount from the plan id, never the
// client. On success the credit lands via the same idempotent activation path
// as a subscription; AuthContext's user-doc snapshot picks it up so the next
// Generate proceeds without a reload.
//
// Payment is mobile money via Lenco only (MTN, Airtel, Zamtel — picked from the
// network dropdown). Deliberately NO card form: this is a K25 impulse buy and
// every Zambian network is reachable on Lenco's mobile-money rail, so we avoid
// ever handling raw card PAN/CVV in the client for the top-up.
export const TOPUP_PLAN_ID = 'topup_generation'
export const TOPUP_PRICE_ZMW = 25

// payState machine: idle → starting → (otp | processing) → success | failed
export default function TopUpModal({ onClose, feature }) {
  const { userProfile, currentUser } = useAuth()
  const userEmail = userProfile?.email || currentUser?.email || ''

  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [paymentId, setPaymentId] = useState(null)
  const [payState, setPayState] = useState('idle')
  const [error, setError] = useState('')
  const [timedOut, setTimedOut] = useState(false)
  // The money arrived but the server withheld the credit: only support can finish it.
  const [supportNote, setSupportNote] = useState('')

  const pollAbortRef = useRef({ aborted: false })
  useEffect(() => {
    const token = pollAbortRef.current
    return () => { token.aborted = true }
  }, [])

  const phoneValid = looksLikeZambianPhone(phone)
  const detectedOperator = resolveOperator({ phone })
  const busy = payState === 'starting' || payState === 'processing' || payState === 'verifying' ||
    payState === 'checking'

  const { dialogProps, leavePrompt } = useCheckoutDialog({
    label: 'One extra document',
    onClose,
    inProgress: busy || payState === 'otp',
    leaveMessage: 'If the payment is approved on the phone, your credit is added by itself. No need to pay again.',
    view: payState,
  })

  function resolveTerminal(status) {
    if (status === 'successful') {
      setPayState('success')
      capture('topup_payment_succeeded', { feature: feature || null })
      return true
    }
    if (status === 'failed') {
      setPayState('failed')
      setError('The payment did not go through. No money was taken — please try again.')
      capture('topup_payment_failed', { feature: feature || null })
      return true
    }
    return false
  }

  async function beginPolling(ref) {
    setPayState('processing')
    setTimedOut(false)
    setSupportNote('')
    const final = await pollLencoStatus(ref, {
      signal: pollAbortRef.current,
      onTick: (status, _i, meta) => {
        if (status === 'successful' || status === 'failed') resolveTerminal(status)
        setSupportNote(meta?.needsSupport ? meta.message || '' : '')
      },
    })
    if (pollAbortRef.current.aborted) return
    if (!resolveTerminal(final)) setTimedOut(true)
  }

  // When Pay was first tapped, so "Check again" can ask about that payment.
  const firstTapRef = useRef(0)

  async function handlePay({ checkAgain = false } = {}) {
    if (busy) return
    setError('')
    const operatorToSend = detectedOperator
    if (!phoneValid) { setError('Enter a valid Zambian mobile number, e.g. 097 123 4567.'); return }
    if (!operatorToSend) { setError('We could not detect Airtel, MTN or Zamtel from this number. Check the number and try again.'); return }

    setPayState(checkAgain ? 'checking' : 'starting')
    if (!checkAgain) firstTapRef.current = Date.now()
    capture('topup_payment_initiated', { feature: feature || null })
    try {
      const res = await initiateLencoPayment({
        planId: TOPUP_PLAN_ID,
        method: 'mobile_money',
        phone,
        operator: operatorToSend,
        ...(checkAgain ? checkAgainPayload(firstTapRef.current) : {}),
      })
      setPaymentId(res.paymentId)

      if (resolveTerminal(res.status)) return
      if (res.requiresOtp || res.status === 'otp-required') { setPayState('otp'); return }
      await beginPolling(res.paymentId)
    } catch (err) {
      if (isUnclearPaymentStart(err)) {
        setPayState('unclear')
        capture('topup_payment_unclear', { feature: feature || null })
        return
      }
      setPayState('failed')
      setError(checkoutRefusalMessage(err) || friendlyMessage(err, 'Could not start the payment. Please try again.'))
      capture('topup_payment_failed', { reason: 'initiate_error' })
    }
  }

  async function handleSubmitOtp() {
    if (!paymentId || !otp.trim() || busy) return
    setError('')
    setPayState('verifying')
    try {
      const res = await submitLencoOtp({ paymentId, otp: otp.trim() })
      if (resolveTerminal(res.status)) return
      if (res.requiresOtp || res.status === 'otp-required') {
        setPayState('otp')
        setError('That code was not accepted. Please re-enter it.')
        return
      }
      await beginPolling(paymentId)
    } catch (err) {
      setPayState('otp')
      setError(friendlyMessage(err, 'The code could not be verified. Please try again.'))
    }
  }

  function resetCheckout() {
    setPayState('idle')
    setError('')
    setOtp('')
    setPaymentId(null)
    setTimedOut(false)
  }

  return (
    <>
    <div className="fixed inset-0 bg-black/60 z-[97] flex items-center justify-center p-4 overflow-y-auto">
      <div {...dialogProps} className="bg-white rounded-3xl shadow-2xl w-full max-w-md my-4 overflow-hidden animate-scale-in outline-none">
        <div className="bg-gradient-to-r from-orange-400 to-orange-500 p-5 text-center relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close top-up dialog"
            className="absolute top-3 right-4 text-white/80 hover:text-white min-h-0 p-1 bg-transparent shadow-none"
          >
            <Icon as={X} size="md" />
          </button>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-white">
            <Icon as={Sparkles} size="lg" strokeWidth={2.1} />
          </div>
          <h2 className="text-2xl font-black text-white">One extra document</h2>
          <p className="text-white/90 text-sm mt-1">
            Pay K{TOPUP_PRICE_ZMW} once to make one more document with AI.
          </p>
        </div>

        <div className="p-5">
          <div className="bg-gradient-to-br from-[#0B1A2C] to-[#1F3A5F] text-white rounded-2xl p-5 mb-5">
            <p className="text-sm text-white/80">One extra document · any studio</p>
            <p className="font-black text-4xl mt-1 text-[#F4E4BC]">K{TOPUP_PRICE_ZMW}</p>
            <p className="text-xs text-white/70 mt-1">
              Adds a single credit to your account. Use it now or whenever you next hit a limit.
            </p>
          </div>

          {/* ── Success ─────────────────────────────────────────── */}
          {payState === 'success' && (
            <div className="text-center py-4">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-600">
                <Icon as={Check} size="lg" strokeWidth={2.6} />
              </div>
              <h3 className="text-xl font-black text-gray-800">Credit added 🎉</h3>
              <p className="text-sm text-gray-600 mt-1">
                You can now make one extra document. Close this and press Generate again. A receipt is on its way to your
                email.
              </p>
              <Button variant="primary" size="lg" fullWidth className="mt-5" onClick={onClose}>
                Back to my work
              </Button>
            </div>
          )}

          {/* ── Processing / waiting ────────────────────────────── */}
          {payState === 'processing' && (
            <div className="text-center py-6">
              {!supportNote && <Icon as={Loader2} size="lg" className="mx-auto animate-spin text-[#B8860B]" />}
              <h3 className="text-base font-black text-gray-800 mt-3">
                {supportNote ? 'We need to check this payment' : 'Approve the prompt on your phone'}
              </h3>
              <p className="text-sm text-gray-600 mt-1">
                {supportNote || (
                  'Check your phone for a payment prompt and enter your PIN. Keep this page open and your credit is ' +
                  'added automatically.'
                )}
              </p>
              {timedOut && !supportNote && (
                <p className="text-xs text-gray-500 mt-3">
                  Still waiting… you can safely close this — we&apos;ll add your credit and email a receipt as soon as
                  the payment confirms.
                </p>
              )}
            </div>
          )}

          {/* ── OTP entry ───────────────────────────────────────── */}
          {payState === 'otp' && (
            <div>
              <h3 className="text-base font-black text-gray-800 mb-2">Enter the verification code</h3>
              <p className="text-sm text-gray-600 mb-3">
                We sent a one-time code to your phone. Enter it to authorise the payment.
              </p>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label="Verification code"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="123456"
                className="w-full border-2 border-gray-200 focus:border-[#B8860B] rounded-xl px-3 py-2.5 text-lg tracking-widest text-center focus:outline-none mb-3"
              />
              {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
              <Button variant="primary" size="lg" fullWidth disabled={!otp.trim()} onClick={handleSubmitOtp}>
                Verify &amp; pay K{TOPUP_PRICE_ZMW}
              </Button>
            </div>
          )}

          {payState === 'verifying' && (
            <div className="text-center py-6">
              <Icon as={Loader2} size="lg" className="mx-auto animate-spin text-[#B8860B]" />
              <p className="text-sm text-gray-600 mt-3">Verifying your code…</p>
            </div>
          )}

          {(payState === 'unclear' || payState === 'checking') && (
            <PaymentUnclear checking={payState === 'checking'} onCheckAgain={() => handlePay({ checkAgain: true })} onCancel={onClose} />
          )}

          {/* ── Failed ──────────────────────────────────────────── */}
          {payState === 'failed' && (
            <div className="text-center py-4">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
                <Icon as={X} size="lg" strokeWidth={2.4} />
              </div>
              <h3 className="text-lg font-black text-gray-800">Payment not completed</h3>
              <p className="text-sm text-gray-600 mt-1">{error || 'Something went wrong. Please try again.'}</p>
              <Button variant="primary" size="lg" fullWidth className="mt-5" onClick={resetCheckout}>
                Try again
              </Button>
            </div>
          )}

          {/* ── Payment form (idle / starting) ──────────────────── */}
          {(payState === 'idle' || payState === 'starting') && (
            <div className="space-y-3">
              <MobileMoneyBrands className="rounded-2xl bg-white border border-gray-100 p-3" />
              <div>
                <label htmlFor="topup-number" className="block text-xs uppercase tracking-wider text-gray-500 font-bold mb-1">
                  Mobile number
                </label>
                <input
                  id="topup-number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="097 123 4567"
                  className={`w-full border-2 rounded-xl px-3 py-2.5 text-base focus:outline-none ${
                    phone === '' || phoneValid ? 'border-gray-200 focus:border-[#B8860B]' : 'border-red-300 focus:border-red-500'
                  }`}
                />
              </div>
              <NetworkField phone={phone} />

              {error && <p className="text-sm text-red-600 mt-1">{error}</p>}

              <Button
                variant="primary"
                size="lg"
                fullWidth
                className="mt-1"
                disabled={busy}
                onClick={handlePay}
              >
                {payState === 'starting'
                  ? <span className="flex items-center justify-center gap-2"><Icon as={Loader2} size="sm" className="animate-spin" /> Starting…</span>
                  : `Pay K${TOPUP_PRICE_ZMW}`}
              </Button>
              <p className="text-center text-[11px] text-gray-400 mt-2">
                Secured by Lenco · {userEmail || 'your account'} will receive a receipt
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
    {leavePrompt}
    </>
  )
}
