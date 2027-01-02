/**
 * TeacherGiftPopup — "A gift from ZedExams: 3 schemes of work", the next time
 * the teacher opens the teacher side (owner request, 2027-01-02). Several gifts
 * given since then are told in one pop-up.
 *
 * Once for each gift, on any device (users/{uid}.teacherGiftsSeenAt). Like
 * UsageLimitPopup it never opens over work: not while the AI is writing, not
 * once something has been typed on this page, not in the first seconds, within
 * an hour of another pop-up, or over another dialog. It waits and asks again.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { confirmShellNavigation } from '../../../shared/utils/shellNavGuardCore'
import { holdPopupTurn } from '../../../shared/utils/popupsWaiting'
import Icon from '../../../shared/components/Icon'
import { Gift, X } from '../../../shared/components/icons'
import { TIER, interruptionBudget } from '../../../services/entitlements'
import { paywall } from '../../../engines/payment-engine/paywall'
import { GIFT_DOWNLOAD_DAYS, giftCountText, giftStudio, unseenGifts } from '../../../engines/payment-engine/teacherGifts'
import { canDownloadTeacherFiles } from '../../../engines/payment-engine/teacherDownloads'
import { capture } from '../../../utils/analytics'
import { saveGiftsSeen } from '../lib/giftSeen'
import { useTyped } from '../lib/useTyped'

export const SURFACE = 'teacher-gift'
const RETRY_MS = 5 * 1000

export default function TeacherGiftPopup() {
  const { currentUser, userProfile } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const panelRef = useRef(null)
  const typed = useTyped()
  const uid = currentUser?.uid
  const gifts = unseenGifts(userProfile)
  // What it said when it opened, and what was closed here before the account
  // has answered.
  const [shown, setShown] = useState(null)
  const [closedUpTo, setClosedUpTo] = useState(0)
  const upTo = gifts?.upTo || 0
  const onTeacherSide = pathname === '/teacher' || pathname.startsWith('/teacher/')
  const due = Boolean(uid) && onTeacherSide && upTo > closedUpTo
  const open = Boolean(shown)
  const giftsRef = useRef(gifts)
  giftsRef.current = gifts

  useEffect(() => {
    if (!due || open) return undefined
    function tryOpen() {
      if (typed.current || paywall.isActive() || document.querySelector('[aria-modal="true"]')) return
      // Somebody who was given a gift is not a new account to be left alone.
      const request = { tier: TIER.FULL_SCREEN, surface: SURFACE, context: null, knownAccount: true }
      // evaluate() first, so a polite "not yet" is not counted as a refusal each time.
      if (!interruptionBudget.evaluate(request).allowed || !interruptionBudget.canShow(request)) return
      interruptionBudget.recordShown({ tier: TIER.FULL_SCREEN })
      capture('teacher_gift_popup_shown', { studios: giftsRef.current.rows.length })
      setShown(giftsRef.current)
    }
    tryOpen()
    const timer = setInterval(tryOpen, RETRY_MS)
    return () => clearInterval(timer)
  }, [due, open, typed])

  // Less important pop-ups wait for this one.
  const waiting = due || open
  useEffect(() => (waiting ? holdPopupTurn(SURFACE) : undefined), [waiting])

  function close() {
    interruptionBudget.recordDismissal(SURFACE)
    setClosedUpTo(shown.upTo)
    // Not saved (no connection that ever comes back): it is told once more.
    Promise.resolve(saveGiftsSeen(uid, shown.upTo)).catch(() => {})
    setShown(null)
  }

  const first = shown ? giftStudio(shown.rows[0].tool) : null

  function start() {
    if (!confirmShellNavigation()) return
    capture('teacher_gift_popup_start', { tool: first.tool })
    close()
    navigate(first.route)
  }

  useFocusTrap(panelRef, { active: open, onEscape: open ? close : undefined })
  useBackClosesPopup(open)

  if (!open) return null
  // On Free a gifted paper can be downloaded for a while, and no longer.
  const downloadsEnd = !canDownloadTeacherFiles({ userProfile })
  return createPortal(
    <div
      className="studio-theme fixed inset-0 z-[9997] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-gift-title"
      aria-describedby="teacher-gift-words"
      data-testid="teacher-gift-popup"
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={close} aria-hidden="true" />
      <div ref={panelRef} className="relative max-h-[calc(100dvh-2rem)] w-full max-w-sm animate-scale-in overflow-y-auto rounded-2xl theme-card p-6 text-center shadow-2xl">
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

        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-accent-tint text-accent-text" aria-hidden="true">
          <Icon as={Gift} size="lg" />
        </div>
        <h2 id="teacher-gift-title" className="mt-3 px-6 font-display text-xl font-black theme-text">
          A gift from ZedExams
        </h2>
        <div id="teacher-gift-words">
          <ul className="mt-3 space-y-2">
            {shown.rows.map((r) => (
              <li key={r.tool} className="rounded-xl bg-accent-tint px-3 py-3 text-lg font-black text-accent-text">
                {giftCountText(r.tool, r.count)}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm leading-relaxed theme-text">
            {downloadsEnd
              ? `Each one is yours to make when you want it. You can download it for ${GIFT_DOWNLOAD_DAYS} days after you make it.`
              : 'They are extra. Your plan’s own papers are used first, and the gift waits for you.'}
          </p>
        </div>

        <button
          type="button"
          onClick={start}
          className="mt-5 min-h-[48px] w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white"
        >
          {first.make}
        </button>
        <button
          type="button"
          onClick={close}
          className="mt-1 min-h-[44px] w-full bg-transparent px-4 py-2 text-sm font-bold theme-text-muted shadow-none"
        >
          Later
        </button>
      </div>
    </div>,
    document.body,
  )
}
