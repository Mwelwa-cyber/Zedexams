/**
 * Plain-node tests for the WhatsApp help button's pure rules.
 * Run: npm run test:whatsapp-help
 */
import assert from 'node:assert/strict'
import {
  HELPER_WHATSAPP_NUMBER,
  showFloatingButtonFor,
  NUDGE_MIN_GAP_MS,
  NUDGE_QUIET_AFTER_CHAT_MS,
  NUDGE_QUIET_AFTER_DISMISS_MS,
  SUPPORT_GREETING,
  SUPPORT_WHATSAPP_NUMBER,
  buttonSideOn,
  isButtonHiddenOn,
  isFocusPath,
  liftAbove,
  parseHelpState,
  shouldNudge,
  whatsAppHelpUrl,
} from './whatsAppHelpCore.js'

const NOW = Date.UTC(2026, 0, 15, 9, 0, 0)
const DAY = 24 * 60 * 60 * 1000

// ── link ──────────────────────────────────────────────────────────────
assert.equal(SUPPORT_WHATSAPP_NUMBER, '260977740465')
assert.equal(HELPER_WHATSAPP_NUMBER, '260973384005')
assert.equal(
  whatsAppHelpUrl(),
  `https://wa.me/260977740465?text=${encodeURIComponent(SUPPORT_GREETING)}`,
)
assert.equal(whatsAppHelpUrl(''), 'https://wa.me/260977740465')
assert.equal(whatsAppHelpUrl('a b&c', '+260 97 1'), 'https://wa.me/260971?text=a%20b%26c')

// ── where the button shows ────────────────────────────────────────────
assert.equal(isButtonHiddenOn('/'), false)
assert.equal(isButtonHiddenOn('/quiz/abc'), false, 'always there, quizzes included')
assert.equal(isButtonHiddenOn('/admin'), true)
assert.equal(isButtonHiddenOn('/admin/users'), true)
assert.equal(isButtonHiddenOn('/administrator'), false)
for (const p of ['/login', '/login/', '/register', '/auth/action', '/verify-email']) {
  assert.equal(isButtonHiddenOn(p), true, `no button on sign-in/sign-up: ${p}`)
}
assert.equal(isButtonHiddenOn('/loginhelp'), false)
assert.equal(isButtonHiddenOn('/pricing'), false)

// ── which corner ──────────────────────────────────────────────────────
// On a phone the games lists end every row in a Play button on the right
// edge, and the button sat on top of one of them. It moves; it is not hidden.
for (const p of ['/games', '/games/', '/games/know-zambia']) {
  assert.equal(buttonSideOn(p, { small: true }), 'left', `left on a phone on ${p}`)
  assert.equal(buttonSideOn(p, { small: false }), 'right', `right on a wide screen on ${p}`)
  assert.equal(buttonSideOn(p), 'right', `right until the width is known on ${p}`)
  assert.equal(isButtonHiddenOn(p), false, `still shown on ${p}`)
}
// A game being played keeps the right corner: quizzes put Next bottom-left.
for (const p of ['/', '/pricing', '/games/play/g1', '/games/duel', '/games/daily', '/games/leaderboard', '/gamesroom', '/quiz/abc']) {
  assert.equal(buttonSideOn(p, { small: true }), 'right', `right on a phone on ${p}`)
}
assert.equal(buttonSideOn(undefined, { small: true }), 'right')

// ── focus pages (nudge waits) ─────────────────────────────────────────
for (const p of ['/quiz/abc', '/daily', '/daily/', '/exam/x', '/papers/p1/quiz', '/papers/p1/practice', '/games/play/g1', '/games/duel', '/games/duel/live', '/games/daily']) {
  assert.equal(isFocusPath(p), true, p)
}
for (const p of ['/', '/quizzes', '/papers', '/papers/p1', '/games', '/daily/leaderboard', '/pricing', '']) {
  assert.equal(isFocusPath(p), false, p)
}

// ── stored state ──────────────────────────────────────────────────────
assert.deepEqual(parseHelpState(null), { lastShownAt: null, dismissedAt: null, chattedAt: null })
assert.deepEqual(parseHelpState('not json'), { lastShownAt: null, dismissedAt: null, chattedAt: null })
assert.deepEqual(parseHelpState('{"lastShownAt":5,"dismissedAt":"x"}'), { lastShownAt: 5, dismissedAt: null, chattedAt: null })

