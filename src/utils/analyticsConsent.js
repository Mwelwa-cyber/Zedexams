/**
 * analyticsConsent — single source of truth for whether we're allowed
 * to send product-analytics events (audit D2).
 *
 * Decision is persisted in localStorage under one key. Three states:
 *   - 'accepted'  — full opt-in; PostHog initialises and identifies
 *   - 'declined'  — explicit opt-out; PostHog never loads
 *   - null        — no decision yet; default to "no analytics" so a
 *                   visitor who closes the banner without choosing
 *                   doesn't leak events
 *
 * The banner UI (CookieConsentBanner) calls setConsent() with the
 * user's choice; the analytics bootstrap (utils/analytics.js) reads
 * getConsent() before initialising.
 *
 * onConsentChange() hears an answer given in this tab and in any other tab
 * of this browser, so nobody is asked twice and the analytics bootstrap
 * can flip on/off when the decision changes later.
 */

const STORAGE_KEY = 'zedexams:analytics-consent'
const CHANGE_EVENT = 'zedexams:consent'

export const CONSENT_ACCEPTED = 'accepted'
export const CONSENT_DECLINED = 'declined'

export function getConsent() {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === CONSENT_ACCEPTED || raw === CONSENT_DECLINED) return raw
    return null
  } catch {
    return null
  }
}

export function setConsent(value) {
  if (value !== CONSENT_ACCEPTED && value !== CONSENT_DECLINED) return
  try {
    localStorage.setItem(STORAGE_KEY, value)
  } catch { /* private mode — decision is session-scoped */ }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { value } }))
  }
}

export function clearConsent() {
  try { localStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { value: null } }))
  }
}

export function onConsentChange(handler) {
  if (typeof window === 'undefined') return () => {}
  function wrapped(e) { handler(e?.detail?.value ?? null) }
  // The browser sends 'storage' to the OTHER open tabs only.
  function otherTab(e) { if (e.key === STORAGE_KEY) handler(getConsent()) }
  window.addEventListener(CHANGE_EVENT, wrapped)
  window.addEventListener('storage', otherTab)
  return () => {
    window.removeEventListener(CHANGE_EVENT, wrapped)
    window.removeEventListener('storage', otherTab)
  }
}

export function isAnalyticsAllowed() {
  return getConsent() === CONSENT_ACCEPTED
}
