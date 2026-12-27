/**
 * When to load the helper behind "Sign in with Google" pop-ups.
 *
 * On a mobile browser the Firebase Auth SDK loads it at start-up: Google's
 * `apis.google.com` script, then a hidden `/__/auth/iframe` page. It does that
 * so the first press on a Google button can open the pop-up straight away (a
 * phone blocks a pop-up that opens too long after the press). But it WAITS for
 * both downloads before it looks at the stored session, so everyone already
 * signed in sat behind them on every open, on the connection least able to
 * fetch them, for a button they were not going to press.
 *
 * So: a device with a session skips it at start-up (`deferPopupHelper`), and
 * every screen that can open a pop-up loads it when the screen opens
 * (`warmPopupHelper`), which leaves the button as quick as it was.
 *
 * Both touch SDK internals, so both check for what they need and do nothing
 * when it is missing: the SDK then behaves as it always has. The pop-up calls
 * load the helper themselves if nothing else has.
 */

/**
 * Call in the same tick as `getAuth()`.
 *
 * @param {object} auth
 * @returns {boolean} whether the start-up load was switched off.
 */
export function deferPopupHelper(auth) {
  const resolver = auth?._popupRedirectResolver
  if (!resolver || !('_shouldInitProactively' in resolver)) return false
  try {
    // An own property, over the class's getter, on this one instance.
    Object.defineProperty(resolver, '_shouldInitProactively', { value: false, configurable: true })
    return true
  } catch {
    return false
  }
}

/**
 * Load the helper in the background. Safe to call again: the SDK keeps one
 * load per Auth instance and forgets a failed one.
 *
 * @param {object} auth
 */
export function warmPopupHelper(auth) {
  const resolver = auth?._popupRedirectResolver
  if (typeof resolver?._initialize !== 'function') return
  try {
    Promise.resolve(resolver._initialize(auth)).catch(() => { /* the press tries again */ })
  } catch { /* the press tries again */ }
}
