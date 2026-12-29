/**
 * WinUpgradeHost — opens MomentOfWinModal for a learner on the free plan,
 * after they finish a quiz or carry their streak on.
 *
 * The owner asked for it on 2026-12-21. It covers a learner whose plan has
 * ended too, but gives way to PlanEndingPopup's "Your subscription has
 * expired" whenever that one is still to be shown.
 *
 * ── After the win, not on top of it ─────────────────────────────────────
 *
 * A win is remembered, not acted on. The pop-up opens once the learner has
 * LEFT the page they won on (their score, their review, the celebration) and
 * reached the front page of a learner tab, with nothing else open. If that
 * does not happen within ten minutes the win is forgotten. The rules are in
 * ../lib/winUpgradeCore.js; how often is the interruption budget's.
 *
 * Not on an account's first day: that day is for the first quiz (owner,
 * 2026-12-29).
 *
 * Mounted once in App.jsx. Mounting it, signing in or changing page shows
 * nothing without a win.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import {
  AGE_BAND,
  TIER,
  interruptionBudget,
  unlockSheet,
  useEntitlements,
} from '../../../services/entitlements'
import { paywall } from '../../../engines/payment-engine/paywall'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import { subscribeLearnerWins } from '../../../shared/utils/learnerWins'
import { holdPopupTurn } from '../../../shared/utils/popupsWaiting'
import { accountCreatedMs, isNewAccount } from '../../../shared/utils/welcomeFirstWinCore'
import { resolvePlanEnding, wasShown } from '../lib/planEndingReminder'
import {
  isCalmAfterWin,
  refusalMayPass,
  winHasPassed,
  winIsSettled,
  winUpgradeCopy,
} from '../lib/winUpgradeCore'
import { SURFACE as PLAN_ENDING_SURFACE } from './PlanEndingPopup'
import MomentOfWinModal, { SURFACE } from './MomentOfWinModal'

// The page gets a moment to draw before the first try, then one try every few
// seconds while something else is in the way.
const FIRST_TRY_MS = 1500
const RETRY_MS = 3000

const POPUP_SELECTOR = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]'

function somethingElseIsOpen() {
  return paywall.isActive() || unlockSheet.isActive() ||
    document.visibilityState === 'hidden' ||
    Boolean(document.querySelector(POPUP_SELECTOR))
}

/** Is "Your subscription has expired" (or "ends tomorrow") still to come? */
function planEndingIsNext(profile) {
  const reminder = resolvePlanEnding(profile)
  return Boolean(reminder) && !wasShown(reminder.key) &&
    interruptionBudget.evaluate({ tier: TIER.FULL_SCREEN, surface: PLAN_ENDING_SURFACE }).allowed
}

export default function WinUpgradeHost() {
  const { currentUser, userProfile, isLearner, canAccessFullContent } = useAuth()
  const { planState } = useEntitlements()
  const { pathname } = useLocation()
  const consentAnswered = useConsentAnswered()
  const uid = currentUser?.uid || null
  // Both answers have to be "not paid": they differ on an odd account (a paid
  // flag with no end date), and asking a paying learner to pay is the worse
  // mistake of the two.
  const onFreePlan = Boolean(uid && isLearner && !canAccessFullContent && !planState.unlocked)

  const [win, setWin] = useState(null)
  const [showing, setShowing] = useState(null)

  const pathRef = useRef(pathname)
  useEffect(() => { pathRef.current = pathname }, [pathname])

  // Another account on this device starts with no win of its own.
  useEffect(() => {
    setWin(null)
    setShowing(null)
    return subscribeLearnerWins((next) => setWin({ ...next, path: pathRef.current }))
  }, [uid])

  const createdAtMs = accountCreatedMs({ profile: userProfile, user: currentUser })
  const waiting = Boolean(win) && !showing && onFreePlan && consentAnswered &&
    isCalmAfterWin(pathname, win?.path)

  useEffect(() => {
    if (!waiting) return undefined
    function tryOpen() {
      const now = Date.now()
      if (winHasPassed(win, now) || isNewAccount({ createdAtMs, nowMs: now, windowDays: 1 })) { setWin(null); return }
      if (!winIsSettled(win, now) || somethingElseIsOpen() || planEndingIsNext(userProfile)) return
      const request = { tier: TIER.FULL_SCREEN, surface: SURFACE, context: null }
      const verdict = interruptionBudget.evaluate(request)
      if (!verdict.allowed) {
        if (refusalMayPass(verdict.reason)) return
        // Asked once through canShow so the refusal reaches the analytics.
        interruptionBudget.canShow(request)
        setWin(null)
        return
      }
      setShowing(win)
      setWin(null)
    }
    const first = setTimeout(tryOpen, FIRST_TRY_MS)
    const timer = setInterval(tryOpen, RETRY_MS)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [waiting, win, userProfile, createdAtMs])

  const due = waiting || Boolean(showing)
  useEffect(() => (due ? holdPopupTurn(SURFACE) : undefined), [due])

  if (!showing || !onFreePlan) return null
  const copy = winUpgradeCopy(showing, { under18: planState.ageBand !== AGE_BAND.ADULT })

  return (
    <MomentOfWinModal
      trigger={showing.event}
      gate="AFTER_WIN"
      emoji={copy.emoji}
      title={copy.title}
      body={copy.body}
      cta={copy.cta}
      onClose={() => setShowing(null)}
    />
  )
}
