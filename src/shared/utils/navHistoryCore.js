/**
 * navHistoryCore — the pure decisions behind "back" on the learner side.
 *
 * WHY THIS EXISTS. Back used to be decided in three unrelated places that
 * never consulted each other: the Android hardware button ran a bare
 * `history.back()`, the bottom tabs pushed a new entry on every tap, and the
 * on-screen "‹" arrows pushed a fixed destination. The results:
 *
 *   • Home → Papers → Notes → Games, then back, walked through every tab.
 *   • Notes → a note → tap "‹" (which PUSHED /notes) → hardware back landed
 *     back inside the note. The two back buttons disagreed and could loop.
 *
 * Two rules fix both, and they live here so they are node-testable:
 *
 *   1. TABS ({@link tabNavAction}). Leaving Home for a tab adds ONE entry.
 *      Switching tab → tab REPLACES it. Returning to Home POPS back to the
 *      Home the learner left. So from any tab, back goes Home, then out —
 *      the Android convention — however many tabs were visited.
 *
 *   2. ARROWS ({@link upAction}). A "‹" is UP, to a named parent. If the
 *      previous in-app entry IS that parent, pop to it (no duplicate entry,
 *      scroll position kept). Otherwise REPLACE the current page with the
 *      parent, so hardware back does not return into the page just left.
 *      It never leaves the app: with no in-app history it replaces too.
 *
 * "In-app history" is read from the router's own `history.state.idx`, which
 * React Router writes on every entry it creates and preserves on replace.
 * `location.key !== 'default'` is NOT used: a redirect replaces the first
 * entry and changes its key while there is still nothing behind it.
 *
 * The path log is in memory only. After a reload it is empty, and every rule
 * here treats "unknown previous page" as "not the parent" — the safe side.
 *
 * Pure: no React, no DOM at module load.
 */

const pathsByIdx = new Map()

/** The router's index for the current history entry, or null if unknown. */
export function readHistoryIdx(state) {
  const s = state === undefined
    ? (typeof window !== 'undefined' ? window.history?.state : null)
    : state
  const idx = Number(s?.idx)
  return Number.isInteger(idx) && idx >= 0 ? idx : null
}

/** Is there an entry behind this one that the app itself created? */
export function hasInAppHistory(state) {
  const idx = readHistoryIdx(state)
  return idx != null && idx > 0
}

/** Record which path lives at a history index. Called on every navigation. */
export function recordHistoryEntry(idx, pathname) {
  if (!Number.isInteger(idx) || idx < 0 || typeof pathname !== 'string') return
  pathsByIdx.set(idx, pathname)
}

/** The path one step behind `idx`, or null when it was never observed. */
export function previousPathFor(idx) {
  if (!Number.isInteger(idx) || idx <= 0) return null
  return pathsByIdx.get(idx - 1) ?? null
}

/** Test seam. */
export function resetNavHistory() {
  pathsByIdx.clear()
}

