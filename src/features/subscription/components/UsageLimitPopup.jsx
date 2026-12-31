/**
 * UsageLimitPopup — "Lesson plans: 8 left this month", in the middle of the
 * screen, for a teacher whose own AI allowance is nearly used (owner request,
 * 2026-12-31). UsageReminderBanner mounts it, so it is only ever on the teacher
 * home page and in a studio, about the same limit as the strip there, and the
 * strip stays when it is closed.
 *
 * It shows once for each limit (../lib/usageLimitPopup.js) and never over work:
 *   - not while the AI is writing, nor in the first seconds after opening the
 *     app, nor within an hour of another pop-up (the interruption budget);
 *   - not once something has been typed on this page. The AI finishing starts
 *     that afresh: what it made is in the library by then;
 *   - not over another dialog.
 * It waits and asks again rather than being dropped.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import Icon from '../../../shared/components/Icon'
import { X } from '../../../shared/components/icons'
import { TIER, interruptionBudget } from '../../../services/entitlements'
import { paywall } from '../../../engines/payment-engine/paywall'
import { popupIsWaiting } from '../../../shared/utils/popupsWaiting'
import { capture } from '../../../utils/analytics'
import { markPopupShown, popupHadItsTurn } from '../lib/usageLimitPopup'

export const SURFACE = 'usage-limit'
const RETRY_MS = 5 * 1000

/** Has anything been typed or chosen here since the page opened, or since the AI last finished? */
function useTyped() {
  const typed = useRef(false)
  useEffect(() => {
    const note = () => { typed.current = true }
    document.addEventListener('input', note, true)
    let writing = false
    const stop = interruptionBudget.subscribe(({ activeContexts }) => {
      const now = activeContexts.includes('ai_generating')
      if (writing && !now) typed.current = false
      writing = now
    })
    return () => {
      document.removeEventListener('input', note, true)
      stop()
    }
  }, [])
  return typed
}

/**
 * @param {object} reminder   resolveUsageReminder's answer
 * @param {string} limitKey   the limit it is about, for "once"
 * @param {boolean} paying    on Pro or Max: not a new account, even on a new phone
 */
export default function UsageLimitPopup({ reminder, limitKey, paying }) {
  const navigate = useNavigate()
  const panelRef = useRef(null)
  const typed = useTyped()
  // What it said when it opened: the count may move on underneath.
  const [shown, setShown] = useState(null)
  const open = Boolean(shown)

  useEffect(() => {
    if (open) return undefined
    function tryOpen() {
      if (popupHadItsTurn(limitKey) || typed.current || paywall.isActive() || popupIsWaiting()) return
      if (document.querySelector('[aria-modal="true"]')) return
      const request = { tier: TIER.FULL_SCREEN, surface: SURFACE, context: null, knownAccount: paying }
      // evaluate() first, so a polite "not yet" is not counted as a refusal each time.
      if (!interruptionBudget.evaluate(request).allowed || !interruptionBudget.canShow(request)) return
      interruptionBudget.recordShown({ tier: TIER.FULL_SCREEN })
      markPopupShown(limitKey)
      capture('usage_popup_shown', { scope: reminder.scope, remaining: reminder.remaining })
      setShown(reminder)
    }
    tryOpen()
    const timer = setInterval(tryOpen, RETRY_MS)
    return () => clearInterval(timer)
  }, [open, reminder, limitKey, paying, typed])

  function close() {
    interruptionBudget.recordDismissal(SURFACE)
    setShown(null)
  }

  function viewPlans() {
    capture('usage_popup_view_plans', { scope: shown.scope })
    close()
    navigate('/pricing')
  }

  useFocusTrap(panelRef, { active: open, onEscape: open ? close : undefined })
  useBackClosesPopup(open)

  if (!open) return null
  return createPortal(
    <div
      className="studio-theme fixed inset-0 z-[9997] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="usage-limit-title"
      data-testid="usage-limit-popup"
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={close} aria-hidden="true" />
      <div ref={panelRef} className="relative w-full max-w-sm animate-scale-in rounded-2xl theme-card p-6 text-center shadow-2xl">
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          // The focus rule in index.css sets position: relative on a focused button.
          style={{ position: 'absolute' }}
          className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full theme-bg-subtle theme-text-muted shadow-none"
        >
          <Icon as={X} size="sm" />
        </button>

        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-100 text-2xl" aria-hidden="true">
          ⚡
        </div>
        <h2 id="usage-limit-title" className="mt-3 px-6 font-display text-xl font-black theme-text">
          {shown.title}
        </h2>
        <p className="mt-3 text-sm leading-relaxed theme-text">{shown.body}</p>

        <button
          type="button"
          onClick={close}
          className="mt-5 min-h-[48px] w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white"
        >
          OK
        </button>
        {shown.upgrade && (
          <button
            type="button"
            onClick={viewPlans}
            className="mt-1 min-h-[44px] w-full bg-transparent px-4 py-2 text-sm font-bold theme-text-muted shadow-none"
          >
            View plans
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
