/**
 * WhatsAppHelpButton — a round WhatsApp button in the bottom-right corner.
 * One tap opens a chat with the ZedExams support number, with a greeting
 * already typed.
 *
 * NOT MOUNTED (owner decision, 2026-12-21): the floating button was removed
 * from every page. The component and its rules are kept so it can come back
 * with one line in App.jsx; until then nothing renders it. Before that it
 * was mounted for signed-out visitors only (showFloatingButtonFor).
 *
 * Now and then a small "Any questions?" bubble slides out beside it. Every
 * limit on that bubble (how often, where, when not) is in
 * shared/utils/whatsAppHelpCore, which is node-tested.
 *
 * Staying clear of other controls: the corner is shared with bottom tab bars,
 * the quiz runner's Next/Submit bar, back-to-top buttons and the cookie
 * banner, and which of them is up changes per page and per scroll. Rather
 * than a list of selectors that drifts, the button looks at what is under it
 * (document.elementsFromPoint) and lifts itself above any bottom-anchored
 * fixed element there. z-index 45 keeps it above tab bars (30/40) and below
 * modals, the cookie banner (80), the update prompt (90) and toasts (200).
 *
 * Not shown in the Android app: the app bundles the site, so it would only
 * arrive with an app update, and a wa.me link with a number does not reliably
 * leave the WebView (see ShareWithParent).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import useConsentAnswered from '../hooks/useConsentAnswered'
import { isNativePlatform } from '../../utils/runtime.js'
import {
  NUDGE_DELAY_MS,
  NUDGE_RETRY_MS,
  NUDGE_VISIBLE_MS,
  WHATSAPP_HELP_SESSION_KEY,
  WHATSAPP_HELP_STORAGE_KEY,
  buttonSideOn,
  isButtonHiddenOn,
  isFocusPath,
  liftAbove,
  parseHelpState,
  shouldNudge,
  whatsAppHelpUrl,
} from '../utils/whatsAppHelpCore.js'

const SIZE = 52
const RIGHT = 16
const BASE_BOTTOM = 16
const GAP = 12
/** The same "phone" the typing effect below uses. */
const SMALL_SCREEN_PX = 640
const isSmallScreen = () => typeof window !== 'undefined' && window.innerWidth < SMALL_SCREEN_PX
const POPUP_SELECTOR = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]'

function readState() {
  try { return parseHelpState(localStorage.getItem(WHATSAPP_HELP_STORAGE_KEY)) } catch { return parseHelpState(null) }
}
function writeState(patch) {
  try {
    const next = { ...readState(), ...patch }
    localStorage.setItem(WHATSAPP_HELP_STORAGE_KEY, JSON.stringify(next))
  } catch { /* private mode: the nudge just shows a little more often */ }
}
function nudgedThisSession() {
  try { return sessionStorage.getItem(WHATSAPP_HELP_SESSION_KEY) === '1' } catch { return false }
}
function markNudgedThisSession() {
  try { sessionStorage.setItem(WHATSAPP_HELP_SESSION_KEY, '1') } catch { /* ignore */ }
}

function otherPopupOpen(self) {
  if (typeof document === 'undefined') return false
  return Array.from(document.querySelectorAll(POPUP_SELECTOR)).some((el) => !self?.contains(el))
}

function isTypingTarget(el) {
  if (!el || el === document.body) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true
}

/** Distance from the bottom edge that clears whatever fixed thing is in the corner. */
function measureBottom(self, side = 'right') {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return BASE_BOTTOM
  const vh = window.innerHeight
  const vw = window.innerWidth
  // The three columns under the button, in whichever corner it is in.
  const xs = side === 'left'
    ? [RIGHT + 4, RIGHT + SIZE / 2, RIGHT + SIZE - 4]
    : [vw - RIGHT - 4, vw - RIGHT - SIZE / 2, vw - RIGHT - SIZE + 4]
  let bottom = BASE_BOTTOM
  // A few passes: lifting above one bar can land the button on a FAB above it.
  for (let pass = 0; pass < 4; pass += 1) {
    const ys = [vh - bottom - 4, vh - bottom - SIZE / 2, vh - bottom - SIZE + 4]
    const seen = new Set()
    const obstacles = []
    for (const x of xs) {
      for (const y of ys) {
        if (y < 0) continue
        for (const hit of document.elementsFromPoint(x, y)) {
          // Walk up too: a fixed wrapper with pointer-events:none (the cookie
          // banner's) is never hit itself, only the card inside it.
          for (let el = hit; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
            if (seen.has(el)) break
            seen.add(el)
            if (self?.contains(el)) break
            const pos = window.getComputedStyle(el).position
            if (pos === 'fixed') {
              obstacles.push(el.getBoundingClientRect())
              break
            }
            if (pos === 'sticky') {
              const r = el.getBoundingClientRect()
              if (r.bottom >= vh - 1) obstacles.push(r)
              break
            }
          }
        }
      }
    }
    const next = liftAbove(obstacles, { viewportHeight: vh, base: bottom, gap: GAP })
    if (next <= bottom) break
    bottom = next
  }
  return bottom
}