const samePath = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const strip = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p)
  return strip(a.split(/[?#]/)[0]) === strip(b.split(/[?#]/)[0])
}

/**
 * What a "‹ Back to <parent>" arrow should do.
 *
 * @param {{idx: number|null, previousPath: string|null, parent: string}} args
 * @returns {{type: 'pop'} | {type: 'replace', to: string}}
 */
export function upAction({ idx, previousPath, parent } = {}) {
  if (idx != null && idx > 0 && samePath(previousPath, parent)) return { type: 'pop' }
  return { type: 'replace', to: parent }
}

/**
 * What a plain "‹ Go back" arrow should do: step back when the app has
 * somewhere to step back to, otherwise land on a fallback instead of
 * leaving the app (a deep link, a notification, a refreshed tab).
 */
export function backAction({ idx, fallback } = {}) {
  if (idx != null && idx > 0) return { type: 'pop' }
  return { type: 'replace', to: fallback }
}

// ── Where "up" is, for a page with nothing behind it ────────────────────────
//
// A page opened from a notification, a shared link or a cold start has no
// in-app history, so the Android back button has nothing to step back to and
// used to close the app from, say, a note. The on-screen arrow already knew
// better: a note's arrow lands on Notes. The page's arrow is therefore
// the declaration — useGoUp / useGoBack publish their destination here while
// mounted, and the back button reads the same one. No second table of
// parents to drift from the arrows.
//
// A stack, not a slot: a page can mount two arrows (a header one and a
// step-back one), and the most recent still-mounted declaration wins.
const parentStack = []

/** Publish this page's "up" destination. Returns a disposer. */
export function declarePageParent(parent) {
  if (typeof parent !== 'string' || !parent) return () => {}
  const entry = { parent }
  parentStack.push(entry)
  return () => {
    const i = parentStack.indexOf(entry)
    if (i !== -1) parentStack.splice(i, 1)
  }
}

/** The mounted page's declared "up" destination, or null. */
export function declaredPageParent() {
  return parentStack.length ? parentStack[parentStack.length - 1].parent : null
}

/** Test seam. */
export function resetPageParents() {
  parentStack.length = 0
}

/** How long "Press back again to exit" stays armed. */
export const EXIT_CONFIRM_WINDOW_MS = 2000

/**
 * What the Android back button does once nothing on screen took the press.
 *
 *   pass          → the app has history; step back as usual.
 *   replace       → no history, but the page says where "up" is: go there.
 *   confirm-exit  → no history and nowhere up: first press only warns.
 *   exit          → second press inside the window: leave the app.
 *
 * An unknown index is `pass`: without the router's own count there is no
 * basis for overriding what the shell already does.
 *
 * @param {{idx: number|null, pathname: string, parent: string|null,
 *          now: number, lastExitPressAt: number|null, windowMs?: number}} args
 */
export function noHistoryBackAction({
  idx, pathname, parent = null, now, lastExitPressAt = null, windowMs = EXIT_CONFIRM_WINDOW_MS,
} = {}) {
  if (idx == null || idx > 0) return { type: 'pass' }
  if (parent && !samePath(parent, pathname)) return { type: 'replace', to: parent }
  const armed = Number.isFinite(lastExitPressAt) && Number.isFinite(now)
    && now - lastExitPressAt >= 0 && now - lastExitPressAt <= windowMs
  return armed ? { type: 'exit' } : { type: 'confirm-exit' }
}

/** Key under which a tab entry remembers that Home is directly behind it. */
export const TAB_FROM_HOME = 'tabFromHome'

/**
 * What tapping a bottom tab should do.
 *
 * @param {object} args
 * @param {string}   args.from         current pathname
 * @param {string}   args.to           the tapped tab's path
 * @param {string[]} args.tabPaths     every tab root, Home included
 * @param {string}   args.homePath     the Home tab's path
 * @param {boolean}  [args.fromHome]   the current entry's TAB_FROM_HOME flag
 * @param {number|null} [args.idx]
 * @param {string|null} [args.previousPath]
 * @returns {{type: 'none'|'push'|'replace'|'pop', state?: object}}
 */
export function tabNavAction({ from, to, tabPaths = [], homePath, fromHome = false, idx = null, previousPath = null } = {}) {
  if (samePath(from, to)) return { type: 'none' }
  const onTabRoot = tabPaths.some((p) => samePath(p, from))
  // From a page inside a tab (a note, a paper), a tab tap is an ordinary
  // navigation: the learner may well want back to return to that page.
  if (!onTabRoot) return { type: 'push' }

  const fromIsHome = samePath(from, homePath)
  const toIsHome = samePath(to, homePath)
  if (fromIsHome) return { type: 'push', state: { [TAB_FROM_HOME]: true } }
  if (toIsHome) {
    // Pop only when Home is KNOWN to be the entry behind this one. The flag
    // says it was when the tab was entered; the path log confirms it still is
    // (or is silent after a reload, in which case the flag alone is trusted
    // only if there is an entry to pop to).
    const behindIsHome = previousPath == null ? true : samePath(previousPath, homePath)
    if (fromHome && idx != null && idx > 0 && behindIsHome) return { type: 'pop' }
    return { type: 'replace' }
  }
  // Tab → tab: swap in place, carrying the "Home is behind me" flag along.
  return fromHome
    ? { type: 'replace', state: { [TAB_FROM_HOME]: true } }
    : { type: 'replace' }
}

// ── Scroll memory ───────────────────────────────────────────────────
//
// Keyed by the router's location key, so two visits to the same path keep
// separate positions. In memory: a reload starts every page at the top.

const scrollByKey = new Map()
const SCROLL_MEMORY_LIMIT = 60

export function rememberScroll(key, y) {
  if (!key || !Number.isFinite(y)) return
  scrollByKey.delete(key)
  scrollByKey.set(key, Math.max(0, Math.round(y)))
  if (scrollByKey.size > SCROLL_MEMORY_LIMIT) {
    scrollByKey.delete(scrollByKey.keys().next().value)
  }
}

export function recallScroll(key) {
  return scrollByKey.get(key) ?? 0
}

export function resetScrollMemory() {
  scrollByKey.clear()
}

/**
 * Where a navigation should leave the scroll position.
 * A new page (PUSH / REPLACE) starts at the top. Going back or forward (POP)
 * returns to where the learner was on that entry.
 */
export function scrollTargetFor({ navigationType, key } = {}) {
  if (navigationType !== 'POP') return 0
  return recallScroll(key)
}

// ── Asking before the browser's own back or forward ─────────────────────────
//
// A page with unsaved typing can ask before a link is followed, but the
// browser's back button changes the URL first and tells the page afterwards,
// and <BrowserRouter> has no useBlocker. So one listener, installed before the
// router's (main.jsx), sees the event first. While a guard is set it keeps the
// event from the router, returns the URL to the page still on screen, and asks
// the guard. Nothing unmounts, so nothing typed is lost.

let popGuard = null

/**
 * @param {(retry: () => void) => void} onBlocked called once per blocked press;
 *   `retry` goes where the press was going, without asking again.
 * @param {number|null} [idx] the history index of the page being guarded.
 * @returns {() => void} disposer
 */
export function setPopGuard(onBlocked, idx = readHistoryIdx()) {
  const entry = { onBlocked, idx, returning: false }
  popGuard = typeof onBlocked === 'function' && Number.isInteger(idx) ? entry : null
  return () => { if (popGuard === entry) popGuard = null }
}

/** Install the listener. Call once, before the router mounts. */
export function installPopGuard(win = typeof window !== 'undefined' ? window : null) {
  if (!win || typeof win.addEventListener !== 'function') return () => {}
  const onPop = (event) => {
    const guard = popGuard
    if (!guard) return
    const to = readHistoryIdx(event.state ?? win.history?.state ?? null)
    // An entry the router did not write: let it through rather than guess.
    if (to == null) return
    event.stopImmediatePropagation()
    if (to === guard.idx) { guard.returning = false; return }
    const delta = to - guard.idx
    const alreadyAsked = guard.returning
    guard.returning = true
    win.history.go(-delta)
    if (alreadyAsked) return
    guard.onBlocked(() => {
      if (popGuard === guard) popGuard = null
      win.history.go(delta)
    })
  }
  win.addEventListener('popstate', onPop)
  return () => win.removeEventListener('popstate', onPop)
}
