/**
 * Pure rules for the floating WhatsApp help button
 * (shared/components/WhatsAppHelpButton). No React, no DOM, no Firebase, so
 * it tests under plain `node` (whatsAppHelpCore.test.js →
 * npm run test:whatsapp-help).
 *
 * The floating button is not mounted anywhere since 2026-12-21 (owner
 * decision); Help & Support still uses whatsAppHelpUrl and SUPPORT_GREETING.
 *
 * Two parts with different rules:
 *   • The BUTTON is on every page (bar /admin) and never goes away on its own.
 *   • The NUDGE is a small "Any questions?" bubble beside it. It is the part
 *     that could be annoying, so every limit on it lives here: once a session
 *     at most, at most once a day, a long quiet spell after the person closes
 *     it or opens a chat, never mid-quiz, and never over another pop-up.
 */

/**
 * The support line every other "WhatsApp us" link on the site already uses
 * (Help & support, Marketing contact, Terms, Privacy, payment status).
 * Not the payments number in engines/payment-engine/subscriptionConfig.js,
 * which is the mobile-money confirmation line.
 */
export const SUPPORT_WHATSAPP_NUMBER = '260977740465'

/**
 * The number Bonga answers: ready answers at any hour for parents and
 * teachers, and P for a person (owner, 2026-12-27). Learners are only sent
 * back to the site by it, so nothing a learner opens may link here, and
 * neither may child safety, parent approval, account deletion or payment
 * trouble: those keep SUPPORT_WHATSAPP_NUMBER, which a person reads.
 */
export const HELPER_WHATSAPP_NUMBER = '260973384005'

/** Typed into the chat for them; they can change it before sending. */
export const SUPPORT_GREETING = 'Hi ZedExams, I have a question: '

export const WHATSAPP_HELP_STORAGE_KEY = 'zedexams:whatsapp-help'
export const WHATSAPP_HELP_SESSION_KEY = 'zedexams:whatsapp-help:nudged'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Time on the site, this visit, before the first nudge can appear. */
export const NUDGE_DELAY_MS = 60 * 1000
/** How often to look again when the moment was wrong (a quiz, a pop-up). */
export const NUDGE_RETRY_MS = 20 * 1000
/** How long the bubble stays before it slides away by itself. */
export const NUDGE_VISIBLE_MS = 8 * 1000
/** Shortest gap between two nudges on one device. */
export const NUDGE_MIN_GAP_MS = DAY
/** After the person closes the bubble with ×. */
export const NUDGE_QUIET_AFTER_DISMISS_MS = 7 * DAY
/** After the person opened a WhatsApp chat from the button or the bubble. */
export const NUDGE_QUIET_AFTER_CHAT_MS = 30 * DAY

