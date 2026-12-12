// Login sessions — the pure half (no Firebase, no DOM; node-tested).
//
// Firebase Auth keeps no list of the devices an account is signed in on and no
// history of sign-ins, so Settings › Security keeps its own record:
// `users/{uid}/loginSessions/{sessionId}`, one document per sign-in, written by
// the signed-in browser itself (src/services/loginSessions). Everything that
// DECIDES something about those documents lives here so the service is thin IO
// and the rules are testable under plain node.
//
// What a session record is — and is not:
//   • It is a record of a sign-in on ONE browser/app install (`deviceId`), what
//     that device calls itself (browser, OS, kind), when it signed in and when
//     it was last seen. It carries NO IP address and NO location: a browser
//     cannot see its own public IP, and guessing one would be fabrication.
//   • "Sign out this device" sets `revokedAt`. The device sees that on its own
//     document and signs itself out. That is cooperative — it takes effect the
//     next time the device is online with ZedExams open — and the UI says so.
//     Firebase can only revoke every session at once, so a hard per-device
//     revoke is not on offer and nothing here pretends otherwise.

export const SESSION_FIELDS = Object.freeze([
  'deviceId',
  'browser',
  'os',
  'deviceKind',
  'native',
  'method',
  'signedInAt',
  'lastSeenAt',
  'endedAt',
  'revokedAt',
])

// The fields a later write may change. Mirrored in firestore.rules
// (`loginSessions` match) and pinned by `test:login-sessions`.
export const SESSION_MUTABLE_FIELDS = Object.freeze(['lastSeenAt', 'endedAt', 'revokedAt'])

export const DEVICE_KINDS = Object.freeze(['desktop', 'phone', 'tablet'])

// A device that has not been seen for this long no longer counts as "active",
// whatever its record says. Sign-ins are long-lived, so this is generous: it
// exists to stop a browser that was wiped or abandoned haunting the list forever.
export const ACTIVE_WINDOW_DAYS = 30
export const ACTIVE_WINDOW_MS = ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000

// How often an open session touches `lastSeenAt`. One write per quarter hour of
// use, not one per page view.
export const HEARTBEAT_MS = 15 * 60 * 1000

// One query serves both lists, so this bounds the read: the newest N sign-ins.
export const SESSION_FETCH_LIMIT = 50
export const HISTORY_LIMIT = 20

// ── user agent ───────────────────────────────────────────────────────────────

/**
 * Reduce a user-agent string to the three things a person recognises their own
 * device by. Order matters throughout: Edge, Opera and Samsung Internet all
 * contain "Chrome", Chrome contains "Safari", iPadOS Safari contains
 * "Macintosh". Unknowns degrade to a plain word rather than throwing.
 *
 * `maxTouchPoints` disambiguates iPadOS 13+, which reports a Mac user agent.
 * `native` is true inside the Capacitor wrapper, whose WebView would otherwise
 * be labelled "Chrome".
 */
