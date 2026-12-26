import { useState } from 'react'
import { renewsByItself, runningPlanNote } from '../../../engines/payment-engine/subscriptionStatus'
import { isNativePlatform } from '../../../utils/runtime'
import { COULD_NOT_CHECK, NO_PLAN_FOUND } from '../lib/restoreWords'

/**
 * The Google Play part of both plan pages. Android app only; the website draws
 * nothing. A plan that is running says when it can be changed. Without one,
 * "Restore my plan" looks for a plan this Google account has already paid for.
 *
 * @param {string|null} until  the plan's end date, ready to print
 * @param {(props: object) => any} Btn  the page's own button (label as children)
 */
export default function NativePlanTools({ profile, isPro, until, Btn, textClass = '' }) {
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState('')
  if (!isNativePlatform()) return null

  const onPlay = profile?.subscriptionProvider === 'google_play' || renewsByItself(profile)

  const restore = async () => {
    if (busy) return
    setBusy(true)
    setAnswer('')
    try {
      const { restorePlayPlan } = await import('../../../utils/playBilling')
      const found = await restorePlayPlan()
      setAnswer(found.kind === 'active' ? 'Your plan is open again.'
        : found.kind === 'none' ? NO_PLAN_FOUND
          : found.message || COULD_NOT_CHECK)
    } catch {
      setAnswer(COULD_NOT_CHECK)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {isPro && <p className={textClass}>{runningPlanNote(profile, until)}</p>}
      {onPlay && (
        <Btn onClick={() => import('../../../utils/playBilling').then((m) =>
          m.openPlaySubscriptionManagement(profile?.googlePlayProductId))}>
          Open Google Play subscriptions
        </Btn>
      )}
      {!isPro && <Btn onClick={restore} disabled={busy}>{busy ? 'Checking…' : 'Restore my plan'}</Btn>}
      <p className={textClass} role="status">{answer}</p>
    </>
  )
}
