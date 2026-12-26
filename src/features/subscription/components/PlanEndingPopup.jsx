/**
 * PlanEndingPopup — "Your Pro plan ends in 3 days" (then "tomorrow", then
 * "today"), for learners and teachers on a paid plan.
 *
 * The owner asked for this pop-up on 2026-12-14 and approved its layout: a
 * centred card with a clock, the heading, the end date, one line on what
 * renewing keeps, a row with the plan's name and price, a "Renew now" button
 * that opens the checkout, and "Remind me later". Which step shows, and who
 * never sees it, is decided in ../lib/planEndingReminder.js.
 *
 * ── It is an interruption, so it asks first ────────────────────────────
 *
 * This is a mount-time modal, which App.jsx records as something the product
 * removed once (the "Your Premium has ended" interstitial). That one charged
 * a toll on every visit to people who had not paid; this one speaks only to
 * people who have (or who tried a free trial), and only when the interruption
 * budget allows it — never in the first seconds after the app opens, never
 * mid-quiz, mid-game or while the AI is writing, and never within an hour of
 * another pop-up being closed. The longer upsell cooldowns do not apply: this
 * keeps its own count (OWN_CADENCE_SURFACES in the budget). It waits and asks
 * again rather than being dropped, because the reminder is still owed once the
 * learner is free.
 *
 * Each step shows once on this device: "Renew now" and "Remind me later" both
 * mark it shown, and the next step (or the next plan period) shows afresh.
 *
 * After the end, a learner gets the 'ended' step ("Your subscription has
 * expired") once a day until they renew. The owner chose this pop-up on
 * 2026-12-21 in place of the two strips at the top of the screen, and asked
 * for the same on the teacher side on 2026-12-23.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import Icon from '../../../shared/components/Icon'
import { Clock, X } from '../../../shared/components/icons'
import { TIER, interruptionBudget } from '../../../services/entitlements'
import { paywall } from '../../../engines/payment-engine/paywall'
import { isReminderSuppressedPath } from '../../../shared/utils/reminderVisibility'
import { holdPopupTurn } from '../../../shared/utils/popupsWaiting'
import { isNativePlatform } from '../../../utils/runtime'
import { capture } from '../../../utils/analytics'
import { STEP, localDayKey, markShown, opensOn, planEndingCopy, resolvePlanEnding, wasShown } from '../lib/planEndingReminder'
import '../learnerPopupTheme.css'

export const SURFACE = 'plan-ending'
// How often to ask the budget again while it says "not now" (app just opened,
// mid-quiz, another pop-up's cooldown).
const RETRY_MS = 15 * 1000

export default function PlanEndingPopup() {
  const { userProfile } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const panelRef = useRef(null)

  // The phone app can stay open for days, so the day is read again whenever it
  // comes back to the front; otherwise "once a day" would wait for a restart.
  const [today, setToday] = useState(() => localDayKey())
  useEffect(() => {
    const refresh = () => setToday(localDayKey())
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `today` re-reads the clock
  const reminder = useMemo(() => resolvePlanEnding(userProfile), [userProfile, today])
  const [open, setOpen] = useState(false)
  const [doneKey, setDoneKey] = useState(null)

  const eligible = Boolean(reminder) &&
    reminder.key !== doneKey &&
    !wasShown(reminder.key) &&
    opensOn(reminder, pathname) &&
    !isReminderSuppressedPath(pathname)

  useEffect(() => {
    if (!eligible || open) return undefined
    let cancelled = false
    function tryOpen() {
      if (cancelled || paywall.isActive()) return
      const request = {
        tier: TIER.FULL_SCREEN,
        surface: SURFACE,
        context: null,
        // A teacher whose plan has ended is not a new account, even on a new
        // phone. A learner's trial lasts a day, so that wait still applies.
        knownAccount: reminder.audience === 'teacher' && reminder.step === STEP.ENDED,
      }
      // evaluate() first so a polite "not yet" every 15 seconds does not
      // flood the suppression analytics; canShow() once it would say yes.
      if (!interruptionBudget.evaluate(request).allowed) return
      if (!interruptionBudget.canShow(request)) return
      interruptionBudget.recordShown({ tier: TIER.FULL_SCREEN })
      capture('plan_ending_popup_shown', { step: reminder.step, audience: reminder.audience })
      setOpen(true)
    }
    tryOpen()
    const timer = setInterval(tryOpen, RETRY_MS)
    return () => { cancelled = true; clearInterval(timer) }
  }, [eligible, open, reminder])

  // Due, or on screen: Home's question about reminders waits for it.
  const due = eligible || open
  useEffect(() => (due ? holdPopupTurn(SURFACE) : undefined), [due])

  function finish() {
    markShown(reminder.key)
    setDoneKey(reminder.key)
    setOpen(false)
  }

  function handleLater() {
    capture('plan_ending_popup_later', { step: reminder.step, audience: reminder.audience })
    interruptionBudget.recordDismissal(SURFACE)
    finish()
  }

  function handleRenew() {
    capture('plan_ending_popup_renew', { step: reminder.step, audience: reminder.audience })
    finish()
    // MySubscriptionPage opens the checkout straight away when a planId
    // arrives in the navigation state.
    const path = reminder.audience === 'teacher' ? '/teacher/subscription' : '/my-subscription'
    navigate(path, { state: { planId: reminder.planId || 'renew' } })
  }

  useFocusTrap(panelRef, { active: open, onEscape: open ? handleLater : undefined })
  useBackClosesPopup(open)

  if (!open || !reminder) return null
  const copy = planEndingCopy(reminder, { native: isNativePlatform() })

  return (
    <div
      className="fixed inset-0 z-[9997] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-ending-title"
      data-testid="plan-ending-popup"
    >
      <div className={`absolute inset-0 bg-black/50${reminder.audience === 'teacher' ? ' backdrop-blur-[2px]' : ''}`} onClick={handleLater} aria-hidden="true" />
      <div ref={panelRef} className={`${reminder.audience === 'teacher' ? '' : 'lhx-popup-proto '}relative w-full max-w-sm animate-scale-in rounded-2xl theme-card p-6 text-center shadow-2xl`}>
        <button
          type="button"
          onClick={handleLater}
          aria-label="Close"
          // The focus rule in index.css sets position: relative on a focused
          // button, which moved this one onto the clock as the pop-up opened.
          style={{ position: 'absolute' }}
          className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full theme-bg-subtle theme-text-muted shadow-none"
        >
          <Icon as={X} size="sm" />
        </button>

        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-100 text-amber-600" aria-hidden="true">
          <Icon as={Clock} size="lg" />
        </div>
        <h2 id="plan-ending-title" className="mt-3 font-display text-xl font-black theme-text">
          {copy.heading}
        </h2>
        <p className="mt-1 text-sm font-bold theme-text-muted">{copy.dateLine}</p>
        <p className="mt-3 text-sm leading-relaxed theme-text">{copy.body}</p>

        {copy.planName && (
          <div className="mt-4 flex items-center justify-between rounded-xl border theme-border px-4 py-3 text-left">
            <span className="text-sm font-black theme-text">{copy.planName}</span>
            {copy.price && <span className="text-sm font-black theme-text">{copy.price}</span>}
          </div>
        )}

        <button
          type="button"
          onClick={copy.secondary ? handleRenew : handleLater}
          className={reminder.audience === 'teacher'
            ? 'mt-5 min-h-[48px] w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white'
            : 'lhx-btn lhx-btn-primary lhx-btn-block mt-5'}
        >
          {copy.primary}
        </button>
        {copy.secondary && (
          <button
            type="button"
            onClick={handleLater}
            className="mt-1 min-h-[44px] w-full bg-transparent px-4 py-2 text-sm font-bold theme-text-muted shadow-none"
          >
            {copy.secondary}
          </button>
        )}
      </div>
    </div>
  )
}
