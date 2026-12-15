/**
 * Pages that always paint LIGHT, whatever the device or the saved theme says.
 *
 * The sign-in / sign-up screens are drawn with fixed brand colours (navy
 * headings, cream panels, `bg-white` cards). On a phone in dark mode the
 * reading theme follows the OS to Midnight, the app-wide remap turned the
 * `bg-white` card dark, and the fixed navy headings stayed navy — so
 * "Create account", "Learner" and "Teacher" were dark ink on a dark card
 * (1.15:1). The owner's call (2026-12-15): these screens stay light.
 *
 * Pinning the THEME rather than recolouring the page means every rule keyed
 * on a dark theme simply does not apply here — the reading palette is set to
 * a light one, `html.dark` comes off, and the workspace `data-theme` is kept
 * off Night while the pin is on (teacherThemeStore reads `isLightPinned`).
 * `color-scheme: only light` (index.css, `html.light-pinned`) also opts the
 * page out of the browser's own automatic darkening (Chrome's "darken
 * websites"), which would otherwise invert the light page again.
 *
 * The same list is mirrored in public/boot.js so the first paint is already
 * light; test:light-pinned-routes fails if the two drift.
 */
export const LIGHT_PINNED_PATHS = Object.freeze([
  '/login',
  '/register',
  '/auth/action',
  '/verify-email',
])

/** Whether `pathname` is one of the always-light pages (trailing slash allowed). */
export function isLightPinnedPath(pathname) {
  if (typeof pathname !== 'string') return false
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return LIGHT_PINNED_PATHS.includes(path)
}

let pinned = false

/** Set by the route-aware applicator in App.jsx on every navigation. */
export function setLightPinned(on) {
  pinned = Boolean(on)
}

export function isLightPinned() {
  return pinned
}
