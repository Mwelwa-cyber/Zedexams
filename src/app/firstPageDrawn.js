/**
 * When the Android app's opening screen may lift: once the first real page is
 * on the screen under it. Before this it lifted a fixed 2.6 seconds in, which
 * hid the loaders by accident; now it leaves as early as it can, so it has to
 * look.
 *
 * A page is drawn when #main has something in it and nothing in it says
 * `aria-busy="true"`, which every loader and waiting page of ours does. A page
 * still waiting for the internet is shown as it is after WAIT_FOR_CONTENT_MS,
 * and nothing holds the opening screen past WAIT_AT_MOST_MS.
 */
export const WAIT_FOR_CONTENT_MS = 600
export const WAIT_AT_MOST_MS = 4000
export const STEADY_MS = 100

/** The app is still putting the screen together: no page of its own yet. */
const LOADER = '.zx-topline--fixed, .zed-boot-loader, .zsr[aria-busy="true"], [data-testid="teacher-shell-loading"]'

/** @returns {'none'|'waiting'|'drawn'} what is on the screen under the opening one */
export function pageState(main) {
  if (!main || main.querySelector(LOADER) || !main.textContent.trim()) return 'none'
  return main.querySelector('[aria-busy="true"]') ? 'waiting' : 'drawn'
}

/**
 * Calls `lift` once, when the page has been drawn for STEADY_MS: a menu is there
 * a moment before the page inside it. `moving()` says the app is about to go to another page.
 * Returns a function that stops the watching.
 */
export function whenFirstPageDrawn({ main, moving, lift, now = () => performance.now(), frame = requestAnimationFrame, cancel = cancelAnimationFrame }) {
  const started = now()
  let pageSince = null
  let drawnSince = null
  let id = frame(function look() {
    const spent = now() - started
    const state = moving() ? 'none' : pageState(main())
    if (state === 'none') pageSince = null
    else pageSince ??= now()
    if (state !== 'drawn') drawnSince = null
    else drawnSince ??= now()
    const steady = drawnSince !== null && now() - drawnSince >= STEADY_MS
    const longEnough = pageSince !== null && now() - pageSince >= WAIT_FOR_CONTENT_MS
    if (steady || longEnough || spent >= WAIT_AT_MOST_MS) { lift(); return }
    id = frame(look)
  })
  return () => cancel(id)
}
