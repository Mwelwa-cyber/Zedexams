/**
 * CookieConsentBanner — asks once whether product analytics may run (audit D2).
 *
 * Decline-by-default: until the person says yes, the analytics SDK never loads.
 * The box goes away for good once they answer, and the public /preferences page
 * lets anybody change the answer later, signed in or not.
 *
 * On the website it waits for the second page and stays away from sign-in,
 * payment, quizzes and games (utils/cookieBoxCore). Pop-ups that wait for the
 * answer (shared/hooks/useConsentAnswered) wait with it.
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  CONSENT_ACCEPTED,
  CONSENT_DECLINED,
  getConsent,
  onConsentChange,
  setConsent,
} from '../../utils/analyticsConsent'
import { COOKIE_BOX_KEY, mayShowCookieBox, nextCookieBoxMemory, pagePath } from '../../utils/cookieBoxCore'
import { isNativePlatform } from '../../utils/runtime'

/**
 * Bottom bars this banner must not cover, in the order it should not
 * matter which one is up: the learner shell's 4-tab bar and the legacy
 * chrome's twin. Both are `position: fixed` at the bottom of the
 * viewport, and this banner is `z-[80]` against their `z-30`/`z-40`.
 */
const BOTTOM_BAR_SELECTOR = '.lhx-nav, nav[aria-label="Primary mobile navigation"]'

// Remembered for the visit, so a refresh or a full page load is not a new first page.
function readMemory() {
  try { return sessionStorage.getItem(COOKIE_BOX_KEY) } catch { return null }
}
function writeMemory(value) {
  try { sessionStorage.setItem(COOKIE_BOX_KEY, value) } catch { /* kept in the component */ }
}

const PRESSABLE = 'a, button, [role="button"], [role="link"], [role="tab"]'

/** What cookieBoxCore remembers about this visit, kept up to date page by page. */
function useVisitMemory(pathname, asking) {
  const [memory, setMemory] = useState(readMemory)
  // Another page was remembered: it loaded in full before this one, so this one
  // was opened by the person. The SAME page again is only a refresh.
  const pressed = useRef(memory !== null && memory !== pagePath(pathname))

  // 'click' and not 'pointerdown': an impatient tap on a page still loading is
  // not a choice, and a screen reader's "activate" sends a click alone.
  useEffect(() => {
    if (!asking) return undefined
    const press = (event) => { if (event.target?.closest?.(PRESSABLE)) pressed.current = true }
    window.addEventListener('click', press, true)
    return () => window.removeEventListener('click', press, true)
  }, [asking])

  useEffect(() => {
    if (!asking) return
    setMemory((before) => nextCookieBoxMemory(before, pathname, pressed.current))
  }, [asking, pathname])

  useEffect(() => {
    if (asking && memory) writeMemory(memory)
  }, [asking, memory])

  return memory
}

export default function CookieConsentBanner() {
  // How much room a bottom bar is taking, if one is mounted at all.
  const [barHeight, setBarHeight] = useState(0)
  const { pathname } = useLocation()
  // Hidden until the effect resolves, so the banner doesn't flash on returning visits.
  const [undecided, setUndecided] = useState(false)
  // The Android app's welcome screen ("/") is one small screen this panel would
  // cover, so there it asks on the next page. Nothing is counted before an answer.
  const native = isNativePlatform()
  const memory = useVisitMemory(pathname, undecided && !native)
  const visible = undecided && (native ? pathname !== '/' : mayShowCookieBox(memory, pathname))

  useEffect(() => {
    setUndecided(getConsent() === null)
    // The same question can be answered on /preferences.
    return onConsentChange((value) => setUndecided(value === null))
  }, [])

  /**
   * A child's first screen was this panel pinned over the tab bar
   * (LEARNER_UI_AUDIT L-19) — covering the navigation with a dialog they
   * have to read before they can move.
   *
   * The height is MEASURED rather than taken from `--lhx-nav-h`, which
   * looks like the obvious answer and is the wrong one: that token is
   * declared unconditionally on `:root`, so it reads 76px on `/pricing`
   * and every other page with no bar at all, and the banner would float
   * above nothing. Measuring also means this cannot drift if the bar's
   * height changes, and it answers 0 on the marketing pages by simply
   * finding no bar.
   *
   * Re-measured on navigation because the bars mount and unmount per
   * route. A bar hidden by the auto-hide-on-scroll transform still
   * reports its height, which is what we want — it comes back on the
   * next scroll up, and a banner that moved with it would be worse.
   *
   * From 1000px `.lhx-nav` is the learner side menu, as tall as the screen.
   * That is not a bottom bar, so nothing is reserved for it.
   */
  useEffect(() => {
    if (!visible) return
    const bar = document.querySelector(BOTTOM_BAR_SELECTOR)
    const height = bar ? Math.round(bar.getBoundingClientRect().height) : 0
    setBarHeight(height < window.innerHeight / 2 ? height : 0)
  }, [visible, pathname])

  /**
   * While the banner shows, the page gets the same height added at its foot,
   * so whatever the banner covers (Sign in, on a small phone) can always be
   * scrolled clear of it. The bar's own height is left out: a page with a
   * bottom bar already keeps that much space free.
   */
  const panelRef = useRef(null)
  useEffect(() => {
    if (!visible || !panelRef.current) return undefined
    const panel = panelRef.current
    const { style } = document.body
    const before = style.paddingBottom
    const reserve = () => {
      style.paddingBottom = `${Math.max(0, Math.ceil(panel.getBoundingClientRect().height) - barHeight)}px`
    }
    reserve()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserve)
    observer?.observe(panel)
    window.addEventListener('resize', reserve)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', reserve)
      style.paddingBottom = before
    }
  }, [visible, barHeight])

  if (!visible) return null

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Cookie consent"
      aria-describedby="cookie-box-question"
      aria-live="polite"
      style={{ paddingBottom: `calc(${barHeight}px + env(safe-area-inset-bottom, 0px) + 12px)` }}
      className="zx-hide-on-keyboard fixed inset-x-0 bottom-0 z-[80] px-3 pointer-events-none"
    >
      <div className="pointer-events-auto w-fit max-w-2xl mx-auto theme-card border theme-border rounded-radius-md shadow-elev-lg py-2 pl-3 pr-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="grow shrink basis-32 min-w-0 theme-text text-[13px] leading-snug">
          <span aria-hidden="true">🍪 </span>
          <span id="cookie-box-question" className="font-bold">Can we see which lessons get used, to make ZedExams better?</span>{' '}
          <Link to="/preferences" className="theme-accent-text font-bold underline inline-block py-1">Read more</Link>
        </p>
        {/* Side by side and the same size: neither answer is the easy one. They
            drop below the question on a page zoomed in a long way. */}
        <div className="ml-auto flex flex-shrink-0 gap-2">
          <button
            type="button"
            onClick={() => setConsent(CONSENT_DECLINED)}
            className="min-h-[44px] w-14 rounded-full border-2 theme-border theme-text bg-transparent text-sm font-bold hover:theme-bg-subtle"
          >
            No
          </button>
          <button
            type="button"
            onClick={() => setConsent(CONSENT_ACCEPTED)}
            className="min-h-[44px] w-14 rounded-full border-2 border-transparent theme-accent-fill theme-on-accent text-sm font-bold shadow-sm hover:opacity-90"
          >
            Yes
          </button>
        </div>
      </div>
    </div>
  )
}
