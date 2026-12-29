// node src/features/learnerHome/lib/askAlertsCore.test.js
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { accountMayBeAsked, alertLines, homeIsQuiet, phoneMayBeAsked, studiedOnTwoDays } from './askAlertsCore.js'

const at = (iso) => Date.parse(iso)

// ── Two different Lusaka days ────────────────────────────────────────────────
assert.equal(studiedOnTwoDays(null), false)
assert.equal(studiedOnTwoDays({}), false)
assert.equal(studiedOnTwoDays({ currentStreak: 1, longestStreak: 1, lastActivityDate: '2026-12-24' }), false)
assert.equal(studiedOnTwoDays({ currentStreak: 2, longestStreak: 2, lastActivityDate: '2026-12-24' }), true)
assert.equal(studiedOnTwoDays({ currentStreak: 1, longestStreak: 4 }), true, 'an older streak counts')
// Two activities on one day are one day; the Lusaka day, not the UTC one.
const one = [{ recordedAt: at('2026-12-24T07:00:00+02:00') }, { recordedAt: at('2026-12-24T00:30:00+02:00') }]
assert.equal(studiedOnTwoDays({ longestStreak: 1, lastActivityDate: '2026-12-24', processedAttempts: one }), false)
// A week apart: never a streak, still two days.
assert.equal(studiedOnTwoDays({ longestStreak: 1, lastActivityDate: '2026-12-24', processedAttempts: [{ recordedAt: at('2026-12-15T10:00:00+02:00') }] }), true)
assert.equal(studiedOnTwoDays({ lastActivityDate: '2026-12-24', processedAttempts: [{ recordedAt: 0 }, null, { recordedAt: 'x' }] }), false)

// ── The account ──────────────────────────────────────────────────────────────
const child = (extra = {}) => ({ role: 'learner', isMinor: true, grade: '7', guardian: { consentStatus: 'granted' }, ...extra })
const two = { studiedTwoDays: true }
assert.equal(accountMayBeAsked(child(), two), true)
assert.equal(accountMayBeAsked(child(), { studiedTwoDays: false }), false)
assert.equal(accountMayBeAsked(child(), { ...two, asked: true }), false, 'once')
for (const consentStatus of ['pending', 'expired', 'denied', 'something-new']) {
  assert.equal(accountMayBeAsked(child({ guardian: { consentStatus } }), two), false, consentStatus)
}
assert.equal(accountMayBeAsked({ role: 'learner', isMinor: false }, two), true, 'an adult learner')
assert.equal(accountMayBeAsked({ role: 'learner' }, two), true, 'an account older than the guardian question')
for (const role of ['teacher', 'admin', 'parent', undefined]) assert.equal(accountMayBeAsked({ ...child(), role }, two), false)
assert.equal(accountMayBeAsked(null, two), false)
// Already answered in Settings, on this phone or another.
assert.equal(accountMayBeAsked(child({ notificationPrefs: { channels: { push: false } } }), two), false)
assert.equal(accountMayBeAsked(child({ notificationPrefs: { categories: { learning: false } } }), two), false)
assert.equal(accountMayBeAsked(child({ notificationPrefs: { master: false } }), two), false)

// ── The phone ────────────────────────────────────────────────────────────────
assert.equal(phoneMayBeAsked({ native: true, supported: true, permission: 'default' }), true)
assert.equal(phoneMayBeAsked({ native: false, supported: true, permission: 'default' }), false, 'never the website')
for (const permission of ['granted', 'denied', 'unsupported', null]) {
  assert.equal(phoneMayBeAsked({ native: true, supported: true, permission }), false, String(permission))
}
assert.equal(phoneMayBeAsked({ native: true, supported: null, permission: 'default' }), false, 'not known yet')

// ── Home ─────────────────────────────────────────────────────────────────────
const quiet = { fresh: true, consentAnswered: true, visible: true, budgetAllows: true }
assert.equal(homeIsQuiet(quiet), true)
assert.equal(homeIsQuiet(), false)
for (const inTheWay of ['streakNote', 'popupOpen', 'popupWaiting', 'ringOffered']) {
  assert.equal(homeIsQuiet({ ...quiet, [inTheWay]: true }), false, inTheWay)
}
for (const needed of Object.keys(quiet)) assert.equal(homeIsQuiet({ ...quiet, [needed]: false }), false, needed)

// ── What the sheet promises is what the server sends ─────────────────────────
const root = new URL('../../../../', import.meta.url)
const read = (f) => readFileSync(new URL(f, root), 'utf8')
const lines = alertLines(child())
assert.equal(lines.length, 3)
assert.deepEqual(lines.map((l) => l.kind), ['daily', 'weekly', 'bee'])
assert.equal(lines[0].title, 'About 4 in the afternoon')
assert.match(lines[0].text, /studied yesterday and not yet today/)
const daily = read('functions/dailyReminders.js')
assert.match(daily, /schedule: "every day 16:00",\s+timeZone: "Africa\/Lusaka"/)
assert.match(daily, /where\("lastAttemptDate", "==", yesterday\)/)
assert.equal(lines[1].title, 'Sundays')
assert.match(lines[1].text, /in a week when you have studied/)
const weekly = read('functions/notifications/reminderCrons.js').split('const weeklyRevisionReminder')[1].split('const inactiveLearnerReminder')[0]
assert.match(weekly, /every sunday/)
assert.match(weekly, /dateKey\(-6\)/)
assert.doesNotMatch(weekly.split('const WINBACK')[0], /sendPush: false/)
assert.equal(lines[2].title, 'Spelling Bee')
assert.match(lines[2].text, /challenges you, and when the result is in/)
const bee = read('functions/spellingBee/index.js')
assert.match(bee, /spelling_bee_invite/)
assert.match(bee, /spelling_bee_result/)
const { BEE_WORDS_GRADE } = createRequire(import.meta.url)('../../../../functions/spellingBee/beeWords.js')
assert.equal(alertLines(child({ grade: BEE_WORDS_GRADE })).length, 3)
assert.equal(alertLines(child({ grade: BEE_WORDS_GRADE - 1 })).length, 2, 'Spelling Bee is not open there')
assert.equal(alertLines(child({ guardianControls: { challenges: false } })).length, 2, 'a guardian switched challenges off')

console.log('ask-alerts: all checks passed')
