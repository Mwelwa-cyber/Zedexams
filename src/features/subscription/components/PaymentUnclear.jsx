import { Clock } from '../../../shared/components/icons'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'

/**
 * Shown when we got no clear answer on whether a payment started. "Check
 * again" must send `checkAgainPayload()`: without it the server treats a payment
 * that went through a few minutes ago as finished, and starts a second one.
 */
export default function PaymentUnclear({ guardian = false, checking = false, onCheckAgain, onCancel }) {
  return (
    <div className="text-center py-4" role="status">
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-gray-600">
        <Icon as={Clock} size="lg" strokeWidth={2.2} />
      </div>
      <h3 className="text-lg font-black text-gray-800">We are not sure your payment started</h3>
      <p className="text-sm text-gray-600 mt-1">
        {guardian
          ? 'If a message to approve the payment comes to your parent’s phone, ask them to approve it. '
          : 'If a message to approve the payment comes to your phone, approve it. '}
        After it is approved, or if nothing comes after one minute, tap Check again. We look for this payment first, so you will not pay twice.
      </p>
      <div className="mt-5 space-y-2">
        <Button variant="primary" size="lg" fullWidth disabled={checking} onClick={onCheckAgain}>
          {checking ? 'Checking…' : 'Check again'}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          className="w-full rounded-xl px-3 py-2 text-[13px] font-medium text-gray-500 hover:text-gray-800 bg-transparent shadow-none"
        >
          Close
        </button>
      </div>
    </div>
  )
}