/** The wa.me link that opens a chat with the support number. */
export function whatsAppHelpUrl(text = SUPPORT_GREETING, number = SUPPORT_WHATSAPP_NUMBER) {
  const digits = String(number ?? '').replace(/\D/g, '')
  const message = String(text ?? '')
  return message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`
}

/**
 * Sign-in and sign-up screens. The button sat over the Sign In button on a
 * phone, so it is not shown on any of them (2026-12-20).
 */
const AUTH_PATHS = ['/login', '/register', '/auth/action', '/verify-email']

/**
 * Pages with no button at all. Admin is the support team's own side of the
 * site, and its pages are dense with controls in that corner. The sign-in
 * and sign-up screens are short forms whose main button sits in that corner
 * on a phone.
 */
export function isButtonHiddenOn(pathname = '') {
  const path = String(pathname || '').replace(/\/+$/, '') || '/'
  if (path === '/admin' || path.startsWith('/admin/')) return true
  return AUTH_PATHS.some((p) => path === p || path.startsWith(`${p}/`))
}

/**
 * Which corner the button sits in. The right, except on a phone on the two
 * games LIST pages: every row there ends in its own "Play" button on the
 * right edge, and the floating button sat on top of whichever one was
 * behind it (seen on the live site, 2026-12-20). It still shows on those
 * pages, a visitor's way to ask a question, just in the other corner.
 *
 * Only the lists. A game being PLAYED keeps the right corner: the quiz
 * games put "Next question" bottom-left, which is the worse thing to cover.
 * And only on a phone: on a wide screen the right corner is empty margin
 * and the left one holds the side menu.
 */
const LEFT_ON_PHONE_PATHS = ['/games', '/games/know-zambia']

export function buttonSideOn(pathname = '', { small = false } = {}) {
  if (small !== true) return 'right'
  const path = String(pathname || '').replace(/\/+$/, '') || '/'
  return LEFT_ON_PHONE_PATHS.includes(path) ? 'left' : 'right'
}

/**
 * Who gets the floating button: signed-out visitors only (2026-12-13).
 *
 * Learners do not get it, and teachers reach WhatsApp from Help & Support
 * instead, so anyone signed in (learner, teacher, admin, an old parent
 * account) sees no floating button. Until auth has settled the answer is
 * "not yet", so a signed-in user never sees the button flash in and out.
 */
export function showFloatingButtonFor({ authReady = false, signedIn = false } = {}) {
  return authReady === true && signedIn !== true
}

/**
 * Pages where a learner is answering questions. The button stays; only the
 * nudge waits, so nothing slides in while they are thinking.
 */
const FOCUS_PATTERNS = [
  /^\/quiz\/[^/]+/,
  /^\/daily\/?$/,
  /^\/exam\//,
  /^\/papers\/[^/]+\/(quiz|practice)(\/|$)/,
  /^\/games\/(play|duel|daily)(\/|$)/,
]

export function isFocusPath(pathname = '') {
  const path = String(pathname || '')
  return FOCUS_PATTERNS.some((re) => re.test(path))
}

/** localStorage text → { lastShownAt, dismissedAt, chattedAt } (ms or null). */
export function parseHelpState(raw) {
  const empty = { lastShownAt: null, dismissedAt: null, chattedAt: null }
  if (!raw) return empty
  let obj
  try {
    obj = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return empty
  }
  if (!obj || typeof obj !== 'object') return empty
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    lastShownAt: num(obj.lastShownAt),
    dismissedAt: num(obj.dismissedAt),
    chattedAt: num(obj.chattedAt),
  }
}

function within(now, at, span) {
  return at != null && now - at >= 0 && now - at < span
}

/**
 * Whether the nudge may slide out right now. Every condition must hold; the
 * caller asks again later if any fails.
 */
export function shouldNudge({
  now,
  state,
  nudgedThisSession = false,
  pathname = '',
  consentAnswered = false,
  otherPopupOpen = false,
  typing = false,
} = {}) {
  if (!Number.isFinite(now)) return false
  if (nudgedThisSession) return false
  if (!consentAnswered) return false
  if (otherPopupOpen || typing) return false
  if (isButtonHiddenOn(pathname) || isFocusPath(pathname)) return false
  const s = parseHelpState(state)
  if (within(now, s.chattedAt, NUDGE_QUIET_AFTER_CHAT_MS)) return false
  if (within(now, s.dismissedAt, NUDGE_QUIET_AFTER_DISMISS_MS)) return false
  if (within(now, s.lastShownAt, NUDGE_MIN_GAP_MS)) return false
  return true
}

/**
 * How far above the bottom edge the button sits, given the fixed things the
 * page has in that corner (rects as getBoundingClientRect gives them).
 *
 * Only bottom-anchored, partial-height things count: a bottom tab bar, a
 * quiz's Next/Submit bar, a back-to-top button, the cookie banner. A rect
 * taller than half the screen is a sidebar, a full-screen layout or a modal's
 * backdrop — lifting above those would throw the button off the screen.
 */
export function liftAbove(obstacles = [], { viewportHeight, base = 16, gap = 12 } = {}) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return base
  let bottom = base
  for (const r of obstacles) {
    if (!r) continue
    const top = Number(r.top)
    const height = Number(r.height)
    if (!Number.isFinite(top) || !Number.isFinite(height) || height <= 0) continue
    if (height > viewportHeight * 0.5) continue
    if (top < viewportHeight * 0.4) continue
    if (top >= viewportHeight) continue
    bottom = Math.max(bottom, Math.round(viewportHeight - top + gap))
  }
  return bottom
}
