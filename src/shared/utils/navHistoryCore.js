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
 *   3. LEARNER PAGES ({@link backTo}, through `useBackTo`). When the page
 *      behind is one a child browses (Home, a subject, My progress…), go back
 *      to it and say its name, so the button on the page and the phone's own
 *      Back button go to the same place. Anything else behind (a quiz run, a
 *      result, sign-in, another note) is never returned to: the page's
 *      fallback takes its place, as in rule 2.
 *
 * "In-app history" is read from the router's own `history.state.idx`, which
 * React Router writes on every entry it creates and preserves on replace.
 * `location.key !== 'default'` is NOT used: a redirect replaces the first
 * entry and changes its key while there is still nothing behind it.
 *
 * The path log is in memory, and each history entry also carries the path
 * behind it (`history.state.behind`), so a reload does not lose it. Every rule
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

/**
 * The path behind the entry on screen, as written on the entry itself. `of`
 * says which entry it was written for: a page that pushes a copy of its own
 * state (PaperReaderOverlay) must not pass the note on.
 */
function storedBehind(idx) {
  const state = typeof window !== 'undefined' ? window.history?.state : null
  const behind = state?.idx === idx ? state.behind : null
  return behind?.of === idx && typeof behind.path === 'string' ? behind.path : null
}

/**
 * Record which path (query included) lives at a history index. Called on every
 * navigation.
 */
export function recordHistoryEntry(idx, path) {
  if (!Number.isInteger(idx) || idx < 0 || typeof path !== 'string') return
  pathsByIdx.set(idx, path)
  // A guard protects the page on screen, whatever entry that page is now on.
  popGuards.forEach((guard) => { guard.idx = idx })
  if (idx === 0) return
  const stored = storedBehind(idx)
  const behind = pathsByIdx.get(idx - 1)
  if (!behind) { if (stored) pathsByIdx.set(idx - 1, stored); return }
  if (behind === stored) return
  try {
    const state = typeof window !== 'undefined' ? window.history?.state : null
    // The router's own fields are kept; it ignores ones it does not know.
    if (state?.idx === idx) window.history.replaceState({ ...state, behind: { of: idx, path: behind } }, '')
  } catch { /* history blocked: the in-memory log still answers */ }
}

/** The path one step behind `idx`, or null when it was never observed. */
export function previousPathFor(idx) {
  if (!Number.isInteger(idx) || idx <= 0) return null
  return pathsByIdx.get(idx - 1) ?? storedBehind(idx)
}

/** Test seam. */
export function resetNavHistory() {
  pathsByIdx.clear()
}