function WhatsAppGlyph({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M16.04 3C9.4 3 4 8.4 4 15.04c0 2.32.66 4.5 1.82 6.36L4 29l7.84-1.78a12 12 0 0 0 4.2.78c6.64 0 12.04-5.4 12.04-12.04S22.68 3 16.04 3Zm0 21.84a10 10 0 0 1-5.1-1.4l-.36-.22-3.86.88.84-3.78-.24-.4a9.84 9.84 0 0 1-1.5-5.16C5.82 9.42 10.4 4.84 16.04 4.84S26.26 9.42 26.26 15.04c0 5.62-4.58 10.2-10.22 10.2Zm6-7.66c-.32-.16-1.92-.96-2.22-1.06-.3-.12-.52-.16-.74.16-.22.32-.86 1.04-1.06 1.26-.2.22-.4.24-.72.08-.32-.16-1.36-.5-2.6-1.6-.96-.86-1.6-1.92-1.78-2.24-.18-.32-.02-.5.14-.66.14-.14.32-.36.48-.54.16-.18.22-.32.32-.52.1-.22.06-.4-.02-.56-.08-.16-.74-1.78-1.02-2.42-.26-.62-.54-.54-.74-.56-.18-.02-.4-.02-.6-.02s-.56.08-.86.4c-.3.32-1.14 1.12-1.14 2.74s1.16 3.18 1.32 3.4c.16.22 2.3 3.5 5.6 4.92.78.34 1.4.54 1.88.7.78.24 1.5.2 2.06.12.62-.08 1.92-.78 2.2-1.54.28-.76.28-1.4.2-1.54-.08-.14-.3-.22-.62-.38Z" />
    </svg>
  )
}

