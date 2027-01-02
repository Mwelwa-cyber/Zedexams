/**
 * TeacherGiftPopup — "A gift from ZedExams: 3 schemes of work", the next time
 * the teacher opens the teacher side (owner request, 2027-01-02). Several gifts
 * given since then are told in one pop-up.
 *
 * Once for each gift, on any device (users/{uid}.teacherGiftsSeenAt). Like
 * UsageLimitPopup it never opens over work: not while the AI is writing, not
 * once something has been typed on this page, not in the first seconds, within
 * an hour of another pop-up, or over another dialog. It waits and asks again.
 *
 * The gift comes in a shaking box (owner request, 2027-01-02): one press opens
 * it, and only then is the gift told and counted as seen. Closed without being
 * opened, the box comes again on a later visit.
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
import { X } from '../../../shared/components/icons'
import { TIER, interruptionBudget } from '../../../services/entitlements'
import { paywall } from '../../../engines/payment-engine/paywall'
import { GIFT_DOWNLOAD_DAYS, giftCountText, giftStudio, unseenGifts } from '../../../engines/payment-engine/teacherGifts'
import { canDownloadTeacherFiles } from '../../../engines/payment-engine/teacherDownloads'
import { capture } from '../../../utils/analytics'
import { saveGiftsSeen } from '../lib/giftSeen'
import GiftBox, { GiftBurst } from './GiftBox'
import { useTyped } from '../lib/useTyped'

export const SURFACE = 'teacher-gift'
const RETRY_MS = 5 * 1000
// How long the box takes to open. Longer than the gap in a double tap, so the
// second tap never lands on a button of the gift itself.
export const OPENING_MS = 950

const wantsStill = () => document.body?.getAttribute?.('data-a11y-motion') === 'reduced'
  || Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

export default function TeacherGiftPopup() {
  const { currentUser, userProfile } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const panelRef = useRef(null)
  const boxRef = useRef(null)
  const titleRef = useRef(null)
  const typed = useTyped()
  const uid = currentUser?.uid
  const gifts = unseenGifts(userProfile)
  // What it said when it opened, and what was closed here before the account
  // has answered.
  const [shown, setShown] = useState(null)
  const [closedUpTo, setClosedUpTo] = useState(0)
  // 'box' (shaking), 'opening', then 'open' with the gift itself.
  const [stage, setStage] = useState('box')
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
      setStage('box')
      setShown(giftsRef.current)
    }
    tryOpen()
    const timer = setInterval(tryOpen, RETRY_MS)
    return () => clearInterval(timer)
  }, [due, open, typed])

  // Less important pop-ups wait for this one.
  const waiting = due || open
  useEffect(() => (waiting ? holdPopupTurn(SURFACE) : undefined), [waiting])

  // The box opens by itself once the lid is off. The gift's title then takes the
  // focus the box had.
  const opening = open && stage === 'opening'
  useEffect(() => {
    if (!opening) return undefined
    const timer = setTimeout(() => setStage('open'), OPENING_MS)
    return () => clearTimeout(timer)
  }, [opening])
  const told = open && stage === 'open'
  useEffect(() => { if (told) titleRef.current?.focus({ preventScroll: true }) }, [told])

  function openBox() {
    if (stage !== 'box') return
    capture('teacher_gift_box_opened', { studios: shown.rows.length })
    setStage(wantsStill() ? 'open' : 'opening')
  }

  function close() {
    interruptionBudget.recordDismissal(SURFACE)
    setClosedUpTo(shown.upTo)
    // Not saved (no connection that ever comes back): it is told once more.
    if (told) Promise.resolve(saveGiftsSeen(uid, shown.upTo)).catch(() => {})
    setShown(null)
  }

  const first = shown ? giftStudio(shown.rows[0].tool) : null

  function start() {
    if (!confirmShellNavigation()) return
    capture('teacher_gift_popup_start', { tool: first.tool })
    close()
    navigate(first.route)
  }

  useFocusTrap(panelRef, { active: open, onEscape: open ? close : undefined, initialFocusRef: boxRef })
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
      aria-describedby={told ? 'teacher-gift-words' : undefined}
      data-testid="teacher-gift-popup"
    >
      {/* A tap beside the unopened box does not send the gift away. */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={told ? close : undefined} aria-hidden="true" />
      {stage !== 'box' && <GiftBurst />}
      <div
        ref={panelRef}
        className={`relative max-h-[calc(100dvh-2rem)] w-full max-w-sm text-center ${told ? 'zt-gift-card overflow-y-auto rounded-2xl theme-card p-6 shadow-2xl' : ''}`}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          // The focus rule in index.css sets position: relative on a focused button.
          style={{ position: 'absolute' }}
          className={`absolute right-2 grid h-11 w-11 place-items-center rounded-full shadow-none ${told ? 'top-2 theme-bg-subtle theme-text-muted' : 'top-0 bg-white/15 text-white'}`}
        >
          <Icon as={X} size="sm" />
        </button>

        {told ? (
          <>
            <h2 ref={titleRef} tabIndex={-1} id="teacher-gift-title" className="mt-2 px-8 font-display text-xl font-black outline-none theme-text">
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
          </>
        ) : (
          <>
            <h2 id="teacher-gift-title" className="mb-14 px-14 font-display text-2xl font-black text-white">
              A gift from ZedExams
            </h2>
            <GiftBox opening={opening} onOpen={openBox} buttonRef={boxRef} />
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