// ── shouldNudge ───────────────────────────────────────────────────────
const ok = { now: NOW, state: null, pathname: '/', consentAnswered: true }
assert.equal(shouldNudge(ok), true)
assert.equal(shouldNudge({ ...ok, consentAnswered: false }), false, 'cookie banner first')
assert.equal(shouldNudge({ ...ok, nudgedThisSession: true }), false, 'once a session')
assert.equal(shouldNudge({ ...ok, otherPopupOpen: true }), false, 'never over another pop-up')
assert.equal(shouldNudge({ ...ok, typing: true }), false)
assert.equal(shouldNudge({ ...ok, pathname: '/quiz/abc' }), false, 'never mid-quiz')
assert.equal(shouldNudge({ ...ok, pathname: '/admin' }), false)
assert.equal(shouldNudge({ ...ok, now: Number.NaN }), false)

assert.equal(shouldNudge({ ...ok, state: { lastShownAt: NOW - DAY + 1000 } }), false, 'once a day')
assert.equal(shouldNudge({ ...ok, state: { lastShownAt: NOW - NUDGE_MIN_GAP_MS } }), true)
assert.equal(shouldNudge({ ...ok, state: { dismissedAt: NOW - 6 * DAY } }), false, 'quiet after ×')
assert.equal(shouldNudge({ ...ok, state: { dismissedAt: NOW - NUDGE_QUIET_AFTER_DISMISS_MS } }), true)
assert.equal(shouldNudge({ ...ok, state: { chattedAt: NOW - 29 * DAY } }), false, 'quiet after a chat')
assert.equal(shouldNudge({ ...ok, state: { chattedAt: NOW - NUDGE_QUIET_AFTER_CHAT_MS } }), true)
// A clock set back (stamp in the future) does not lock the nudge out forever.
assert.equal(shouldNudge({ ...ok, state: { lastShownAt: NOW + DAY } }), true)

// ── liftAbove ─────────────────────────────────────────────────────────
const vh = 800
assert.equal(liftAbove([], { viewportHeight: vh, base: 16, gap: 12 }), 16)
// Learner tab bar, 76px tall at the bottom.
assert.equal(liftAbove([{ top: 724, height: 76 }], { viewportHeight: vh, base: 16, gap: 12 }), 88)
// Two things: the higher one wins.
assert.equal(liftAbove([{ top: 724, height: 76 }, { top: 640, height: 48 }], { viewportHeight: vh, base: 16, gap: 12 }), 172)
// Sidebars, full-screen layouts and modal backdrops are ignored.
assert.equal(liftAbove([{ top: 0, height: 800 }], { viewportHeight: vh, base: 16, gap: 12 }), 16)
assert.equal(liftAbove([{ top: 300, height: 450 }], { viewportHeight: vh, base: 16, gap: 12 }), 16)
// Something in the top part of the screen is not a bottom bar.
assert.equal(liftAbove([{ top: 100, height: 60 }], { viewportHeight: vh, base: 16, gap: 12 }), 16)
// Off-screen (an auto-hidden bar slid below the edge) does not count.
assert.equal(liftAbove([{ top: 805, height: 76 }], { viewportHeight: vh, base: 16, gap: 12 }), 16)
// Never lower than the base it was given.
assert.equal(liftAbove([{ top: 790, height: 10 }], { viewportHeight: vh, base: 40, gap: 0 }), 40)
assert.equal(liftAbove([{ top: 724, height: 76 }], { viewportHeight: 0, base: 16 }), 16)

// ── Signed-out visitors only ───────────────────────────────────────────
assert.equal(showFloatingButtonFor({ authReady: true, signedIn: false }), true, 'visitor')
assert.equal(showFloatingButtonFor({ authReady: true, signedIn: true }), false, 'learner or teacher')
assert.equal(showFloatingButtonFor({ authReady: false, signedIn: false }), false, 'auth still loading')
assert.equal(showFloatingButtonFor({ authReady: false, signedIn: true }), false)
assert.equal(showFloatingButtonFor(), false)

console.log('whatsAppHelpCore: all assertions passed')
