// What the Guardian and My plan rows on /settings say, from the learner's own
// profile. Pure, so every state can be tested without a page.

import { CONSENT_STATUS, resolveLearnerAccess } from '../../../utils/guardianConsent.js'
import { resolveSubscriptionStatus } from '../../../engines/payment-engine/subscriptionStatus.js'

/** The Guardian row: approved, waiting, nobody asked yet, or a plain label. */
export function guardianRow(profile) {
  // The core reads a missing profile as pending, to be safe. A page still
  // loading must not tell the learner to go and ask somebody.
  if (!profile) return { desc: 'Who is linked to your account', value: null }
  const access = resolveLearnerAccess(profile)
  if (access.reason === 'guardian-approved') {
    return { desc: 'Verified · manages approvals', value: '✅' }
  }
  if (access.status === CONSENT_STATUS.PENDING || access.status === CONSENT_STATUS.EXPIRED) {
    // A learner who skipped the question at sign-up is pending with nobody asked.
    const asked = String(profile?.guardian?.contact || '').trim()
    return {
      desc: asked ? 'Waiting for your grown-up · send again' : 'Ask your grown-up to say yes',
      value: null,
    }
  }
  return { desc: 'Who is linked to your account', value: null }
}

/**
 * The My plan row's value, from the same resolver as the page it opens
 * (/my-subscription), so the two cannot disagree. A plan with no end date
 * says "Active".
 */
export function planRowValue(profile, now = new Date()) {
  const view = resolveSubscriptionStatus(profile, { now })
  if (view.isExpired) return 'Ended'
  if (!view.isPro && !view.isTrial) return 'Free'
  if (view.daysLeft == null) return view.isTrial ? 'Free trial' : 'Active'
  const left = view.daysLeft === 1 ? '1 day left' : `${view.daysLeft} days left`
  return view.isTrial ? `Free trial · ${left}` : left
}
