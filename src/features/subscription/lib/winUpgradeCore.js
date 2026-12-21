/**
 * winUpgradeCore — the pure decisions behind the upgrade pop-up a free
 * learner sees after a win (WinUpgradeHost). No React, no Firebase, no clock.
 *
 * The owner asked for it on 2026-12-21: pop-ups, instead of a "Free" label in
 * the header. HOW OFTEN is not decided here — that is the interruption budget
 * (one full-screen pop-up per session, a day's quiet after any is closed, a
 * week after three). This decides WHERE and WHAT IT SAYS.
 */
import { LEARNER_TABS } from '../../../shared/constants/learnerTabs.js'
import { WIN } from '../../../shared/utils/learnerWins.js'
import { SUPPRESSION } from '../../../services/entitlements/interruptionBudget.js'

/** A win older than this is over: the pop-up would read as out of nowhere. */
export const WIN_LIFETIME_MS = 10 * 60 * 1000
/** Lets the "+15 XP" / streak toast (up to 7 s) finish first. */
export const WIN_SETTLE_MS = 8 * 1000

function trimSlash(pathname) {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

const TAB_ROOTS = LEARNER_TABS.map((tab) => tab.to)

/**
 * May the pop-up open here?
 *
 * Only on the front page of one of the five learner tabs. An allow-list, not a
 * quiet-list: quizzes, results, notes, papers and games each have their own
 * routes, and a new one must not have to be remembered here to stay quiet.
 *
 * And never on the page the win was earned on, because that is the page
 * showing the score or the celebration.
 */
export function isCalmAfterWin(pathname, wonOnPath = null) {
  if (typeof pathname !== 'string' || !pathname) return false
  const here = trimSlash(pathname)
  if (wonOnPath && trimSlash(wonOnPath) === here) return false
  return TAB_ROOTS.includes(here)
}

export const winHasPassed = (win, nowMs) => !win || nowMs - win.at > WIN_LIFETIME_MS
export const winIsSettled = (win, nowMs) => Boolean(win) && nowMs - win.at >= WIN_SETTLE_MS

/**
 * After a refusal from the interruption budget: is it worth asking again for
 * this win? A quiet moment passes in seconds. A cooldown or the session cap
 * outlives the win, so the win is dropped.
 */
export function refusalMayPass(reason) {
  return reason === SUPPRESSION.APP_OPEN_QUIET || reason === SUPPRESSION.BLOCKED_CONTEXT
}

/**
 * The words. They name only what a plan really opens (the rest of a note, and
 * Listen). Past papers are free, so they are not in the offer.
 *
 * No price: Google Play's sheet owns it on Android, and the plan sheet one tap
 * later shows it on the web.
 *
 * @param {{event: string, streak?: number}} win
 * @param {{under18?: boolean}} [opts]
 */
export function winUpgradeCopy(win, { under18 = false } = {}) {
  const streak = win?.event === WIN.STREAK && Number(win.streak) >= 2
  const offer = 'Want to go further? A plan opens every study note to the end, and lets you listen to the notes that are read aloud.'
  return {
    emoji: streak ? '🔥' : '🎉',
    title: streak ? `${win.streak} days in a row!` : 'You finished a quiz!',
    body: under18 ? `${offer} Ask a parent or guardian to choose one with you.` : offer,
    cta: 'See plans',
  }
}
