/**
 * Plain-node tests for the welcome pop-up's pure rules.
 * Run: npm run test:welcome-first-win
 */
import assert from 'node:assert/strict'
import {
  NEW_ACCOUNT_WINDOW_DAYS,
  WELCOME_STORAGE_KEYS,
  accountCreatedMs,
  isNewAccount,
  shouldShowWelcome,
  toMillisLoose,
  welcomeFirstName,
  welcomeTitle,
} from './welcomeFirstWinCore.js'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 13, 9, 0, 0)

// ── toMillisLoose ─────────────────────────────────────────────────────
assert.equal(toMillisLoose(null), null)
assert.equal(toMillisLoose(undefined), null)
assert.equal(toMillisLoose(123), 123)
assert.equal(toMillisLoose(Number.NaN), null)
assert.equal(toMillisLoose(new Date(NOW)), NOW)
assert.equal(toMillisLoose(new Date('nope')), null)
assert.equal(toMillisLoose({ toMillis: () => NOW }), NOW)
assert.equal(toMillisLoose({ toMillis: () => { throw new Error('x') } }), null)
assert.equal(toMillisLoose({ seconds: 10, nanoseconds: 0 }), 10_000)
// Firebase Auth metadata.creationTime is an RFC 1123 string.
assert.equal(toMillisLoose('Sun, 13 Dec 2026 09:00:00 GMT'), NOW)
assert.equal(toMillisLoose('not a date'), null)

// ── accountCreatedMs ──────────────────────────────────────────────────
assert.equal(
  accountCreatedMs({ profile: { createdAt: { toMillis: () => NOW - DAY } }, user: { metadata: { creationTime: 'Sun, 13 Dec 2026 09:00:00 GMT' } } }),
  NOW - DAY,
  'the profile wins over Auth metadata',
)
assert.equal(
  accountCreatedMs({ profile: { createdAt: null }, user: { metadata: { creationTime: 'Sun, 13 Dec 2026 09:00:00 GMT' } } }),
  NOW,
  'Auth metadata covers a profile still waiting on its serverTimestamp',
)
assert.equal(accountCreatedMs({}), null)
assert.equal(accountCreatedMs(), null)

// ── isNewAccount ──────────────────────────────────────────────────────
assert.equal(NEW_ACCOUNT_WINDOW_DAYS, 14)
assert.equal(isNewAccount({ createdAtMs: NOW, nowMs: NOW }), true)
assert.equal(isNewAccount({ createdAtMs: NOW - 14 * DAY, nowMs: NOW }), true, 'the last day of the window counts')
assert.equal(isNewAccount({ createdAtMs: NOW - 14 * DAY - 1, nowMs: NOW }), false)
assert.equal(isNewAccount({ createdAtMs: NOW - 400 * DAY, nowMs: NOW }), false)
assert.equal(isNewAccount({ createdAtMs: NOW + 60_000, nowMs: NOW }), true, 'a slightly-behind clock is still new')
assert.equal(isNewAccount({ createdAtMs: NOW + 2 * DAY, nowMs: NOW }), false, 'far in the future is nonsense, not new')
assert.equal(isNewAccount({ createdAtMs: null, nowMs: NOW }), false, 'unknown age is not new')
assert.equal(isNewAccount({ createdAtMs: NOW - 3 * DAY, nowMs: NOW, windowDays: 2 }), false)

// ── shouldShowWelcome ─────────────────────────────────────────────────
assert.equal(shouldShowWelcome({ stored: null, createdAtMs: NOW - DAY, nowMs: NOW }), true)
assert.equal(shouldShowWelcome({ stored: 'started', createdAtMs: NOW - DAY, nowMs: NOW }), false, 'once per device')
assert.equal(shouldShowWelcome({ stored: null, createdAtMs: NOW - 30 * DAY, nowMs: NOW }), false, 'old accounts never see it')
assert.equal(shouldShowWelcome({ stored: null, createdAtMs: null, nowMs: NOW }), false)

// ── keys ──────────────────────────────────────────────────────────────
assert.notEqual(WELCOME_STORAGE_KEYS.teacher, WELCOME_STORAGE_KEYS.learner)

// ── names ─────────────────────────────────────────────────────────────
assert.equal(welcomeFirstName('  Mwila   Banda '), 'Mwila')
assert.equal(welcomeFirstName(''), '')
assert.equal(welcomeFirstName(null), '')
assert.equal(welcomeTitle('Mwila Banda'), 'Welcome to ZedExams, Mwila!')
assert.equal(welcomeTitle(''), 'Welcome to ZedExams!')

console.log('welcomeFirstWinCore: all tests passed')
