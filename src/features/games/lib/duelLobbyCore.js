/**
 * Live-challenge lobby — the pure client rules. No Firebase here.
 *
 * The server publishes one doc per grade, duelLobby/{grade} (see
 * functions/duel/duelLobbyCore.js): `online` (learners of that grade with
 * ZedExams open) and `waitingSince` (queue times of learners on the
 * "Finding an opponent" screen). Counts and times only — never who.
 *
 * This module turns that doc into the three things a learner sees:
 *   • the Live challenge card's line on /games,
 *   • a line on the search screen itself,
 *   • the "someone's free to play" nudge elsewhere in the app, and when it
 *     may appear (capped, so it reminds rather than nags).
 */

/** Mirrors QUEUE_TTL_MS in functions/duel/duelCore.js: the matcher ignores
 *  a queue entry older than this. */
export const QUEUE_TTL_MS = 2 * 60 * 1000

/** A waiting learner is only advertised while there is still time to reach
 *  them: tapping Play and loading the race takes a few seconds, and the
 *  matcher drops them at QUEUE_TTL_MS. */
export const WAITING_FRESH_MS = 100 * 1000

/** The server rewrites `online` at least every 6 minutes; older than this
 *  and the counter has probably stopped, so the number is not shown. */
export const ONLINE_STALE_MS = 13 * 60 * 1000

// ── the nudge's caps ─────────────────────────────────────────────────────
export const NUDGE_MIN_GAP_MS = 20 * 60 * 1000
export const NUDGE_DAILY_CAP = 3
export const NUDGE_SNOOZE_MS = 2 * 60 * 60 * 1000

/**
 * What the lobby doc says right now.
 *
 * `othersOnline` leaves the learner themself out: they have the app open
 * too, so their own heartbeat is (almost always) inside `online`. Counting
 * them would tell a learner alone in the app that "1 learner is online".
 *
 * @param {object|null} lobby the duelLobby doc, or null
 * @param {{ now?: number }} [opts]
 * @return {{ othersOnline: number|null, waitingNow: number }}
 *   othersOnline is null when the count is missing or too old to trust.
 */
export function lobbyView(lobby, { now = Date.now() } = {}) {
  if (!lobby || typeof lobby !== 'object') return { othersOnline: null, waitingNow: 0 }
  const waitingNow = (Array.isArray(lobby.waitingSince) ? lobby.waitingSince : [])
    .map(Number)
    .filter((ms) => Number.isFinite(ms) && now - ms <= WAITING_FRESH_MS && ms - now <= 5000)
    .length
  const updated = Number(lobby.onlineUpdatedAtMs)
  const fresh = Number.isFinite(updated) && now - updated <= ONLINE_STALE_MS
  const online = Number(lobby.online)
  const othersOnline = fresh && Number.isFinite(online) ? Math.max(0, Math.floor(online) - 1) : null
  return { othersOnline, waitingNow }
}

const plural = (n, one, many) => (n === 1 ? one : many)

/**
 * The Live challenge card's line on /games.
 *
 * @return {{ sub: string, live: boolean }} `live` lights the green dot —
 *   only for a learner actually waiting, the one case where Play is all
 *   but certain to find a match.
 */
export function liveCardCopy(view, grade) {
  const g = grade ? `Grade ${grade} ` : ''
  if (view?.waitingNow > 0) {
    return {
      sub: view.waitingNow === 1
        ? `A ${g}learner is waiting to race now`
        : `${view.waitingNow} ${g}learners are waiting to race now`,
      live: true,
    }
  }
  const others = view?.othersOnline
  if (Number.isFinite(others) && others > 0) {
    return {
      sub: `${others} other ${g}${plural(others, 'learner', 'learners')} online · 5 quick questions`,
      live: false,
    }
  }
  if (others === 0) {
    return { sub: `No other ${g}learners online right now`, live: false }
  }
  return { sub: '5 quick questions', live: false }
}

/**
 * The line under "Finding an opponent…". The learner is in the queue
 * themself here, so the waiting list is mostly them and is not used.
 *
 * @return {string|null} null when there is no count worth showing
 */
export function searchScreenLine(view, grade) {
  const others = view?.othersOnline
  if (!Number.isFinite(others)) return null
  const g = grade ? `Grade ${grade} ` : ''
  if (others === 0) return `No other ${g}learners are online right now — someone may join soon.`
  return `${others} other ${g}${plural(others, 'learner is', 'learners are')} online now.`
}

// ── notification preferences ─────────────────────────────────────────────

function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''))
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/** Is `date` (device local time) inside the learner's quiet hours? */
export function inQuietHours(quietHours, date = new Date()) {
  if (!quietHours || quietHours.enabled !== true) return false
  const start = minutesOf(quietHours.start)
  const end = minutesOf(quietHours.end)
  if (start == null || end == null || start === end) return false
  const now = date.getHours() * 60 + date.getMinutes()
  return start < end ? now >= start && now < end : now >= start || now < end
}

/**
 * May an in-app nudge be shown at all, by the learner's own notification
 * settings? Takes the NORMALIZED prefs (normalizeNotificationPrefs). The
 * nudge is a learning prompt, so it follows the master switch, the in-app
 * channel, the Learning category, mute and quiet hours.
 */