const pathOnly = (p) => {
  const path = String(p).split(/[?#]/)[0]
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}
const samePath = (a, b) => typeof a === 'string' && typeof b === 'string' && pathOnly(a) === pathOnly(b)
const queryOf = (p) => (String(p).split('#')[0].split('?')[1] ?? '')
/** The same page AND the same query: /study-topic is not /study-topic?topic=x. */
const samePage = (a, b) => samePath(a, b) && queryOf(a) === queryOf(b)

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

// ── Back to the page the learner really came from ───────────────────────────
//
// The pages a "Back to …" button may return to, and what each is called on
// the button. A page that is not here (a quiz run, a result, checkout, sign-in)
// is never returned to. Names match the page's own title, and the button's
// words are "Back to " + the name.
const BACK_PAGES = [
  [/^\/$/, 'Home'],
  [/^\/pricing$/, 'Pricing'],
  [/^\/(blog|blog\/[^/]+)$/, 'the blog'],
  [/^\/(dashboard|dashboard-preview)$/, 'Home'],
  [/^\/papers$/, 'Papers'],
  [/^\/papers\/leaderboard$/, 'the leaderboard'],
  [/^\/papers\/[^/]+(\/(?!quiz$|practice$)[^/]+)?$/, 'the paper'],
  [/^\/my-papers$/, 'My attempts'],
  [/^\/topics$/, 'Quiz by topic'],
  [/^\/timetable$/, 'Exam timetable'],
  [/^\/notes$/, 'Notes'],
  [/^\/notes\/(?!reader-preview$)[^/]+$/, 'the note'],
  [/^\/games$/, 'Games'],
  [/^\/games\/know-zambia$/, 'Know Zambia'],
  [/^\/games\/stickers$/, 'Sticker Collection'],
  [/^\/games\/daily$/, 'Today’s Challenge'],
  [/^\/games\/bee$/, 'Spelling Bee'],
  [/^\/games\/leaderboard$/, 'the leaderboard'],
  [/^\/progress$/, 'My progress'],
  [/^\/study-plan$/, 'Study Plan'],
  [/^\/study-timetable$/, 'My timetable'],
  [/^\/study-topic$/, (query) => (new URLSearchParams(query).get('topic') ? 'the topic' : 'topics')],
  [/^\/focus$/, 'Focus room'],
  [/^\/(take-quiz|quizzes)$/, 'Take a quiz'],
  [/^\/quizzes\/all$/, 'All quizzes'],
  [/^\/daily\/leaderboard$/, 'the leaderboard'],
  [/^\/subjects\/([^/]+)$/, (_query, match, subjectName) => subjectName?.(match[1]) || 'the subject'],
  [/^\/school-calendar$/, 'School Calendar'],
  [/^\/notifications$/, 'Alerts'],
  [/^\/profile$/, 'My Profile'],
  [/^\/settings$/, 'Settings'],
  [/^\/offline$/, 'Downloads'],
  [/^\/my-subscription$/, 'My subscription'],
  [/^\/zedphonics(\/teacher)?$/, 'Zedphonics'],
]

/**
 * What a page is called on a "Back to …" button, or null when it is not a page
 * to go back to.
 *
 * @param {string|null} path  path, query allowed
 * @param {(id: string) => string|null|undefined} [subjectName] a subject id's name
 */
export function backPageName(path, subjectName) {
  if (typeof path !== 'string') return null
  const bare = pathOnly(path)
  for (const [pattern, name] of BACK_PAGES) {
    const match = bare.match(pattern)
    if (match) return typeof name === 'function' ? name(queryOf(path), match, subjectName) : name
  }
  return null
}

/**
 * Where a learner page's back button goes and what it says, decided together
 * so the words are always true.
 *
 * Pops when the page behind is one of BACK_PAGES or is the fallback itself.
 * It does not pop to a page of the same name as this one: note → next note
 * would say "Back to the note" on a note.
 *
 * @returns {{type: 'pop', label: string} | {type: 'replace', to: string, label: string}}
 */
export function backTo({ idx, previousPath, currentPath, fallback, subjectName } = {}) {
  const label = (path) => {
    const name = backPageName(path, subjectName)
    return name ? `Back to ${name}` : 'Back'
  }
  if (idx != null && idx > 0 && previousPath) {
    const name = backPageName(previousPath, subjectName)
    const known = name && name !== backPageName(currentPath, subjectName)
    if (known || samePage(previousPath, fallback)) return { type: 'pop', label: label(previousPath) }
  }
  return { type: 'replace', to: fallback, label: label(fallback) }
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
 * @param {{idx: number|null, pathname: string (query allowed), parent: string|null,
 *          now: number, lastExitPressAt: number|null, windowMs?: number}} args
 */
export function noHistoryBackAction({
  idx, pathname, parent = null, now, lastExitPressAt = null, windowMs = EXIT_CONFIRM_WINDOW_MS,
} = {}) {
  if (idx == null || idx > 0) return { type: 'pass' }
  // /study-topic is "up" from /study-topic?topic=x: same path, another page.
  if (parent && !samePage(parent, pathname)) return { type: 'replace', to: parent }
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
// router's (App.jsx), sees the event first. While a guard is set it keeps the
// event from the router, returns the URL to the page still on screen, and then
// asks the guard. Nothing unmounts, so nothing typed is lost, and no extra
// history entry is ever added.
//
// Guards stack: a pop-up over a page with its own guard is asked first.
//
// By itself it cannot help on the very first page of a visit: there the browser
// leaves the site without telling the page (that is what `beforeunload` is
// for). A pop-up gets an entry of its own there, see holdPopupEntry.

const popGuards = []
/**
 * The press being undone: whose it was, where home is, where it was going, the
 * entry last seen (`at`) and the step home still on its way (`step`). One step
 * home at a time: Back pressed twice quickly would otherwise send two, and two
 * overshoot each other.
 */
let undoing = null
/** The app itself is stepping back; that pop is not a press to ask about. */
let passNext = false

const dropGuard = (guard) => {
  const i = popGuards.indexOf(guard)
  if (i !== -1) popGuards.splice(i, 1)
}

/**
 * @param {(retry: () => void) => void} onBlocked called once per blocked press,
 *   after the URL is back on this page; `retry` goes where the press was going,
 *   without asking this guard again.
 * @param {number|null} [idx] the history index of the page being guarded.
 * @returns {() => void} disposer
 */
export function setPopGuard(onBlocked, idx = readHistoryIdx()) {
  if (typeof onBlocked !== 'function' || !Number.isInteger(idx)) return () => {}
  const guard = { onBlocked, idx }
  popGuards.push(guard)
  return () => dropGuard(guard)
}

/** Is something on the page asking to be asked first (words not saved)? */
export const hasPopGuard = () => popGuards.length > 0

/** Call right before the app's own `navigate(-1)`, so no guard asks about it. */
export function allowNextPop() { if (popGuards.length > 0) passNext = true }

let lastStep = { entry: null, at: -Infinity }
/**
 * The app's own one step back. A second tap on the same page is dropped: the
 * browser takes a moment to move, and two taps would go back two pages. "The
 * same page" is the history entry (the router's `key`), not its place in the
 * list: a page opened a moment later in the same place is a new one.
 */
export function stepBack(navigate, now = Date.now()) {
  const state = typeof window !== 'undefined' ? window.history?.state : null
  const entry = state?.key ?? readHistoryIdx()
  if (entry === lastStep.entry && now - lastStep.at < 800) return
  lastStep = { entry, at: now }
  allowNextPop()
  navigate(-1)
}

// ── A pop-up on the first page of a visit ───────────────────────────────────
//
// A page opened from a link has nothing behind it, so Back with a pop-up open
// would leave the site. One extra entry for the same address, marked `popup`,
// gives Back something to press; it is taken away again when the pop-up closes.
// The router is never told about either step: it is the same page.

let popups = 0
let popupTimer = null
let droppingPopup = false
let listeners = 0

// The page's own guard ("Leave this quiz?") stands where the page is, and that
// moves up one with the extra entry and back down without it.
const moveGuards = (from, to) => popGuards.forEach((guard) => { if (guard.idx === from) guard.idx = to })

const onPopupEntry = (state) => state?.popup === true && readHistoryIdx(state) === 1

function pushPopupEntry(win) {
  const state = win.history?.state
  if (readHistoryIdx(state ?? null) !== 0) return
  win.history.pushState({ ...state, idx: 1, popup: true }, '')
  moveGuards(0, 1)
  pathsByIdx.set(1, pathsByIdx.get(0) ?? `${win.location.pathname}${win.location.search}`)
}

/** Call when a pop-up opens on the website. Returns what to call when it closes. */
export function holdPopupEntry(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return () => {}
  popups += 1
  clearTimeout(popupTimer)
  if (!droppingPopup) pushPopupEntry(win)
  let held = true
  return () => {
    if (!held) return
    held = false
    popups -= 1
    if (popups > 0) return
    // A moment later, so a link followed in the same tap, or a second pop-up,
    // comes first. After a link the entry is no longer on top, and stays.
    popupTimer = setTimeout(() => {
      if (popups > 0 || !onPopupEntry(win.history?.state)) return
      droppingPopup = listeners > 0
      win.history.go(-1)
    }, 0)
  }
}

/** Install the listener. Call once, before the router mounts. */
export function installPopGuard(win = typeof window !== 'undefined' ? window : null) {
  if (!win || typeof win.addEventListener !== 'function') return () => {}
  let late = null
  const stepHome = (from) => {
    undoing.at = from
    undoing.step = undoing.home - from
    clearTimeout(late)
    // The browser may drop our step for the learner's next press. Ask again.
    late = setTimeout(() => {
      const now = undoing && readHistoryIdx(win.history?.state ?? null)
      if (now == null) { undoing = null; return }
      if (now === undoing.home) finish()
      else if (undoing.tries++ < 3) stepHome(now)
      else undoing = null
    }, 600)
    win.history.go(undoing.step)
  }
  const finish = () => {
    clearTimeout(late)
    const { guard, delta } = undoing
    undoing = null
    const retry = () => { dropGuard(guard); win.history.go(delta) }
    if (popGuards.includes(guard)) guard.onBlocked(retry)
    else retry() // what it protected closed by itself meanwhile
  }
  const onPop = (event) => {
    const to = readHistoryIdx(event.state ?? win.history?.state ?? null)
    if (droppingPopup) {
      droppingPopup = false
      event.stopImmediatePropagation()
      moveGuards(1, 0)
      if (popups > 0) pushPopupEntry(win) // another one opened meanwhile
      return
    }
    // An entry left behind by a pop-up whose link was followed: step over it.
    const leftover = popups === 0 && onPopupEntry(event.state)
    const stepOver = () => { event.stopImmediatePropagation(); win.history.go(-1) }
    if (undoing) {
      // An entry the router did not write: let it through rather than guess.
      if (to == null) { clearTimeout(late); undoing = null; return }
      event.stopImmediatePropagation()
      const ours = to - undoing.at === undoing.step
      undoing.at = to
      if (!ours) return // pressed again; our step home is still to land
      if (to === undoing.home) finish()
      else stepHome(to)
      return
    }
    if (passNext) {
      if (leftover) { stepOver(); return }
      passNext = false
      return
    }
    const guard = popGuards[popGuards.length - 1]
    if (!guard || to == null || to === guard.idx) {
      if (leftover) stepOver()
      return
    }
    event.stopImmediatePropagation()
    undoing = { guard, home: guard.idx, delta: to - guard.idx, tries: 0 }
    stepHome(to)
  }
  win.addEventListener('popstate', onPop)
  listeners += 1
  return () => { listeners -= 1; win.removeEventListener('popstate', onPop) }
}

/** Test seam. */
export function resetPopGuards() {
  popGuards.length = 0
  undoing = null
  passNext = false
  lastStep = { entry: null, at: -Infinity }
  clearTimeout(popupTimer)
  popups = 0
  droppingPopup = false
}
