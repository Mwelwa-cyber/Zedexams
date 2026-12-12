/**
 * test:login-sessions — Settings › Security's Active devices + Login history.
 *
 * Three claims, each of which fails quietly if it stops holding:
 *
 *   1. THE PURE RULES. User-agent reduction (Edge/Opera/Samsung all contain
 *      "Chrome"; iPadOS reports a Mac), the active/ended/removed/expired
 *      verdict, one row per device, the current session first.
 *
 *   2. THE RULES FILE STILL DESCRIBES A SECURITY LOG. No delete (a session an
 *      attacker holds must not be able to tidy itself out of the record),
 *      set-once endedAt/revokedAt, only the three mutable fields, no IP field.
 *      Text-level, like test:rules-text — the emulator job covers behaviour.
 *
 *   3. THE WIRING. The service's writes use exactly the fields the rules allow;
 *      logout marks the session ended; the layout mounts the recorder; the
 *      panel no longer lists the two features as "Coming soon".
 *
 * Run: node scripts/test-login-sessions.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ACTIVE_WINDOW_MS,
  HEARTBEAT_MS,
  HISTORY_LIMIT,
  SESSION_FIELDS,
  SESSION_MUTABLE_FIELDS,
  buildSessionLists,
  deviceLabel,
  isValidSessionId,
  normalizeSession,
  parseUserAgent,
  relativeTime,
  sessionStatus,
  shouldHeartbeat,
  signInMethodOf,
  toMillis,
} from '../src/shared/utils/loginSessionCore.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let checks = 0
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1 }
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks += 1 }

// ── 1. user agents ──────────────────────────────────────────────────────────
const UA = {
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
  operaWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 OPR/110.0.0.0',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  safariIpad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  chromeAndroidPhone: 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  chromeAndroidTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  chromeOs: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
}
const parse = (ua, extra = {}) => parseUserAgent({ userAgent: ua, ...extra })

eq(parse(UA.chromeWin), { browser: 'Chrome', os: 'Windows', deviceKind: 'desktop', native: false }, 'Chrome on Windows')
eq(parse(UA.edgeWin).browser, 'Edge', 'Edge is not Chrome')
eq(parse(UA.operaWin).browser, 'Opera', 'Opera is not Chrome')
eq(parse(UA.samsung).browser, 'Samsung Internet', 'Samsung Internet is not Chrome')
eq(parse(UA.firefoxLinux), { browser: 'Firefox', os: 'Linux', deviceKind: 'desktop', native: false }, 'Firefox on Linux')
eq(parse(UA.safariMac), { browser: 'Safari', os: 'macOS', deviceKind: 'desktop', native: false }, 'Safari on a Mac')
eq(parse(UA.safariIpad, { maxTouchPoints: 5 }).os, 'iPadOS', 'a touch "Mac" is an iPad')
eq(parse(UA.safariIpad, { maxTouchPoints: 5 }).deviceKind, 'tablet', 'iPad is a tablet')
eq(parse(UA.safariIphone).deviceKind, 'phone', 'iPhone is a phone')
eq(parse(UA.chromeAndroidPhone).deviceKind, 'phone', 'Android + Mobile is a phone')
eq(parse(UA.chromeAndroidTablet).deviceKind, 'tablet', 'Android without Mobile is a tablet')
eq(parse(UA.chromeOs).os, 'ChromeOS', 'ChromeOS before Linux')
eq(parse(UA.chromeAndroidPhone, { native: true }).browser, 'ZedExams app', 'the Capacitor WebView is the app, not Chrome')
eq(parse(''), { browser: 'Browser', os: 'Unknown OS', deviceKind: 'desktop', native: false }, 'empty UA degrades, never throws')
eq(parse(undefined), parse(''), 'undefined UA degrades')
eq(deviceLabel({ browser: 'Chrome', os: 'Windows' }), 'Chrome on Windows', 'label')
eq(deviceLabel({}), 'Browser', 'label with nothing')

eq(signInMethodOf('google.com'), 'google', 'google token provider')
eq(signInMethodOf('password'), 'password', 'password token provider')
eq(signInMethodOf([{ providerId: 'password' }]), 'password', 'single linked provider fallback')
eq(signInMethodOf([{ providerId: 'password' }, { providerId: 'google.com' }]), 'other', 'ambiguous linked providers are not guessed')
eq(signInMethodOf(undefined), 'other', 'unknown')

ok(isValidSessionId('3f2b8c1e-aaaa-bbbb-cccc-1234567890ab'), 'uuid is a valid id')
ok(!isValidSessionId('short'), 'too short')
ok(!isValidSessionId('has spaces and ../ slashes'), 'path characters refused')
ok(!isValidSessionId(null), 'null refused')

// ── 2. verdicts + lists ─────────────────────────────────────────────────────
const NOW = Date.UTC(2026, 11, 5, 8, 0, 0)
const MIN = 60 * 1000
const DAY = 24 * 60 * MIN
const doc = (id, o = {}) => ({
  id,
  data: {
    deviceId: `dev-${id}-padding`, browser: 'Chrome', os: 'Windows', deviceKind: 'desktop',
    native: false, method: 'password',
    signedInAt: NOW - 2 * DAY, lastSeenAt: NOW - MIN, endedAt: null, revokedAt: null, ...o,
  },
})

eq(sessionStatus(normalizeSession('a', doc('a').data), NOW), 'active', 'live')
eq(sessionStatus(normalizeSession('a', doc('a', { endedAt: NOW }).data), NOW), 'ended', 'logged out')
eq(sessionStatus(normalizeSession('a', doc('a', { revokedAt: NOW, endedAt: NOW }).data), NOW), 'removed', 'removal outranks ended')
eq(sessionStatus(normalizeSession('a', doc('a', { lastSeenAt: NOW - ACTIVE_WINDOW_MS - 1 }).data), NOW), 'expired', 'not seen in 30 days')
eq(sessionStatus(normalizeSession('a', doc('a', { lastSeenAt: NOW - ACTIVE_WINDOW_MS + MIN }).data), NOW), 'active', 'just inside the window')
eq(sessionStatus(normalizeSession('a', { deviceId: 'x' }), NOW), 'expired', 'a record with no timestamps is never "active"')

// Firestore Timestamps and Dates both read.
eq(toMillis({ toMillis: () => 42 }), 42, 'Timestamp')
eq(toMillis({ seconds: 3 }), 3000, 'seconds-only Timestamp')
eq(toMillis(new Date(7)), 7, 'Date')
eq(toMillis(null), null, 'null')
eq(toMillis('nope'), null, 'junk')

{
  const docs = [
    doc('old-ended', { signedInAt: NOW - 9 * DAY, endedAt: NOW - 8 * DAY }),
    doc('phone', { deviceId: 'phone-device-1', deviceKind: 'phone', os: 'Android', signedInAt: NOW - 3 * DAY, lastSeenAt: NOW - 3 * 60 * MIN }),
    doc('here', { deviceId: 'this-device-01', signedInAt: NOW - 1 * DAY }),
    doc('dup-tab', { deviceId: 'phone-device-1', deviceKind: 'phone', os: 'Android', signedInAt: NOW - 4 * DAY, lastSeenAt: NOW - 5 * DAY }),
    doc('removed', { signedInAt: NOW - 5 * DAY, revokedAt: NOW - 4 * DAY, endedAt: NOW - 4 * DAY }),
  ]
  const { active, history } = buildSessionLists(docs, { currentSessionId: 'here', now: NOW })
  eq(active.map((s) => s.id), ['here', 'phone'], 'current first; the duplicate phone row is folded; ended/removed excluded')
  ok(active[0].current && !active[1].current, 'current flag')
  eq(history.map((s) => s.id), ['here', 'phone', 'dup-tab', 'removed', 'old-ended'], 'history is newest sign-in first and keeps everything')
  eq(history.find((s) => s.id === 'removed').status, 'removed', 'history carries the verdict')
}
{
  // The current session is never folded away, even when a newer twin exists.
  const docs = [
    doc('cur', { deviceId: 'same-device-01', signedInAt: NOW - 2 * DAY, lastSeenAt: NOW - 3 * MIN }),
    doc('twin', { deviceId: 'same-device-01', signedInAt: NOW - 1 * DAY, lastSeenAt: NOW - 1 * MIN }),
  ]
  const { active } = buildSessionLists(docs, { currentSessionId: 'cur', now: NOW })
  ok(active.some((s) => s.id === 'cur' && s.current), 'the current session always stays listed')
}
{
  const many = Array.from({ length: 40 }, (_, i) => doc(`s${i}`, { signedInAt: NOW - i * MIN, endedAt: NOW }))
  eq(buildSessionLists(many, { now: NOW }).history.length, HISTORY_LIMIT, 'history is bounded')
}
eq(buildSessionLists(undefined, { now: NOW }), { active: [], history: [] }, 'no docs → empty lists')

ok(shouldHeartbeat(null, NOW), 'no beat yet → beat')
ok(!shouldHeartbeat(NOW - MIN, NOW), 'recent beat → wait')
ok(shouldHeartbeat(NOW - HEARTBEAT_MS, NOW), 'beat due at the interval')

eq(relativeTime(NOW - 10 * 1000, NOW), 'Just now', 'seconds')
eq(relativeTime(NOW - 12 * MIN, NOW), '12 minutes ago', 'minutes')
eq(relativeTime(NOW - 60 * MIN, NOW), '1 hour ago', 'singular hour')
eq(relativeTime(NOW - 30 * 60 * MIN, NOW), 'Yesterday', 'yesterday')
eq(relativeTime(NOW - 5 * DAY, NOW), '5 days ago', 'days')
eq(relativeTime(NOW + 5 * DAY, NOW), 'Just now', 'a future time (clock skew) is never negative')
eq(relativeTime(null, NOW), 'Unknown', 'unknown')

// ── 3. firestore.rules ──────────────────────────────────────────────────────
const rules = read('firestore.rules')
const start = rules.indexOf('match /loginSessions/{sessionId}')
ok(start > 0, 'rules: a loginSessions block exists')
const block = rules.slice(start, rules.indexOf('\n      }\n', start))
ok(/allow delete: if false;/.test(block), 'rules: no client can delete a login session')
ok(/allow read: if isAuthed\(\) && \(isOwner\(userId\) \|\| isAdmin\(\)\)/.test(block), 'rules: owner/admin read only')
ok(/allow create: if isVerified\(\) && isOwner\(userId\)/.test(block), 'rules: owner-only, verified create')
ok(/allow update: if isVerified\(\) && isOwner\(userId\)/.test(block), 'rules: owner-only, verified update')
ok(/changedKeys\(\)\.hasOnly\(\['lastSeenAt', 'endedAt', 'revokedAt'\]\)/.test(block), 'rules: only three fields may change')
ok(/resource\.data\.endedAt == null && incoming\(\)\.endedAt == request\.time/.test(block), 'rules: endedAt is set-once and server-stamped')
ok(/resource\.data\.revokedAt == null && incoming\(\)\.revokedAt == request\.time/.test(block), 'rules: revokedAt is set-once and server-stamped')
ok(/incoming\(\)\.signedInAt == request\.time/.test(block) && /incoming\(\)\.lastSeenAt == request\.time/.test(block), 'rules: create timestamps are the server clock')
ok(!/\bip\b|ipAddress|location/i.test(block.replace(/\/\/.*$/gm, '')), 'rules: no IP/location field (a browser cannot know its own IP)')
for (const f of SESSION_FIELDS) ok(block.includes(`'${f}'`), `rules: create list mentions ${f}`)
for (const f of SESSION_MUTABLE_FIELDS) ok(block.includes(`'${f}'`), `rules: mutable list mentions ${f}`)

// ── 4. the service writes only what the rules allow ────────────────────────
const service = read('src/services/loginSessions/index.js')
const writtenKeys = new Set()
for (const m of service.matchAll(/updateDoc\([^,]+,\s*\{\s*(\w+):/g)) writtenKeys.add(m[1])
ok(writtenKeys.size > 0, 'service: update calls found')
for (const k of writtenKeys) ok(SESSION_MUTABLE_FIELDS.includes(k), `service: updateDoc writes only mutable fields (${k})`)
const createBlock = service.slice(service.indexOf('await setDoc('), service.indexOf('writeJson(SESSION_KEY, { uid, sessionId'))
for (const f of SESSION_FIELDS) ok(createBlock.includes(`${f}`), `service: create writes ${f}`)
ok(!/\bdeleteDoc\b/.test(service), 'service: never deletes a session')
ok(/users', uid, 'loginSessions'/.test(service), 'service: path is users/{uid}/loginSessions')

// ── 5. wiring ───────────────────────────────────────────────────────────────
ok(/endCurrentSession/.test(read('src/contexts/AuthContext.jsx')), 'wiring: logout ends the session')
ok(/useLoginSessionRecorder\(\)/.test(read('src/features/teacherShell/pages/TeacherLayout.jsx')), 'wiring: the teacher shell mounts the recorder')
const panel = read('src/features/teacherSettings/panels/SecurityPanel.jsx')
ok(/<LoginActivitySections \/>/.test(panel), 'wiring: the panel renders the sections')
ok(!/title: 'Active devices'|title: 'Login history'/.test(panel), 'wiring: neither is still listed as "Coming soon"')
// Account deletion reaches it through users/{uid} recursiveDelete, not a new top-level list.
ok(/recursiveDelete\(userRef\)/.test(read('functions/accountDeletion.js')), 'purge: users/{uid} is recursively deleted, which removes the subcollection')

console.log(`test:login-sessions — ${checks} checks passed`)