export function parseUserAgent({ userAgent = '', maxTouchPoints = 0, native = false } = {}) {
  const ua = String(userAgent || '')

  let os = 'Unknown OS'
  let deviceKind = 'desktop'
  if (/Android/i.test(ua)) {
    os = 'Android'
    deviceKind = /Mobile/i.test(ua) ? 'phone' : 'tablet'
  } else if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS'
    deviceKind = 'phone'
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && Number(maxTouchPoints) > 1)) {
    os = 'iPadOS'
    deviceKind = 'tablet'
  } else if (/Windows/i.test(ua)) {
    os = 'Windows'
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS'
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS'
  } else if (/Linux|X11/i.test(ua)) {
    os = 'Linux'
  }

  let browser = 'Browser'
  if (/EdgA?\/|Edge\//.test(ua)) browser = 'Edge'
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera'
  else if (/SamsungBrowser\//.test(ua)) browser = 'Samsung Internet'
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = 'Firefox'
  else if (/Chrome\/|CriOS\//.test(ua)) browser = 'Chrome'
  else if (/Safari\//.test(ua)) browser = 'Safari'

  if (native) browser = 'ZedExams app'

  return { browser, os, deviceKind, native: Boolean(native) }
}

export function deviceLabel(session) {
  const browser = clean(session?.browser, 'Browser')
  const os = clean(session?.os, '')
  return os ? `${browser} on ${os}` : browser
}

function clean(value, fallback) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text || fallback
}

/**
 * `password` / `google` / `other` — never the raw provider id.
 *
 * Takes the provider the token says this sign-in used (`signInProvider` from
 * getIdTokenResult). An account linked to both Google and a password has BOTH
 * in `providerData`, so reading that list would label a password sign-in
 * "Google" — an array is only the fallback for when the token can't be read.
 */
export function signInMethodOf(provider) {
  const ids = Array.isArray(provider)
    ? provider.map((p) => p?.providerId).filter(Boolean)
    : [provider].filter(Boolean)
  if (ids.length === 1 && ids[0] === 'google.com') return 'google'
  if (ids.length === 1 && ids[0] === 'password') return 'password'
  return 'other' // several linked providers: ambiguous, so say so rather than guess
}

export function methodLabel(method) {
  if (method === 'google') return 'Google'
  if (method === 'password') return 'Email and password'
  return 'Other'
}

// ── device identity ─────────────────────────────────────────────────────────

const ID_RE = /^[A-Za-z0-9-]{8,64}$/

export function isValidSessionId(value) {
  return typeof value === 'string' && ID_RE.test(value)
}

// ── reading stored records ──────────────────────────────────────────────────

/** Firestore Timestamp | Date | ms | null → ms | null. */
export function toMillis(value) {
  if (value == null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value instanceof Date) {
    const t = value.getTime()
    return Number.isNaN(t) ? null : t
  }
  if (typeof value.toMillis === 'function') {
    try {
      const t = value.toMillis()
      return Number.isFinite(t) ? t : null
    } catch {
      return null
    }
  }
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return null
}

/**
 * A stored document → the shape the screen reads. Tolerates a missing or odd
 * field, because a document a different client version wrote must not blank the
 * whole list.
 */
export function normalizeSession(id, data = {}) {
  return {
    id,
    deviceId: clean(data.deviceId, ''),
    browser: clean(data.browser, 'Browser'),
    os: clean(data.os, ''),
    deviceKind: DEVICE_KINDS.includes(data.deviceKind) ? data.deviceKind : 'desktop',
    native: data.native === true,
    method: clean(data.method, 'other'),
    signedInAt: toMillis(data.signedInAt),
    lastSeenAt: toMillis(data.lastSeenAt),
    endedAt: toMillis(data.endedAt),
    revokedAt: toMillis(data.revokedAt),
  }
}

/** ended | removed | expired | active — the one verdict a row is drawn from. */
export function sessionStatus(session, now = Date.now()) {
  if (session.revokedAt != null) return 'removed'
  if (session.endedAt != null) return 'ended'
  const seen = session.lastSeenAt ?? session.signedInAt
  if (seen == null || now - seen > ACTIVE_WINDOW_MS) return 'expired'
  return 'active'
}

export const isActiveSession = (session, now = Date.now()) => sessionStatus(session, now) === 'active'

/**
 * Split one fetched page into the two lists the screen shows.
 *
 * `active` is one row per DEVICE — if two live records share a deviceId (a
 * second tab signing in, a race the writer could not see), only the most
 * recently seen one is shown, so a person is never offered two "Chrome on
 * Windows" rows for the one laptop. The current session always leads the list.
 * `history` is the newest sign-ins first, whatever became of them.
 */
export function buildSessionLists(docs, { currentSessionId = null, now = Date.now() } = {}) {
  const sessions = (docs || [])
    .map((d) => normalizeSession(d.id, d.data))
    .sort((a, b) => (b.signedInAt ?? 0) - (a.signedInAt ?? 0))

  const seenDevices = new Set()
  const active = []
  for (const s of sessions
    .filter((x) => isActiveSession(x, now))
    .sort((a, b) => (b.lastSeenAt ?? b.signedInAt ?? 0) - (a.lastSeenAt ?? a.signedInAt ?? 0))) {
    const key = s.deviceId || s.id
    if (seenDevices.has(key) && s.id !== currentSessionId) continue
    seenDevices.add(key)
    active.push({ ...s, current: s.id === currentSessionId })
  }
  active.sort((a, b) => Number(b.current) - Number(a.current))

  const history = sessions.slice(0, HISTORY_LIMIT).map((s) => ({
    ...s,
    current: s.id === currentSessionId,
    status: sessionStatus(s, now),
  }))

  return { active, history }
}

// ── wording ─────────────────────────────────────────────────────────────────

export const HISTORY_STATUS_LABEL = Object.freeze({
  active: 'Signed in',
  ended: 'Signed out',
  removed: 'Signed out remotely',
  expired: 'Not seen in 30 days',
})

/** "just now", "12 minutes ago", "3 hours ago", "yesterday", "5 days ago", or a date. */
export function relativeTime(ms, now = Date.now()) {
  if (ms == null) return 'Unknown'
  const diff = Math.max(0, now - ms)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return 'Just now'
  if (diff < hour) {
    const n = Math.floor(diff / minute)
    return `${n} minute${n === 1 ? '' : 's'} ago`
  }
  if (diff < day) {
    const n = Math.floor(diff / hour)
    return `${n} hour${n === 1 ? '' : 's'} ago`
  }
  if (diff < 2 * day) return 'Yesterday'
  if (diff < 14 * day) return `${Math.floor(diff / day)} days ago`
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(ms) {
  if (ms == null) return 'Unknown'
  return new Date(ms).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/** Should an open session write `lastSeenAt` now? */
export function shouldHeartbeat(lastBeatMs, now = Date.now()) {
  if (lastBeatMs == null || !Number.isFinite(lastBeatMs)) return true
  return now - lastBeatMs >= HEARTBEAT_MS
}