export function prefsAllowNudge(prefs, now = Date.now()) {
  if (!prefs) return true
  if (prefs.master === false) return false
  if (prefs.channels?.inApp === false) return false
  if (prefs.categories?.learning === false) return false
  if (Number.isFinite(prefs.muteUntil) && prefs.muteUntil > now) return false
  if (inQuietHours(prefs.quietHours, new Date(now))) return false
  return true
}

// ── the nudge's caps ─────────────────────────────────────────────────────

/** Local calendar day, e.g. "2026-12-13" — the daily cap resets at midnight. */
export function dayKey(now = Date.now()) {
  const d = new Date(now)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** Coerce whatever is in storage into the cap record. */
export function normalizeNudgeLog(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null)
  return {
    lastShownAt: num(r.lastShownAt),
    day: typeof r.day === 'string' ? r.day : null,
    shownToday: Number.isInteger(r.shownToday) && r.shownToday > 0 ? r.shownToday : 0,
    snoozeUntil: num(r.snoozeUntil),
  }
}

/**
 * Where the pop-up stays away: a race, a game or Spelling Bee being played, a
 * quiz, a note or paper being read, a lesson, the focus timer, setting up.
 *
 * Take a Quiz and the Focus room are INSIDE the learner menu, where this is
 * mounted, so being mounted proves nothing. Screens outside the menu are listed
 * as well, so moving one inside cannot bring the pop-up with it. The pages that
 * list things (Games, Papers, Notes, the boards) are not quiet: a learner
 * looking around is the likeliest to say yes. A page that is busy only part of
 * the time says so itself with useActivity() (see DuelNudge).
 */
const QUIET_PATHS = [
  /^\/games\/(duel|bee|play)(\/|$)/,
  /^\/(take-quiz|quizzes|quiz|results|exam|exam-results|focus|setup)(\/|$)/,
  /^\/daily$/,
  /^\/(notes|papers|lessons)\/(?!leaderboard$)[^/]/,
  /^\/topics\/[^/]/,
]
export function nudgeQuietPath(pathname) {
  const p = String(pathname || '').replace(/\/+$/, '') || '/'
  return QUIET_PATHS.some((quiet) => quiet.test(p))
}

/**
 * How many of the waiting learners are somebody ELSE.
 *
 * The lobby lists queue times only, so a learner searching on another
 * device or tab is counted too. When this account has its own live queue
 * entry, its time is taken out, so nobody is invited to race themself.
 *
 * @param {{ waitingNow: number }} view lobbyView(...)
 * @param {{ createdAtMs?: number, matchId?: string }|null} ownEntry this
 *   account's duelQueue doc, or null when it is not queued
 * @param {number} [now]
 * @return {number}
 */
export function othersWaiting(view, ownEntry, now = Date.now()) {
  const n = Math.max(0, Number(view?.waitingNow) || 0)
  if (!ownEntry || ownEntry.matchId) return n
  const ms = Number(ownEntry.createdAtMs)
  const ownIsLive = Number.isFinite(ms) && now - ms <= WAITING_FRESH_MS && ms - now <= 5000
  return ownIsLive ? Math.max(0, n - 1) : n
}

/** How often the search screen renews its queue entry, so a learner who
 *  keeps waiting stays matchable (the matcher drops entries older than
 *  QUEUE_TTL_MS) and stays advertised (WAITING_FRESH_MS). */
export const QUEUE_RENEW_MS = 80 * 1000

/** How long a learner searches before the page offers another game. */
export const LONG_WAIT_MS = 30 * 1000

/**
 * Should the nudge appear now?
 *
 * @param {object} args
 * @param {{ waitingNow: number }} args.view   lobbyView(...)
 * @param {object} args.log                    normalizeNudgeLog(...)
 * @param {number} [args.now]
 * @param {string} [args.pathname]
 * @param {boolean} [args.allowed]             duelAllowed + learner + grade
 * @param {object|null} [args.prefs]           normalized notification prefs
 */
export function shouldNudge({ view, log, now = Date.now(), pathname = '', allowed = true, prefs = null }) {
  if (!allowed) return false
  if (!view || !(view.waitingNow > 0)) return false
  if (nudgeQuietPath(pathname)) return false
  if (!prefsAllowNudge(prefs, now)) return false
  const l = normalizeNudgeLog(log)
  if (l.snoozeUntil != null && now < l.snoozeUntil) return false
  if (l.lastShownAt != null && now - l.lastShownAt < NUDGE_MIN_GAP_MS) return false
  if (l.day === dayKey(now) && l.shownToday >= NUDGE_DAILY_CAP) return false
  return true
}

/** The log after the nudge was shown. */
export function logShown(log, now = Date.now()) {
  const l = normalizeNudgeLog(log)
  const today = dayKey(now)
  return {
    ...l,
    lastShownAt: now,
    day: today,
    shownToday: l.day === today ? l.shownToday + 1 : 1,
  }
}

/** The log after "Not now". */
export function logSnoozed(log, now = Date.now()) {
  return { ...normalizeNudgeLog(log), snoozeUntil: now + NUDGE_SNOOZE_MS }
}