export default function WhatsAppHelpButton() {
  const { pathname } = useLocation()
  const consentAnswered = useConsentAnswered()
  const rootRef = useRef(null)
  const pathRef = useRef(pathname)
  const [native] = useState(() => isNativePlatform())
  const [bottom, setBottom] = useState(BASE_BOTTOM)
  const [side, setSide] = useState(() => buttonSideOn(pathname, { small: isSmallScreen() }))
  const [typing, setTyping] = useState(false)
  const [nudgeOpen, setNudgeOpen] = useState(false)
  const [nudgeHeld, setNudgeHeld] = useState(false)
  const hidden = native || isButtonHiddenOn(pathname)

  pathRef.current = pathname

  // Keep clear of whatever is in the corner: on navigation, resize, scroll and
  // DOM changes (bars mount per route and auto-hide on scroll), throttled.
  useEffect(() => {
    if (hidden) return undefined
    let timer = null
    const run = () => {
      timer = null
      // The corner first: what is under the button depends on it.
      const nextSide = buttonSideOn(pathRef.current, { small: isSmallScreen() })
      setSide(nextSide)
      setBottom(measureBottom(rootRef.current, nextSide))
    }
    const schedule = () => {
      if (timer == null) timer = window.setTimeout(run, 150)
    }
    run()
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { passive: true, capture: true })
    let observer = null
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(schedule)
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] })
    }
    return () => {
      if (timer != null) window.clearTimeout(timer)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, { capture: true })
      observer?.disconnect()
    }
  }, [hidden, pathname])

  // On a phone the open keyboard leaves little room; step aside while typing.
  useEffect(() => {
    if (hidden) return undefined
    const update = () => {
      const small = isSmallScreen()
      setTyping(small && isTypingTarget(document.activeElement))
    }
    const later = () => window.setTimeout(update, 0)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', later)
    return () => {
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', later)
    }
  }, [hidden])

  // The occasional nudge.
  useEffect(() => {
    if (hidden || !consentAnswered) return undefined
    let timer = null
    const attempt = () => {
      const ok = shouldNudge({
        now: Date.now(),
        state: readState(),
        nudgedThisSession: nudgedThisSession(),
        pathname: pathRef.current,
        consentAnswered: true,
        otherPopupOpen: otherPopupOpen(rootRef.current),
        typing: isTypingTarget(document.activeElement),
      })
      if (ok && document.visibilityState !== 'hidden') {
        markNudgedThisSession()
        writeState({ lastShownAt: Date.now() })
        setNudgeOpen(true)
        return
      }
      if (nudgedThisSession()) return
      timer = window.setTimeout(attempt, NUDGE_RETRY_MS)
    }
    timer = window.setTimeout(attempt, NUDGE_DELAY_MS)
    return () => { if (timer != null) window.clearTimeout(timer) }
  }, [hidden, consentAnswered])

  // It leaves by itself, unless the pointer or focus is on it.
  useEffect(() => {
    if (!nudgeOpen || nudgeHeld) return undefined
    const t = window.setTimeout(() => setNudgeOpen(false), NUDGE_VISIBLE_MS)
    return () => window.clearTimeout(t)
  }, [nudgeOpen, nudgeHeld])

  // Never left open over a quiz the learner has just started.
  useEffect(() => {
    if (nudgeOpen && isFocusPath(pathname)) setNudgeOpen(false)
  }, [pathname, nudgeOpen])

  const onChat = useCallback(() => {
    writeState({ chattedAt: Date.now() })
    setNudgeOpen(false)
  }, [])
  const onDismiss = useCallback(() => {
    writeState({ dismissedAt: Date.now() })
    setNudgeOpen(false)
  }, [])

  if (hidden) return null

  const href = whatsAppHelpUrl()

  return (
    <div
      ref={rootRef}
      data-testid="whatsapp-help"
      data-side={side}
      className="whatsapp-help print:hidden"
      style={{
        position: 'fixed',
        [side]: `calc(${RIGHT}px + env(safe-area-inset-${side}, 0px))`,
        bottom: `calc(${bottom}px + env(safe-area-inset-bottom, 0px))`,
        zIndex: 45,
        display: 'flex',
        // The bubble opens towards the middle of the screen from either corner.
        flexDirection: side === 'left' ? 'row-reverse' : 'row',
        alignItems: 'center',
        gap: 8,
        transition: 'bottom 200ms ease, opacity 150ms ease',
        opacity: typing ? 0 : 1,
        pointerEvents: typing ? 'none' : undefined,
      }}
      aria-hidden={typing ? 'true' : undefined}
    >
      {nudgeOpen && (
        <div
          role="status"
          aria-live="polite"
          onMouseEnter={() => setNudgeHeld(true)}
          onMouseLeave={() => setNudgeHeld(false)}
          onFocus={() => setNudgeHeld(true)}
          onBlur={() => setNudgeHeld(false)}
          data-testid="whatsapp-help-nudge"
          className="whatsapp-help-nudge animate-scale-in theme-card theme-border border rounded-2xl shadow-elev-lg flex items-start gap-1 pl-3 pr-1 py-2"
          style={{ maxWidth: 'min(240px, calc(100vw - 100px))' }}
        >
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onChat}
            className="theme-text text-sm leading-snug py-1 no-underline"
          >
            <span className="font-black block">Any questions?</span>
            <span className="theme-text-muted text-xs">Chat with us on WhatsApp.</span>
          </a>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="theme-text-muted shrink-0 w-8 h-8 grid place-items-center rounded-full hover:theme-bg-subtle text-lg leading-none"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onChat}
        aria-label="Ask us a question on WhatsApp"
        title="Ask us a question on WhatsApp"
        data-testid="whatsapp-help-button"
        className="whatsapp-help-button grid place-items-center rounded-full shadow-elev-lg text-white hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{ width: SIZE, height: SIZE, background: '#25D366', transition: 'transform 150ms ease', flexShrink: 0 }}
      >
        <WhatsAppGlyph size={28} />
      </a>
    </div>
  )
}
