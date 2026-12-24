import { Link, useLocation } from 'react-router-dom'
import Icon from '../../../shared/components/Icon'
import { X } from '../../../shared/components/icons'
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { rememberSignupPlan } from '../../../utils/signupPlan'
import { rememberReturnTo } from '../../../utils/returnTo'
import useCheckoutDialog from '../lib/useCheckoutDialog'
import '../learnerPopupTheme.css'

/**
 * What a visitor gets instead of the checkout. A plan is written to an
 * account, so nobody signed out may be asked for a phone number: the payment
 * would have nowhere to go. The plan and the page wait on this device, and
 * `SignupPlanReturn` opens them once the person is in.
 */
export default function MakeAccountFirst({ onClose, portal, defaultPlanId }) {
  const { pathname, search } = useLocation()
  const teacher = portal === 'teacher' || portal === 'maxUpgrade'
  const role = teacher ? 'teacher' : 'learner'
  const plan = PLANS[defaultPlanId]
  const { dialogProps } = useCheckoutDialog({ label: 'Make a free account first', onClose, inProgress: false, view: 'account' })

  function keepChoice() {
    rememberSignupPlan({ role, planId: plan?.id })
    rememberReturnTo(`${pathname}${search}`)
    onClose?.()
  }

  return (
    <div className="fixed inset-0 z-[97] flex items-center justify-center overflow-y-auto bg-black/60 p-4">
      <div {...dialogProps} className="lhx-popup-proto relative my-4 w-full max-w-sm rounded-3xl p-5 shadow-2xl outline-none theme-card">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{ position: 'absolute' }}
          className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full shadow-none theme-bg-subtle theme-text-muted"
        >
          <Icon as={X} size="sm" />
        </button>
        <h2 className="pr-10 text-xl font-black leading-tight theme-text">Make a free account first</h2>
        <p className="mt-2 text-sm leading-relaxed theme-text-muted">
          {plan
            ? `The ${plan.name} plan opens on your account. Make one, or sign in, and we will bring you back to this plan.`
            : 'A plan opens on your account. Make one, or sign in, and then choose your plan.'}
        </p>
        <Link
          to={teacher ? '/register?role=teacher&intent=upgrade' : '/register?intent=upgrade&tier=learner'}
          onClick={keepChoice}
          className="lhx-btn lhx-btn-primary lhx-btn-block mt-4"
        >
          Create a free account
        </Link>
        <Link to="/login" onClick={keepChoice} className="lhx-btn lhx-btn-second lhx-btn-block mt-3">
          Sign in
        </Link>
      </div>
    </div>
  )
}
