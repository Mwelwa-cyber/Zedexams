/**
 * FreeAllowanceNotice — lightweight one-time banner telling existing Free
 * teachers how the Free plan changed: since 2026-12-27 it makes nothing with
 * AI, and a teacher who can still take the Free starter is told of it.
 * Non-blocking, dismissible, shown once per catalogue revision: the seen
 * flag is keyed on PLAN_CATALOG_VERSION, so a future allowance change can
 * announce itself once too, and nothing repeats. Renders nothing for paid
 * plans or once dismissed.
 */

import { useState } from 'react'
import Icon from '../../../shared/components/Icon'
import { ArrowRight, X } from '../../../shared/components/icons'
import { capture } from '../../../utils/analytics'
import { useAuth } from '../../../contexts/AuthContext'
import { PLAN_CATALOG_VERSION, isStarterOffered, starterPapersText } from '../../../engines/payment-engine/teacherPlans'

const SEEN_KEY = `zedexams:allowance-notice:${PLAN_CATALOG_VERSION}`

function alreadySeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return true }
}

function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1') } catch { /* storage unavailable */ }
}

export default function FreeAllowanceNotice({ plan, onViewAllowance }) {
  const [dismissed, setDismissed] = useState(() => alreadySeen())
  const { userProfile } = useAuth() || {}
  if (plan !== 'free' || dismissed) return null
  const starterOffered = isStarterOffered(userProfile)

  function dismiss() {
    markSeen()
    setDismissed(true)
  }

  return (
    <div className="teacher-allowance-notice" role="status">
      <span className="teacher-allowance-notice__icon" aria-hidden="true">🎁</span>
      <div className="teacher-allowance-notice__body">
        <p className="teacher-allowance-notice__title">The Free plan has changed</p>
        <p className="teacher-allowance-notice__text">
          Everything you made is still yours to open.{' '}
          {starterOffered
            ? `You can also make ${starterPapersText()} with AI for free. After that it needs a plan.`
            : 'Making something new with AI now needs a plan.'}
        </p>
      </div>
      <button
        type="button"
        className="teacher-allowance-notice__cta"
        onClick={() => {
          capture('allowance_notice_viewed', { version: PLAN_CATALOG_VERSION })
          dismiss()
          onViewAllowance?.()
        }}
      >
        See my plan
        <Icon as={ArrowRight} size="xs" />
      </button>
      <button
        type="button"
        className="teacher-allowance-notice__close"
        aria-label="Dismiss this notice"
        onClick={dismiss}
      >
        <Icon as={X} size="xs" />
      </button>
    </div>
  )
}
