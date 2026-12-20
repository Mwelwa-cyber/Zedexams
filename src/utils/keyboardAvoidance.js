import { isNativePlatform } from './runtime'
import {
  isBarSized,
  isKeyboardLikelyOpen,
  isTypingTarget,
  scrollDeltaToReveal,
  visibleBand,
} from '../shared/utils/keyboardAvoidanceCore.js'

/**
 * Keep the box someone is typing in above the phone keyboard, on every page.
 *
 * Two jobs, both phone-only (touch screens and the Android app; a computer
 * never gets here):
 *   1. While the keyboard is up, <html> carries `zx-kb-open`. index.css uses it
 *      to tuck away the bottom tab bars and floating buttons, which otherwise
 *      ride up on top of the keyboard and cover the box.
 *   2. When a box gets focus, and each time the viewport changes size while
 *      it has focus (the keyboard sliding up), the box is scrolled into the
 *      strip of screen left between any fixed top bar and the keyboard or
 *      fixed bottom bar. It is never moved while the person scrolls.
 *
 * The decisions are in shared/utils/keyboardAvoidanceCore.js.
 */

const KB_OPEN_CLASS = 'zx-kb-open'
// The keyboard slides in over ~250ms and the Android app resizes the WebView
// once it lands, so the box is re-checked a few times after focus.
const FOCUS_CHECKS_MS = [60, 320, 650]

let initialized = false

export function initKeyboardAvoidance() {
  if (initialized) return
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const touch = isNativePlatform()
    || window.matchMedia?.('(pointer: coarse)')?.matches === true
  if (!touch) return
  initialized = true

  const vv = window.visualViewport || null
  const viewportHeight = () => (vv ? vv.height : window.innerHeight)
  const viewportTop = () => (vv ? vv.offsetTop : 0)
  const widthKey = () => Math.round(vv ? vv.width : window.innerWidth)

  // Tallest height seen at each width with nothing being typed in. Keyed by
  // width so turning the phone round does not read as a keyboard.
  const baseHeights = new Map()
  const typingElement = () => {
    const el = document.activeElement
    return isTypingTarget(el) ? el : null
  }

  const refreshBase = () => {
    const key = widthKey()
    const now = viewportHeight()
    const prev = baseHeights.get(key) || 0
    // Without a box in focus the keyboard is down, so this height is the real
    // one (it can also shrink: a toolbar appeared). With one in focus only a
    // taller reading is trusted.
    if (!typingElement() || now > prev) baseHeights.set(key, now)
  }

  const syncClass = () => {
    const open = !!typingElement() && isKeyboardLikelyOpen({
      baseHeight: baseHeights.get(widthKey()) || viewportHeight(),
      viewportHeight: viewportHeight(),
    })
    const root = document.documentElement
    if (root.classList.contains(KB_OPEN_CLASS) !== open) root.classList.toggle(KB_OPEN_CLASS, open)
  }

  // The fixed/sticky bar (if any) under the point (x, y) that does not hold
  // the box itself. Hidden bars are not hit-tested, so a bar tucked away by
  // `zx-kb-open` is not counted.
  const barAt = (x, y, field) => {
    if (typeof document.elementsFromPoint !== 'function') return null
    const vh = viewportHeight()
    for (const hit of document.elementsFromPoint(x, y)) {
      for (let node = hit; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        const pos = window.getComputedStyle(node).position
        if (pos !== 'fixed' && pos !== 'sticky') continue
        if (node.contains(field)) break
        const rect = node.getBoundingClientRect()
        if (isBarSized(rect.height, vh)) return rect
        break
      }
    }
    return null
  }

  const edgeCovers = (field) => {
    const top = viewportTop()
    const h = viewportHeight()
    const w = vv ? vv.width : window.innerWidth
    const left = vv ? vv.offsetLeft : 0
    let topCover = 0
    let bottomCover = 0
    for (const fx of [0.2, 0.5, 0.8]) {
      const x = left + w * fx
      const b = barAt(x, top + h - 4, field)
      if (b) bottomCover = Math.max(bottomCover, top + h - b.top)
      const t = barAt(x, top + 4, field)
      if (t) topCover = Math.max(topCover, t.bottom - top)
    }
    return { topCover, bottomCover }
  }

  // Scroll the box's own scroll panes first (the app has full-height layouts
  // with an inner scroller), then the page for whatever is left.
  const scrollBy = (field, delta) => {
    let remaining = delta
    for (let node = field.parentElement; node && remaining !== 0 && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      const style = window.getComputedStyle(node)
      if (/(auto|scroll|overlay)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
        const before = node.scrollTop
        node.scrollTop = before + remaining
        remaining -= node.scrollTop - before
      }
      // Nothing outside a fixed layer moves it.
      if (style.position === 'fixed') return
    }
    if (remaining !== 0) window.scrollBy(0, remaining)
  }

  const reveal = () => {
    const field = typingElement()
    if (!field || !field.isConnected) return
    const { topCover, bottomCover } = edgeCovers(field)
    const band = visibleBand({ viewportTop: viewportTop(), viewportHeight: viewportHeight(), topCover, bottomCover })
    const rect = field.getBoundingClientRect()
    const delta = scrollDeltaToReveal(rect, band)
    if (delta !== 0) scrollBy(field, delta)
  }

  let focusTimers = []
  const clearFocusTimers = () => {
    focusTimers.forEach(clearTimeout)
    focusTimers = []
  }

  let frame = 0
  const onViewportChange = () => {
    if (frame) return
    frame = window.requestAnimationFrame(() => {
      frame = 0
      refreshBase()
      syncClass()
      if (typingElement()) reveal()
    })
  }

  document.addEventListener('focusin', (event) => {
    if (!isTypingTarget(event.target)) return
    clearFocusTimers()
    focusTimers = FOCUS_CHECKS_MS.map((ms) => setTimeout(() => {
      syncClass()
      reveal()
    }, ms))
  })
  document.addEventListener('focusout', () => {
    clearFocusTimers()
    // Focus may be moving straight to the next box; check once it has landed.
    // The base height is left alone: the keyboard is often still up here.
    setTimeout(syncClass, 0)
  })

  if (vv) vv.addEventListener('resize', onViewportChange)
  window.addEventListener('resize', onViewportChange)
  refreshBase()
}
