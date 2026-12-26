/**
 * src/shared/utils/backHandlerCore.js
 *
 * What the Android back button does BEFORE it moves through history.
 *
 * The native shell (src/utils/nativeShell.js) used to answer every press with
 * `history.back()` or "exit the app". So with a sheet open, back left the page
 * underneath it, and in the middle of a quiz it left the quiz with no question
 * asked. `beforeunload` does not cover either: it fires when the DOCUMENT
 * unloads, and an in-app back never unloads it.
 *
 * One press is offered to five parties, in this order, and the first to take
 * it ends the press:
 *
 *   1. OVERLAY handlers — a pop-up that Escape cannot close (the exam's exit
 *      sheet) says for itself what back means.
 *   2. An open pop-up MENU — a three-dot menu, the theme picker. Found by its
 *      trigger, which states both that it opens something (`aria-haspopup`)
 *      and that the something is open (`aria-expanded="true"`), and sent a
 *      synthetic Escape. A menu is always the newest thing on screen, so it
 *      is asked before the dialog it may have been opened from.
 *   3. The topmost open dialog in the page — sent a synthetic Escape, which is
 *      what every sheet and dialog here already closes on. No per-dialog
 *      wiring, so a dialog added tomorrow is covered the day it is written.
 *   4. PAGE handlers — a quiz in progress asks "Leave?" instead of leaving.
 *   5. Nothing took it → the caller does what it always did.
 *
 * A menu or dialog that ignores Escape must not turn back into a dead button:
 * if the SAME element is still open on the next press, it is skipped and the
 * press carries on down the list.
 *
 * Module-scope state, no React, no DOM at load — node-testable
 * (scripts/test-back-handler-core.mjs).
 */

/*
 * On the WEBSITE nothing calls this for an ordinary page. A page or pop-up that
 * asks for it (`useBackHandler(…, { web: true })`, `useBackClosesPopup`) gets
 * the browser's Back offered to the same list, with one difference: only page
 * handlers registered with `web` are asked, because the others (the app's exit
 * prompt, a screen's own inner steps) were written for the Android button.
 */

const overlayHandlers = []
const pageHandlers = []
let lastEscapeTarget = null

/**
 * Register a handler. It is called with no arguments and returns `false` to
 * decline the press (anything else, including undefined, means "taken").
 * The most recent registration is asked first. Returns a disposer.
 *
 * @param {() => (boolean|void)} fn
 * @param {{overlay?: boolean, web?: boolean}} [options] overlay handlers outrank
 *   open dialogs; `web` page handlers are asked by the browser's Back too.
 */
export function registerBackHandler(fn, { overlay = false, web = false } = {}) {
  if (typeof fn !== 'function') return () => {}
  const list = overlay ? overlayHandlers : pageHandlers
  const entry = { fn, web }
  list.push(entry)
  return () => {
    const i = list.indexOf(entry)
    if (i !== -1) list.splice(i, 1)
  }
}

function runHandlers(list, webOnly = false) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (webOnly && !list[i].web) continue
    let taken = false
    // A handler that throws must not swallow the press for everyone after it.
    try { taken = list[i].fn() !== false } catch { taken = false }
    if (taken) return true
  }
  return false
}

// MODAL dialogs only. `role="dialog"` alone also marks things that sit beside
// the page without blocking it — the cookie banner, the suggestion nudge, the
// notes reader's word sheet (aria-modal="false") — and treating those as
// "something to close" would cost a dead back press on every screen they
// appear on.
export const DIALOG_SELECTOR = '[aria-modal="true"]'

function isShown(el, view) {
  if (!el || el.isConnected === false) return false
  if (el.getAttribute?.('aria-hidden') === 'true') return false
  if (el.hasAttribute?.('inert') || el.hasAttribute?.('hidden')) return false
  // Catches a dialog kept mounted inside a hidden ancestor. Absent on older
  // WebViews (and jsdom), where the checks around it are what is left.
  if (typeof el.checkVisibility === 'function') {
    let visible = true
    try { visible = el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) } catch { visible = true }
    if (!visible) return false
  }
  const style = view?.getComputedStyle?.(el)
  if (style && (style.visibility === 'hidden' || style.display === 'none')) return false
  return true
}

/**
 * The dialog a back press should close: the LAST shown one in document order,
 * which is the one painted on top for every stacking pattern in this app
 * (a confirm over a sheet is mounted after the sheet).
 */
export function findTopDialog(doc, view) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null
  const all = Array.from(doc.querySelectorAll(DIALOG_SELECTOR))
  for (let i = all.length - 1; i >= 0; i -= 1) {
    if (isShown(all[i], view)) return all[i]
  }
  return null
}

// An OPEN pop-up, read off its trigger. `aria-expanded` alone is not enough:
// accordions and collapsible sections carry it too, and they are part of the
// page, not something back should close. `aria-haspopup` is what says "this
// opens a layer over the page".
export const POPUP_TRIGGER_SELECTOR = '[aria-haspopup][aria-expanded="true"]'

/** The trigger of the pop-up a back press should close, or null. */
export function findOpenPopupTrigger(doc, view) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null
  const all = Array.from(doc.querySelectorAll(POPUP_TRIGGER_SELECTOR))
  for (let i = all.length - 1; i >= 0; i -= 1) {
    if (all[i].getAttribute?.('aria-haspopup') === 'false') continue
    if (isShown(all[i], view)) return all[i]
  }
  return null
}

function sendEscape(dialog, doc, view) {
  const KeyboardEventCtor = view?.KeyboardEvent
  if (typeof KeyboardEventCtor !== 'function') return false
  // From the focused element when focus is inside the dialog, so a handler on
  // an inner element sees it; it bubbles to the document listeners either way.
  const active = doc.activeElement
  const target = active && typeof dialog.contains === 'function' && dialog.contains(active)
    ? active
    : dialog
  target.dispatchEvent(new KeyboardEventCtor('keydown', {
    key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true,
  }))
  return true
}

/**
 * Offer one back press to the registry. Returns true when something took it,
 * false when the caller should fall back to history.
 *
 * @param {{document?: Document, window?: Window, web?: boolean}} [env] `web`: the
 *   press came from the browser, not from the Android app.
 */
export function handleBackPress(env = {}) {
  const doc = env.document ?? (typeof document !== 'undefined' ? document : null)
  const view = env.window ?? (typeof window !== 'undefined' ? window : null)

  if (runHandlers(overlayHandlers)) { lastEscapeTarget = null; return true }

  const popup = findOpenPopupTrigger(doc, view)
  if (popup && popup !== lastEscapeTarget) {
    if (sendEscape(popup, doc, view)) {
      lastEscapeTarget = popup
      return true
    }
  }

  const dialog = findTopDialog(doc, view)
  if (dialog && dialog !== lastEscapeTarget) {
    if (sendEscape(dialog, doc, view)) {
      lastEscapeTarget = dialog
      return true
    }
  }
  // Either nothing is open, or what is open already ignored one Escape.
  if (!dialog && !popup) lastEscapeTarget = null

  return runHandlers(pageHandlers, env.web === true)
}

/** Would the page on screen ask before it is left (a quiz, an exam, a game round)? */
export const pageAsksBeforeLeaving = () => pageHandlers.some(({ web }) => web)

/** Test-only: drop every handler and the Escape memory. */
export function __resetBackHandlers() {
  overlayHandlers.length = 0
  pageHandlers.length = 0
  lastEscapeTarget = null
}
