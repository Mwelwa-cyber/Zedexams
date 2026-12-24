/**
 * What the build's own browser leaves behind in a page, and must not be saved.
 *
 * The app starts reCAPTCHA (App Check) in that browser, which adds its script,
 * its frame, its corner badge and a hidden text box. Saved into the page they
 * loaded about 800 KB from Google on every visitor's phone, twice, before the
 * app had asked for it.
 *
 * Tested under plain node with jsdom (test:prerender-cleanup).
 */

/** Hosts the build's browser never needs: they only leave their own mark. */
export const BLOCKED_WHILE_SAVING = /^https:\/\/(?:www\.google\.com|www\.recaptcha\.net|www\.gstatic\.com)\/recaptcha\/|^https:\/\/(?:[\w.-]+\.)?(?:posthog\.com|sentry\.io|googletagmanager\.com|google-analytics\.com)\//

/**
 * Live data, which the build may not read. Refusing it at once lets a page fall
 * back to what the app itself carries (the games on /games). On the pages below
 * it is left unanswered instead, because a refusal is put into words there
 * ("we could not check"), and those words are not for saving.
 */
export const LIVE_DATA = /^https:\/\/firestore\.googleapis\.com\//
export const WAITS_FOR_LIVE_DATA = ['/status', '/papers']

/**
 * Set before any page starts: a visitor who has answered the cookie question
 * and closed the welcome cards. Otherwise each saved page showed both, on top
 * of the page, before the app could tell whether this visitor had answered.
 */
export const ANSWERED_ON_THIS_BROWSER = {
  'zedexams:analytics-consent': 'declined',
  'zedexams:games-onboarded': 'true',
}

/** Runs in the page (puppeteer serialises it): nothing from outside its body. */
export function cleanSavedPage() {
  const drop = (selector) => document.querySelectorAll(selector).forEach((el) => el.remove())
  drop('script[src*="recaptcha/"], iframe[src*="recaptcha/"], iframe[title="reCAPTCHA"]')
  document.querySelectorAll('.grecaptcha-badge, textarea.g-recaptcha-response, textarea[name="g-recaptcha-response"]').forEach((el) => {
    // Google wraps each one in boxes of its own: take the outermost, which
    // sits directly in <body>, unless that is the app itself.
    let box = el
    while (box.parentElement && box.parentElement !== document.body) box = box.parentElement
    ;(box.id === 'root' ? el : box).remove()
  })
  // "Showing your saved copy": true in the build's browser, not on a phone.
  drop('.lhx-saved-note')
  // The app page states the size of our own share picture. A page with another
  // picture (a blog cover) keeps the address only.
  const meta = (key) => [...document.head.querySelectorAll(`meta[property="${key}"]`)]
  const pictures = meta('og:image')
  const own = (el) => /\/images\/share\//.test(el?.getAttribute('content') || '')
  if (pictures.length && !own(pictures[pictures.length - 1])) {
    for (const key of ['og:image:width', 'og:image:height', 'og:image:type', 'og:image:alt']) meta(key).forEach((el) => el.remove())
  }
}

/** Does a saved page still load reCAPTCHA by itself? */
export function loadsRecaptcha(html) {
  return /<(?:script|iframe|link)\b[^>]*\b(?:src|href)=["'][^"']*recaptcha\//i.test(html)
}
