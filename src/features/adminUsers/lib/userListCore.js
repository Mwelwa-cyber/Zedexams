/**
 * Pure helpers for the admin user lists (All users, Teachers, Admins).
 * No Firebase here, so the rules about ordering, CSV and duplicates can be
 * tested without a database.
 */
import { toMillis } from '../../../shared/utils/loginSessionCore'

export const ROLE_LABELS = {
  admin: 'Admin', superAdmin: 'Super admin', teacher: 'Teacher',
  learner: 'Learner', student: 'Learner', parent: 'Parent',
}

/** Newest sign-up first. Accounts with no join date go last, by name. */
export function sortUsersByJoined(users = []) {
  return [...users].sort((a, b) => {
    const ta = toMillis(a?.createdAt)
    const tb = toMillis(b?.createdAt)
    if (ta == null && tb == null) return nameOf(a).localeCompare(nameOf(b))
    if (ta == null) return 1
    if (tb == null) return -1
    return tb - ta
  })
}

/**
 * Most recent sign-in first. Uses the later of "signed in" and "last used"
 * (an app that stays signed in renews its token while in use), so someone on
 * the app this morning is not sorted under someone who typed a password last
 * week. Accounts with no time go last, newest sign-up first among them.
 */
export function sortUsersByLastSignIn(users = [], signIns = {}) {
  const joined = sortUsersByJoined(users)
  const order = new Map(joined.map((u, i) => [u, i]))
  return joined.sort((a, b) => {
    const ta = latestSignIn(signIns[a?.id])
    const tb = latestSignIn(signIns[b?.id])
    if (ta == null && tb == null) return order.get(a) - order.get(b)
    if (ta == null) return 1
    if (tb == null) return -1
    return tb - ta
  })
}

/** The later of lastSignInAt / lastActiveAt, in ms; null when neither is known. */
export function latestSignIn(entry) {
  if (!entry) return null
  const times = [entry.lastSignInAt, entry.lastActiveAt].filter((t) => Number.isFinite(t))
  return times.length ? Math.max(...times) : null
}

/**
 * Short, readable time for the list: "Today, 14:05", "Yesterday, 09:12",
 * "Mon, 16:40" within the week, otherwise "12 Dec 2026". Local time.
 */
export function formatSignInTime(ms, now = new Date()) {
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const day = 24 * 60 * 60 * 1000
  if (ms >= startOfToday && ms < startOfToday + day) return `Today, ${time}`
  if (ms >= startOfToday - day && ms < startOfToday) return `Yesterday, ${time}`
  if (ms >= startOfToday - 6 * day && ms < startOfToday) {
    return `${d.toLocaleDateString('en-GB', { weekday: 'short' })}, ${time}`
  }
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function nameOf(u) {
  return String(u?.displayName || u?.email || '').trim()
}

function normalName(u) {
  return String(u?.displayName || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Ids of accounts that share a display name with another loaded account, so
 * the list can say "Same name as another account" instead of looking like a
 * row printed twice. Deleted accounts do not count as a clash.
 */
export function sharedNameIds(users = []) {
  const byName = new Map()
  for (const u of users) {
    if (!u?.id || (u.status || 'active') === 'deleted') continue
    const key = normalName(u)
    if (!key) continue
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(u.id)
  }
  const out = new Set()
  for (const ids of byName.values()) if (ids.length > 1) ids.forEach((id) => out.add(id))
  return out
}

/** ISO date-time for a Firestore Timestamp, Date, millis or string; '' when absent. */
export function csvDate(value) {
  const ms = toMillis(value)
  return ms == null ? '' : new Date(ms).toISOString()
}

/**
 * Rows for the CSV export. The old export passed a Firestore Timestamp through
 * JSON.stringify, so "Joined" came out as {"seconds":…,"nanoseconds":…}.
 */
export function userCsvRows(users = [], signIns = {}) {
  return users.map((u) => ({
    id: u.id || '',
    name: u.displayName || '',
    email: u.email || '',
    role: ROLE_LABELS[u.role] || u.role || '',
    grade: u.grade ?? '',
    school: u.school || '',
    status: u.status || 'active',
    emailVerified: u.emailVerified === true ? 'yes' : u.emailVerified === false ? 'no' : 'unknown',
    joined: csvDate(u.createdAt),
    lastSignedIn: csvDate(signIns[u.id]?.lastSignInAt),
    lastUsed: csvDate(signIns[u.id]?.lastActiveAt),
  }))
}

export function csvFilename(role = 'all', now = new Date()) {
  const label = { all: 'users', teacher: 'teachers', admin: 'admins', learner: 'learners' }[role] || 'users'
  const day = now.toISOString().slice(0, 10)
  return `zedexams-${label}-${day}.csv`
}

/** Every word has to match, in any order: "Musonda Beauty" finds Beauty Musonda. */
export function searchWords(term) {
  return String(term || '').toLowerCase().split(/\s+/).filter(Boolean)
}

/**
 * The list's filter. `statusFilter` 'current' (the default) hides deleted
 * accounts, which used to sit in the list looking like live teachers.
 */
export function filterUsers(users, { roleFilter = 'all', lockedRole = 'all', statusFilter = 'current', verifiedFilter = 'all', term = '', onlineIds = null, onlineOnly = false } = {}) {
  const words = searchWords(term)
  return users.filter((u) => {
    if (roleFilter !== 'all' && lockedRole === 'all') {
      const matchesRole = roleFilter === 'learner'
        ? (u.role === 'learner' || u.role === 'student')
        : roleFilter === 'admin'
          ? (u.role === 'admin' || u.role === 'superAdmin')
          : u.role === roleFilter
      if (!matchesRole) return false
    }
    const status = u.status || 'active'
    if (statusFilter === 'current' && status === 'deleted') return false
    if (statusFilter !== 'all' && statusFilter !== 'current' && status !== statusFilter) return false
    if (verifiedFilter === 'verified' && u.emailVerified !== true) return false
    if (verifiedFilter === 'unverified' && u.emailVerified !== false) return false
    if (onlineOnly && !(onlineIds && onlineIds.has(u.id))) return false
    if (!words.length) return true
    const hay = `${u.email || ''} ${u.displayName || ''} ${u.school || ''}`.toLowerCase()
    return words.every((word) => hay.includes(word))
  })
}
